import { clipboard } from 'electron';
import { ClipboardService } from '../src/clipboard/clipboard.service';
import { openConnectionInfoDialog } from '../src/network/connection-info-dialog';
import { PairingService, PAIRING_TIMEOUT_MS } from '../src/websocket/pairing.service';

const mockHandle = jest.fn();
const mockOn = jest.fn();
const mockSend = jest.fn();
const mockLoad = jest.fn().mockResolvedValue(undefined);
const mockFrame = {};

jest.mock('electron', () => ({
  BrowserWindow: jest.fn(() => ({
    webContents: {
      ipc: { handle: mockHandle }, mainFrame: mockFrame, send: mockSend,
      on: jest.fn(), setWindowOpenHandler: jest.fn(),
    },
    isDestroyed: () => false,
    setContentProtection: jest.fn(),
    loadURL: mockLoad,
    on: mockOn,
  })),
  clipboard: { writeText: jest.fn() },
}));

jest.mock('../src/network/agent-addresses', () => ({
  getLanWebSocketUrls: () => ['ws://192.0.2.1:5555', 'ws://192.0.2.2:5555'],
}));

describe('Agent connection dialog', () => {
  const close = () => mockOn.mock.calls.forEach(([, cb]) => cb());
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it('only copies addresses displayed by the requesting dialog', async () => {
    const closed = openConnectionInfoDialog(5555, { pairing: new PairingService(), stopLive: jest.fn(), showCode: false });
    const [channel, copy] = mockHandle.mock.calls[0];
    expect(channel).toBe('kdeck:copy-address');
    await copy({}, 1);
    expect(clipboard.writeText).toHaveBeenCalledWith('ws://192.0.2.2:5555');
    for (const invalid of [-1, 0.5, 2, '0', 'arbitrary text']) {
      await expect(copy({}, invalid)).rejects.toThrow('Invalid address index');
    }
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
    close();
    await closed;
  });

  it('renders a fresh one-time QR for the connection window and invalidates it on timeout or close', async () => {
    const pairing = new PairingService();
    Object.assign(pairing, { desktop: 'ab'.repeat(32) });
    const stopLive = jest.fn();
    const closed = openConnectionInfoDialog(5555, { pairing, stopLive, showCode: true });
    const html = decodeURIComponent(mockLoad.mock.calls[0][0]);
    expect(html).toContain('if (true) showCode()');
    expect(html).not.toContain('KDECK_PAIR_V1');
    const [, generate] = mockHandle.mock.calls.find(([channel]) => channel === 'kdeck:pair-phone')!;
    expect(await generate({ senderFrame: {} })).toBeNull();
    expect(stopLive).not.toHaveBeenCalled();
    const timers = jest.spyOn(global, 'setTimeout');
    const first = await generate({ senderFrame: mockFrame });
    expect(first).toMatch(/^data:image\/png;base64,/);
    expect(stopLive).toHaveBeenCalled();
    expect(pairing.pairing).toBe(true);
    const [expire] = timers.mock.calls.find(([, delay]) => delay === PAIRING_TIMEOUT_MS)!;
    expire();
    expect(pairing.pairing).toBe(false);
    expect(mockSend).toHaveBeenCalledWith('kdeck:code-ended', false);
    expect(await generate({ senderFrame: mockFrame })).not.toBe(first);
    close();
    await closed;
    expect(pairing.pairing).toBe(false);
  });

  it('propagates failed writes to commands awaiting the clipboard', async () => {
    jest.mocked(clipboard.writeText).mockRejectedValueOnce(new Error('Clipboard busy'));
    await expect(new ClipboardService().write('test')).rejects.toThrow('Clipboard busy');
  });
});
