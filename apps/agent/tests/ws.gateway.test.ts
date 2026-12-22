import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PairedChannel, publicKey, deckAccess } from '@control-surface/shared';
import { shell } from 'electron';
import { PairingService } from '../src/websocket/pairing.service';
import WebSocket from 'ws';
import * as fs from 'fs';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from '../src/app.module';
import { LicenseService } from '../src/license/license.service';
import { ActivationDialogService } from '../src/license/activation-dialog.service';
import { PackRegistryService } from '../src/packs/pack-registry.service';
import { ConnectedMessage, ActionResultMessage, DeckConfigMessage, LicenseStatusMessage } from '@control-surface/shared';
import * as robot from '@jitsi/robotjs';

jest.mock('electron', () => ({
  clipboard: { writeText: jest.fn() },
  shell: { openPath: jest.fn().mockResolvedValue('') },
  app: { getPath: () => 'mock' },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'test',
    encryptStringAsync: async (text: string) => Buffer.from(text),
    decryptStringAsync: async () => ({ result: 'aa'.repeat(32) }),
  },
}));
jest.mock('active-win', () => jest.fn().mockResolvedValue(undefined));
jest.mock('@jitsi/robotjs', () => ({
  setMouseDelay: jest.fn(),
  getMousePos: jest.fn(() => ({ x: 0, y: 0 })),
  moveMouse: jest.fn(),
  mouseClick: jest.fn(),
  mouseToggle: jest.fn(),
  scrollMouse: jest.fn(),
  keyTap: jest.fn(),
  unicodeTap: jest.fn(),
}));
jest.mock('fs');
const mockedFs = fs as jest.Mocked<typeof fs>;

const mockLicenseService = {
  isLicensed:             jest.fn(() => true),
  canControl:             jest.fn(() => true),
  isAiPro:                () => false,
  creditsRemaining:       () => 50,
  getClaims:              () => ({ licensed: true, ai_pro: false, credits_remaining: 50, credit_quota: 100 }),
  hasRefreshToken:        jest.fn(() => true),
  getUserId:              jest.fn((): string | null => 'user-abc'),
  getAccessToken:         jest.fn().mockResolvedValue(null),
  onApplicationBootstrap: async () => {},
  refreshSession:         jest.fn().mockResolvedValue(undefined),
  decrementCredit:        async () => {},
};

const mockActivationDialog = { open: jest.fn() };

const mockPackRegistry = {
  load:     jest.fn().mockResolvedValue(undefined),
  getPacks: jest.fn().mockReturnValue([]),
  getById:  jest.fn().mockReturnValue(undefined),
};

type GatewayMessage = { type: string; [key: string]: unknown };

const INITIAL_MESSAGE_TYPES = [
  'CONNECTED',
  'DECK_CONFIG',
  'LICENSE_STATUS',
  'CONTEXT_SHORTCUTS',
  'PACK_REGISTRY',
  'MEDIA_STATE',
];

let tileCounter = 0;

function parseMessages(messages: string[]): GatewayMessage[] {
  return messages.map((message) => JSON.parse(message) as GatewayMessage);
}

function messagesOfType<T extends { type: string }>(messages: string[], type: string): T[] {
  return parseMessages(messages)
    .filter((message) => message.type === type)
    .map((message) => message as unknown as T);
}

function latestMessage<T extends { type: string }>(messages: string[], type: string): T | undefined {
  const matching = messagesOfType<T>(messages, type);
  return matching[matching.length - 1];
}

function hasInitialMessages(messages: string[]): boolean {
  const types = new Set(parseMessages(messages).map((message) => message.type));
  return INITIAL_MESSAGE_TYPES.every((type) => types.has(type));
}

function nextTileLabel(base: string): string {
  tileCounter += 1;
  return `${base} ${tileCounter}`;
}

