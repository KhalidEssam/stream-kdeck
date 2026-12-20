import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PairedChannel, publicKey } from '@control-surface/shared';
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
}));
jest.mock('fs');
const mockedFs = fs as jest.Mocked<typeof fs>;

const mockLicenseService = {
  isLicensed:             () => true,
  canControl:             () => true,
  isAiPro:                () => false,
  creditsRemaining:       () => 50,
  getClaims:              () => ({ licensed: true, ai_pro: false, credits_remaining: 50, credit_quota: 100 }),
  hasRefreshToken:        () => true,
  getUserId:              jest.fn(() => 'user-abc'),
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

  let pairing: PairingService;

  function pairedSocket(secret = randomBytes(32).toString('hex'), token: string | undefined = pairing.invite(() => {}).token) {
    const ws = new WebSocket('ws://localhost:3099');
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
      const proof = channel.seal(JSON.stringify({ type: 'AUTH', desktop, phone, token, account: 'user-abc' }));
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
    await app.listen(3099);
    pairing = app.get(PairingService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects plaintext commands without sending deck state', async () => {
    const ws = new WebSocket('ws://localhost:3099');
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
