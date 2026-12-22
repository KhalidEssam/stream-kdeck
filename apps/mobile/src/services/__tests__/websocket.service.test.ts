import WS from 'jest-websocket-mock';
import { WebSocketService } from '../websocket.service';
import { ConnectedMessage, ActionResultMessage, LicenseStatusMessage } from '../../types/schema';

// These exercise the deck message dispatcher. The encrypted handshake is covered separately.
jest.mock('../../lib/auth', () => ({ remoteConnection: jest.fn() }));
jest.mock('../native-features', () => ({ MissingNativeFeature: class extends Error {} }));
jest.mock('../phone-pairing', () => ({
  PhonePairing: class {
    verified = true;
    receive(text: string) { return text; }
    seal(text: string) { return text; }
  },
}));

describe('WebSocketService', () => {
  let server: WS;
  let service: WebSocketService;

  beforeEach(async () => {
    server = new WS('ws://localhost:3001');
    service = new WebSocketService('ws://localhost:3001', jest.fn());
    await server.connected;
  });

  afterEach(() => {
    service.disconnect();
    WS.clean();
  });

  it('emits "connected" status after acceptConnection is called from onConnected', async () => {
    const statuses: string[] = [];
    service.onStatusChange((s) => statuses.push(s));
    service.onConnected(() => service.acceptConnection());

    const msg: ConnectedMessage = { type: 'CONNECTED', agentVersion: '0.1.0', platform: 'darwin', userId: null };
    server.send(JSON.stringify(msg));

    await new Promise((r) => setTimeout(r, 50));
    expect(statuses).toContain('connected');
  });

  it('calls onConnected with userId from CONNECTED message', async () => {
    const received: Array<string | null> = [];
    service.onConnected((id) => received.push(id));

    const msg: ConnectedMessage = { type: 'CONNECTED', agentVersion: '0.1.0', platform: 'darwin', userId: 'user-abc' };
    server.send(JSON.stringify(msg));

    await new Promise((r) => setTimeout(r, 50));
    expect(received).toEqual(['user-abc']);
  });

  it('calls onConnected with null when userId is absent from CONNECTED message', async () => {
    const received: Array<string | null> = [];
    service.onConnected((id) => received.push(id));

    const msg: ConnectedMessage = { type: 'CONNECTED', agentVersion: '0.1.0', platform: 'darwin' };
    server.send(JSON.stringify(msg));

    await new Promise((r) => setTimeout(r, 50));
    expect(received).toEqual([null]);
  });

  it('keeps old licensed keyboards working and waits for system media support', async () => {
    service.localControl('audio_mute');
    service.typeKey('A');
    await expect(server).toReceiveMessage(JSON.stringify({
      type: 'BUTTON_TAP', buttonId: 'keyboard-key', action: { kind: 'KEYSTROKE', keys: ['A'] },
    }));
    const connected = new Promise(resolve => service.onConnected(resolve));
    server.send(JSON.stringify({ type: 'CONNECTED', basicTyping: true, systemControls: true, desktopName: 'PC' }));
    await connected;
    expect(service.desktopName).toBe('PC');
    service.typeKey('Enter');
    service.localControl('audio_mute');
    await expect(server).toReceiveMessage(JSON.stringify({ type: 'BASIC_KEY', key: 'Enter' }));
    await expect(server).toReceiveMessage(JSON.stringify({ type: 'LOCAL_CONTROL', control: 'audio_mute' }));
  });

  it('sends only individual characters and editing keys from a compatible local phone', async () => {
    const localServer = new WS('ws://localhost:3002');
    const phone = new WebSocketService('ws://localhost:3002', jest.fn(), true);
    try {
      await localServer.connected;
      expect(phone.canType).toBe(false);
      phone.typeKey('x');
      const connected = new Promise(resolve => phone.onConnected(resolve));
      localServer.send(JSON.stringify({ type: 'CONNECTED', access: 'local', basicTyping: true }));
      await connected;
      expect(phone.canType).toBe(true);
      phone.tap('keyboard-key', { kind: 'KEYSTROKE', keys: ['ctrl', 'v'] });
      phone.sendLive({ type: 'LIVE_START', session: 'test' });
      for (const invalid of ['Ctrl', 'Tab', 'Escape', 'abc', '\\t', '\\n', '\\ud800']) phone.typeKey(invalid);
      for (const key of ['z', ' ', 'م', '!', '🙂', 'Backspace', 'Enter']) {
        phone.typeKey(key);
        await expect(localServer).toReceiveMessage(JSON.stringify({ type: 'BASIC_KEY', key }));
      }
      phone.localControl('audio_play');
      await expect(localServer).toReceiveMessage(JSON.stringify({ type: 'LOCAL_CONTROL', control: 'audio_play' }));
    } finally {
      phone.disconnect();
    }
  });

  it('sends a valid BUTTON_TAP message when tap() is called', async () => {
    service.tap('btn-1', { kind: 'APP_LAUNCH', appId: 'test' });
    const received = await server.nextMessage;
    const parsed = JSON.parse(received as string);
    expect(parsed.type).toBe('BUTTON_TAP');
    expect(parsed.buttonId).toBe('btn-1');
    expect(parsed.action).toEqual({ kind: 'APP_LAUNCH', appId: 'test' });
  });

  it('does not send disabled tools or local credentials to older desktops', async () => {
    service.tap('ai', { kind: 'AI_CLIPBOARD', prompt: 'test', outputMode: 'clipboard' });
    expect(service.sendSetPluginConnection('obs', { password: 'synthetic' })).toBe(false);
    service.requestLicenseStatus();
    await expect(server).toReceiveMessage(JSON.stringify({ type: 'GET_LICENSE_STATUS' }));
  });

  it('filters older desktop catalogs, saved tiles and disabled workflow steps', async () => {
    const deck = jest.fn();
    const catalog = jest.fn();
    const packs = jest.fn();
    service.onDeckConfig(deck);
    service.onPluginCatalog(catalog);
    service.onPackRegistry(packs);
    server.send(JSON.stringify({ type: 'PLUGIN_CATALOG', plugins: [{ slug: 'obs' }, { slug: 'spotify' }] }));
    server.send(JSON.stringify({ type: 'PACK_REGISTRY', packs: [
      { tools: [{ kind: 'ai' }] }, { tools: [{ kind: 'ai' }, { kind: 'command' }] },
    ] }));
    const app = { action: { kind: 'APP_LAUNCH', appId: 'obs' } };
    const obs = { action: { kind: 'INTEGRATION_ACTION', actionId: 'obs.stream.start' } };
    const received = new Promise<void>(resolve => service.onDeckConfig(() => resolve()));
    server.send(JSON.stringify({ type: 'DECK_CONFIG', tiles: [
      app, obs, { action: { kind: 'AI_CLIPBOARD' } }, { action: { kind: 'WORKFLOW', steps: [app, obs] } },
    ] }));
    await received;
    expect(deck).toHaveBeenCalledWith({ type: 'DECK_CONFIG', tiles: [app] });
    expect(catalog).toHaveBeenCalledWith([{ slug: 'spotify' }]);
    expect(packs).toHaveBeenCalledWith({ type: 'PACK_REGISTRY', packs: [{ tools: [{ kind: 'command' }] }] });
  });

  it('calls onResult callback when server sends ACTION_RESULT', async () => {
    const results: ActionResultMessage[] = [];
    service.onResult((r) => results.push(r));

    const msg: ActionResultMessage = {
      type: 'ACTION_RESULT',
      buttonId: 'btn-1',
      success: true,
      output: 'summarized text',
    };
    server.send(JSON.stringify(msg));

    await new Promise((r) => setTimeout(r, 50));
    expect(results).toHaveLength(1);
    expect(results[0].output).toBe('summarized text');
    expect(results[0].buttonId).toBe('btn-1');
  });

  it('calls onLicenseStatus callback when server sends LICENSE_STATUS', async () => {
    const statuses: LicenseStatusMessage[] = [];
    const unsubscribe = service.onLicenseStatus((msg) => statuses.push(msg));

    const msg: LicenseStatusMessage = {
      type: 'LICENSE_STATUS',
      licensed: true,
      aiPro: false,
      creditsRemaining: 42,
      creditQuota: 100,
    };
    server.send(JSON.stringify(msg));

    await new Promise((r) => setTimeout(r, 50));
    expect(statuses).toEqual([msg]);

    unsubscribe();
    server.send(JSON.stringify({ ...msg, creditsRemaining: 41 }));
    await new Promise((r) => setTimeout(r, 50));
    expect(statuses).toEqual([msg]);
  });

  it('sends OPEN_ACTIVATION_DIALOG when openActivationDialog is called', async () => {
    service.openActivationDialog();
    await expect(server).toReceiveMessage(JSON.stringify({ type: 'OPEN_ACTIVATION_DIALOG' }));
  });

  it('sends REVALIDATE_LICENSE when revalidateLicense is called', async () => {
    service.revalidateLicense();
    await expect(server).toReceiveMessage(JSON.stringify({ type: 'REVALIDATE_LICENSE' }));
  });

  it('sends GET_LICENSE_STATUS when requestLicenseStatus is called', async () => {
    service.requestLicenseStatus();
    await expect(server).toReceiveMessage(JSON.stringify({ type: 'GET_LICENSE_STATUS' }));
  });

  it('calls onAiQuotaExceeded callback when server sends AI_QUOTA_EXCEEDED', async () => {
    const cb = jest.fn();
    const unsubscribe = service.onAiQuotaExceeded(cb);

    const msg = { type: 'AI_QUOTA_EXCEEDED', reason: 'credits_exhausted' };
    server.send(JSON.stringify(msg));

    await new Promise((r) => setTimeout(r, 50));
    expect(cb).toHaveBeenCalledWith(msg);

    unsubscribe();
    server.send(JSON.stringify(msg));
    await new Promise((r) => setTimeout(r, 50));
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('emits "disconnected" status when server closes', async () => {
    const statuses: string[] = [];
    service.onStatusChange((s) => statuses.push(s));

    server.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(statuses).toContain('disconnected');
  });

  it('sends MOUSE_MOVE when moveMouse() is called', async () => {
    service.moveMouse(10, -5);
    await expect(server).toReceiveMessage(
      JSON.stringify({ type: 'MOUSE_MOVE', dx: 10, dy: -5 }),
    );
  });

  it('sends MOUSE_CLICK when clickMouse() is called', async () => {
    service.clickMouse('right', 'click');
    await expect(server).toReceiveMessage(
      JSON.stringify({ type: 'MOUSE_CLICK', button: 'right', action: 'click' }),
    );
  });

  it('sends MOUSE_SCROLL when scrollMouse() is called', async () => {
    service.scrollMouse(0, 3);
    await expect(server).toReceiveMessage(
      JSON.stringify({ type: 'MOUSE_SCROLL', dx: 0, dy: 3 }),
    );
  });
});