describe('WsGateway', () => {
  let app: INestApplication;
  let endpoint: string;

  let pairing: PairingService;

  function pairedSocket(secret = randomBytes(32).toString('hex'), token: string | undefined = pairing.invite(() => {}).token, account = 'user-abc') {
    const ws = new WebSocket(endpoint);
    const events = new EventEmitter();
    ws.on('close', code => events.emit('closed', String(code)));
    let channel: PairedChannel;
    ws.on('message', data => {
      if (channel) {
        events.emit('message', channel.open(data.toString()));
        return;
      }
      const { desktop, challenge } = JSON.parse(data.toString());
      const prefix = randomBytes(16).toString('hex');
      const phone = publicKey(secret);
      channel = new PairedChannel(false, secret, desktop, prefix, challenge);
      const proof = channel.seal(JSON.stringify({ type: 'AUTH', desktop, phone, token, account }));
      ws.send(JSON.stringify({ prefix, phone, proof }));
      events.emit('open');
    });
    return {
      on: (name: string, fn: (data: string) => void) => events.on(name, fn),
      send: (text: string) => ws.send(channel.seal(text)),
      close: () => ws.close(),
    };
  }

  beforeAll(async () => {
    mockedFs.existsSync.mockReturnValue(true);
    mockedFs.readFileSync.mockReturnValue(JSON.stringify({ tiles: [], overrides: {} }));
    mockedFs.writeFileSync.mockImplementation(() => undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LicenseService).useValue(mockLicenseService)
      .overrideProvider(ActivationDialogService).useValue(mockActivationDialog)
      .overrideProvider(PackRegistryService).useValue(mockPackRegistry)
      .compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    mockedFs.existsSync.mockImplementation(file => !String(file).endsWith('paired-phones.json'));
    await app.listen(0, '127.0.0.1');
    endpoint = (await app.getUrl()).replace(/^http:/, 'ws:');
    pairing = app.get(PairingService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects plaintext commands without sending deck state', async () => {
    const ws = new WebSocket(endpoint);
    const messages: string[] = [];
    ws.on('message', data => {
      messages.push(JSON.parse(data.toString()).type);
      ws.send(JSON.stringify({ type: 'MOUSE_MOVE', dx: 1, dy: 1 }));
    });
    const code = await new Promise(resolve => ws.once('close', resolve));
    expect(code).toBe(4003);
    expect(messages).toEqual(['KDECK_HELLO_V1']);
    expect(robot.moveMouse).not.toHaveBeenCalled();
  });

  it('uses each invite once, remembers the device and rejects it after revocation', async () => {
    const first = randomBytes(32).toString('hex');
    const second = randomBytes(32).toString('hex');
    const invite = pairing.invite(() => {});
    function connect(secret: string, token: string) {
      const ws = pairedSocket(secret, token);
      return new Promise<string>(resolve => {
        ws.on('message', text => { resolve(JSON.parse(text).type); ws.close(); });
        ws.on('closed', code => resolve(code));
      });
    }
    expect(await connect(first, invite.token)).toBe('CONNECTED');
    expect(await connect(second, invite.token)).toBe('4001');
    expect(await connect(first, '')).toBe('CONNECTED');
    pairing.forgetAll();
    expect(await connect(first, '')).toBe('4001');
  });

  it('keeps local pairing separate from stale, mismatched and licensed accounts', () => {
    const access = (id: string, account: string | null, credentials: boolean, verified: boolean) =>
      deckAccess(id, 'local-pc', account, credentials, verified);
    expect(access('local-pc', null, false, false)).toBe('local');
    expect(access('local-pc', null, true, false)).toBe('blocked');
    expect(access('local-pc', 'first', true, true)).toBe('blocked');
    expect(access('first', 'first', true, false)).toBe('blocked');
    expect(access('first', 'second', true, true)).toBe('blocked');
    expect(access('first', 'first', true, true)).toBe('licensed');
  });

  it('allows fixed local controls after QR and refuses workflows, paid state and reuse as a paid phone', async () => {
    mockLicenseService.hasRefreshToken.mockReturnValue(false);
    mockLicenseService.getUserId.mockReturnValue(null);
    mockLicenseService.isLicensed.mockReturnValue(false);
    mockLicenseService.canControl.mockReturnValue(false);
    const key = randomBytes(32).toString('hex');
    const ws = pairedSocket(key, undefined, pairing.localId!);
    const messages: GatewayMessage[] = [];
    try {
      const complete = new Promise<void>(resolve => ws.on('message', text => {
        const message = JSON.parse(text);
        messages.push(message);
        if (message.type === 'ACTION_RESULT' && message.buttonId === 'files') resolve();
      }));
      await new Promise<void>((resolve, reject) => {
        ws.on('message', () => resolve());
        ws.on('closed', code => reject(new Error('Unexpected pairing failure ' + code)));
      });
      for (const request of [
        { type: 'GET_RUN_HISTORY' }, { type: 'GET_PLUGIN_CATALOG' }, { type: 'GET_LICENSE_STATUS' },
        { type: 'LIVE_START', session: 'test' }, { type: 'LOCAL_CONTROL', control: 'enter' },
        { type: 'BUTTON_TAP', buttonId: 'bad', action: { kind: 'WORKFLOW', steps: [
          { action: { kind: 'KEYSTROKE', keys: ['enter'] } },
        ] } },
        { type: 'MOUSE_CLICK', button: 'left', action: 'click' },
        { type: 'BASIC_KEY', key: 'ctrl' },
        { type: 'BASIC_KEY', key: 'Enter ' },
        { type: 'BASIC_KEY', key: ['ctrl', 'a'] },
        { type: 'BASIC_KEY', key: '\n' },
        { type: 'BASIC_KEY', key: 'two' },
        { type: 'BUTTON_TAP', buttonId: 'keyboard-key', action: { kind: 'KEYSTROKE', keys: ['enter'] } },
        { type: 'BASIC_KEY', key: 'م' },
        { type: 'BASIC_KEY', key: 'Backspace' },
        { type: 'LOCAL_CONTROL', control: 'audio_play' },
        { type: 'LOCAL_CONTROL', control: 'files' },
      ]) ws.send(JSON.stringify(request));
      await complete;
      expect(messages.map(m => m.type)).toEqual(['CONNECTED','ACTION_RESULT','ACTION_RESULT']);
      expect(messages[0]).toMatchObject({ access: 'local', userId: null, localObsStorage: false });
      expect(messages[0]).toMatchObject({ basicTyping: true, systemControls: true });
      expect(robot.unicodeTap).toHaveBeenCalledTimes(1);
      expect(robot.unicodeTap).toHaveBeenCalledWith('م'.charCodeAt(0));
      expect(robot.keyTap).toHaveBeenCalledTimes(2);
      expect(robot.keyTap).toHaveBeenCalledWith('backspace', []);
      expect(robot.keyTap).toHaveBeenCalledWith('audio_play');
      expect(robot.keyTap).not.toHaveBeenCalledWith('enter', []);
      expect(robot.mouseClick).toHaveBeenCalled();
      expect(shell.openPath).toHaveBeenCalledWith(require('os').homedir());
    } finally {
      ws.close();
      mockLicenseService.hasRefreshToken.mockReturnValue(true);
      mockLicenseService.getUserId.mockReturnValue('user-abc');
      mockLicenseService.isLicensed.mockReturnValue(true);
      mockLicenseService.canControl.mockReturnValue(true);
      jest.clearAllMocks();
    }
    const cross = pairedSocket(key, '');
    expect(await new Promise(resolve => cross.on('closed', resolve))).toBe('4001');
  });

  it('shares fixed remote controls with licensed phones without accepting arbitrary system keys', async () => {
    jest.clearAllMocks();
    const ws = pairedSocket();
    try {
      await new Promise<void>(resolve => ws.on('message', text => {
        const message = JSON.parse(text);
        if (message.type === 'CONNECTED') {
          ws.send(JSON.stringify({ type: 'LOCAL_CONTROL', control: 'tab' }));
          ws.send(JSON.stringify({ type: 'BASIC_KEY', key: 'Enter' }));
          ws.send(JSON.stringify({ type: 'LOCAL_CONTROL', control: 'audio_mute' }));
        }
        if (message.type === 'ACTION_RESULT' && message.buttonId === 'audio_mute') resolve();
      }));
      expect(robot.keyTap).toHaveBeenCalledTimes(2);
      expect(robot.keyTap).toHaveBeenCalledWith('enter', []);
      expect(robot.keyTap).toHaveBeenCalledWith('audio_mute');
    } finally {
      ws.close();
      jest.clearAllMocks();
    }
  });

  it('sends initial connection state on connect', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    let completed = false;

    ws.on('message', (data) => {
      messages.push(data.toString());
      if (!completed && hasInitialMessages(messages)) {
        completed = true;

        try {
          const connected = latestMessage<ConnectedMessage>(messages, 'CONNECTED');
          expect(connected?.type).toBe('CONNECTED');
          expect(connected?.agentVersion).toBe(require('../package.json').version);
          expect(connected?.userId).toBe('user-abc');
          expect(connected?.localObsStorage).toBe(false);
          expect(mockLicenseService.getUserId).toHaveBeenCalled();

          const deckConfig = latestMessage<DeckConfigMessage>(messages, 'DECK_CONFIG');
          expect(deckConfig?.type).toBe('DECK_CONFIG');

          const licStatus = latestMessage<LicenseStatusMessage>(messages, 'LICENSE_STATUS');
          expect(licStatus?.type).toBe('LICENSE_STATUS');

          const packRegistry = latestMessage<GatewayMessage>(messages, 'PACK_REGISTRY');
          expect(packRegistry?.type).toBe('PACK_REGISTRY');
          expect(Array.isArray(packRegistry?.packs)).toBe(true);

          ws.close();
          done();
        } catch (error) {
          ws.close();
          done(error);
        }
      }
    });
  });

  it('refuses legacy AI, mixed workflows and credential writes before dispatch', async () => {
    const ws = pairedSocket();
    const results: Record<string, unknown>[] = [];
    try {
      await new Promise<void>(resolve => {
        ws.on('message', raw => {
          const msg = JSON.parse(raw);
          if (msg.type === 'CONNECTED') {
            const ai = { kind: 'AI_CLIPBOARD', prompt: 'synthetic' };
            const obs = { kind: 'INTEGRATION_ACTION', actionId: 'obs.stream.start' };
            ws.send(JSON.stringify({ type: 'BUTTON_TAP', buttonId: 'a', action: ai }));
            ws.send(JSON.stringify({ type: 'BUTTON_TAP', buttonId: 'b', action: {
              kind: 'WORKFLOW', stopOnError: false, steps: [{ action: obs }],
            } }));
            ws.send(JSON.stringify({ type: 'SET_PLUGIN_CONNECTION', pluginId: 'obs', metadata: { password: 'synthetic' } }));
          }
          if (msg.type === 'ACTION_RESULT' || msg.type === 'PLUGIN_CONNECTION_STATUS') results.push(msg);
          if (results.length === 3) resolve();
        });
      });
      expect(results).toMatchObject([
        { buttonId: 'a', success: false, error: 'This tool is temporarily unavailable.' },
        { buttonId: 'b', success: false, error: 'This tool is temporarily unavailable.' },
        { pluginId: 'obs', status: 'error' },
      ]);
    } finally {
      ws.close();
    }
  });

  it('responds with ACTION_RESULT when BUTTON_TAP is received', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    let sentTap = false;
    let completed = false;

    ws.on('message', (data) => {
      messages.push(data.toString());

      if (!sentTap && hasInitialMessages(messages)) {
        sentTap = true;
        ws.send(JSON.stringify({
          type: 'BUTTON_TAP',
          buttonId: 'btn-test',
          action: { kind: 'CLIPBOARD_WRITE', text: 'gateway test' },
        }));
      }

      const result = latestMessage<ActionResultMessage>(messages, 'ACTION_RESULT');
      if (!completed && sentTap && result) {
        completed = true;
        try {
          expect(result.type).toBe('ACTION_RESULT');
          expect(result.buttonId).toBe('btn-test');
          expect(result.success).toBe(true);
          ws.close();
          done();
        } catch (error) {
          ws.close();
          done(error);
        }
      }
    });
  });

  it('opens activation dialog when OPEN_ACTIVATION_DIALOG is received', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    let sentOpen = false;

    ws.on('message', (data) => {
      messages.push(data.toString());
      if (!sentOpen && hasInitialMessages(messages)) {
        sentOpen = true;
        mockActivationDialog.open.mockClear();
        ws.send(JSON.stringify({ type: 'OPEN_ACTIVATION_DIALOG' }));
        setTimeout(() => {
          expect(mockActivationDialog.open).toHaveBeenCalledTimes(1);
          ws.close();
          done();
        }, 50);
      }
    });
  });

  it('calls refreshSession and broadcasts LICENSE_STATUS when REVALIDATE_LICENSE is received', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    let sentRevalidate = false;

    ws.on('message', (data) => {
      messages.push(data.toString());
      if (!sentRevalidate && hasInitialMessages(messages)) {
        sentRevalidate = true;
        mockLicenseService.refreshSession.mockClear();
        const initialLicenseCount = messagesOfType<LicenseStatusMessage>(messages, 'LICENSE_STATUS').length;
        ws.send(JSON.stringify({ type: 'REVALIDATE_LICENSE' }));
        setTimeout(() => {
          try {
            expect(mockLicenseService.refreshSession).toHaveBeenCalledTimes(1);
            const allLicenseStatuses = messagesOfType<LicenseStatusMessage>(messages, 'LICENSE_STATUS');
            expect(allLicenseStatuses.length).toBeGreaterThan(initialLicenseCount);
            ws.close();
            done();
          } catch (error) {
            ws.close();
            done(error);
          }
        }, 150);
      }
    });
  });

  it('handles ADD_TILE and responds with updated DECK_CONFIG', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    const label = nextTileLabel('Test Site');
    let sentAdd = false;
    let completed = false;

    ws.on('message', (data) => {
      messages.push(data.toString());

      if (!sentAdd && hasInitialMessages(messages)) {
        sentAdd = true;
        ws.send(JSON.stringify({
          type: 'ADD_TILE',
          tile: { kind: 'url', label, iconId: 'globe', action: { kind: 'URL_OPEN', url: 'https://example.com' } },
        }));
      }

      const updated = messagesOfType<DeckConfigMessage>(messages, 'DECK_CONFIG')
        .find((message) => message.tiles.some((tile) => tile.label === label));
      if (!completed && sentAdd && updated) {
        completed = true;
        try {
          expect(updated.type).toBe('DECK_CONFIG');
          expect(updated.tiles.some((t) => t.label === label)).toBe(true);
          ws.close();
          done();
        } catch (error) {
          ws.close();
          done(error);
        }
      }
    });
  });

  it('handles REMOVE_TILE and responds with updated DECK_CONFIG', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    const label = nextTileLabel('Remove Me');
    let sentAdd = false;
    let sentRemove = false;
    let completed = false;

    ws.on('message', (data) => {
      messages.push(data.toString());

      if (!sentAdd && hasInitialMessages(messages)) {
        sentAdd = true;
        ws.send(JSON.stringify({
          type: 'ADD_TILE',
          tile: { kind: 'url', label, iconId: 'globe', action: { kind: 'URL_OPEN', url: 'https://remove-me.example.com' } },
        }));
      }

      const withTile = messagesOfType<DeckConfigMessage>(messages, 'DECK_CONFIG')
        .find((message) => message.tiles.some((tile) => tile.label === label));
      if (sentAdd && !sentRemove && withTile) {
        const tile = withTile.tiles.find((t) => t.label === label);
        expect(tile).toBeDefined();
        sentRemove = true;
        ws.send(JSON.stringify({ type: 'REMOVE_TILE', tileId: tile!.id }));
      }

      const updated = latestMessage<DeckConfigMessage>(messages, 'DECK_CONFIG');
      if (!completed && sentRemove && updated && !updated.tiles.some((t) => t.label === label)) {
        completed = true;
        try {
          expect(updated.tiles.some((t) => t.label === label)).toBe(false);
          ws.close();
          done();
        } catch (error) {
          ws.close();
          done(error);
        }
      }
    });
  });

  it('handles SET_TILE_PINNED and responds with pinned tile first', (done) => {
    const ws = pairedSocket();
    const messages: string[] = [];
    const label = nextTileLabel('Pin Me');
    let sentAdd = false;
    let sentPinned = false;
    let completed = false;

    ws.on('message', (data) => {
      messages.push(data.toString());

      if (!sentAdd && hasInitialMessages(messages)) {
        sentAdd = true;
        ws.send(JSON.stringify({
          type: 'ADD_TILE',
          tile: { kind: 'url', label, iconId: 'globe', action: { kind: 'URL_OPEN', url: 'https://pin-me.example.com' } },
        }));
      }

      const withTile = messagesOfType<DeckConfigMessage>(messages, 'DECK_CONFIG')
        .find((message) => message.tiles.some((tile) => tile.label === label));
      if (sentAdd && !sentPinned && withTile) {
        const tile = withTile.tiles.find((t) => t.label === label);
        expect(tile).toBeDefined();
        sentPinned = true;
        ws.send(JSON.stringify({ type: 'SET_TILE_PINNED', tileId: tile!.id, pinned: true }));
      }

      const updated = latestMessage<DeckConfigMessage>(messages, 'DECK_CONFIG');
      if (!completed && sentPinned && updated?.tiles[0]?.label === label && updated.tiles[0].pinned === true) {
        completed = true;
        try {
          expect(updated.tiles[0]).toMatchObject({ label, pinned: true });
          ws.close();
          done();
        } catch (error) {
          ws.close();
          done(error);
        }
      }
    });
  });

  it('moves mouse when MOUSE_MOVE is received', (done) => {
    const ws = pairedSocket();

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'MOUSE_MOVE', dx: 5, dy: -3 }));
      setTimeout(() => {
        expect(robot.moveMouse).toHaveBeenCalledWith(5, -3);
        ws.close();
        done();
      }, 100);
    });

    // drain handshake messages
    ws.on('message', () => {});
  });

  it('releases a held drag if the paired phone disconnects', async () => {
    const ws = pairedSocket();
    await new Promise(resolve => ws.on('open', resolve));
    ws.send(JSON.stringify({ type: 'MOUSE_CLICK', button: 'left', action: 'down' }));
    ws.close();
    await new Promise(resolve => ws.on('closed', resolve));
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(robot.mouseToggle).toHaveBeenCalledWith('down', 'left');
    expect(robot.mouseToggle).toHaveBeenLastCalledWith('up', 'left');
  });

  it('clicks mouse when MOUSE_CLICK is received', (done) => {
    const ws = pairedSocket();

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'MOUSE_CLICK', button: 'left', action: 'click' }));
      setTimeout(() => {
        expect(robot.mouseClick).toHaveBeenCalledWith('left');
        ws.close();
        done();
      }, 100);
    });

    ws.on('message', () => {});
  });

  it('scrolls mouse when MOUSE_SCROLL is received', (done) => {
    const ws = pairedSocket();

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'MOUSE_SCROLL', dx: 0, dy: 2 }));
      setTimeout(() => {
        expect(robot.scrollMouse).toHaveBeenCalledWith(0, -2);
        ws.close();
        done();
      }, 100);
    });

    ws.on('message', () => {});
  });
});
