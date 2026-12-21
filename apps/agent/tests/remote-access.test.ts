import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { PairedChannel, publicKey } from '@control-surface/shared';
import { WebSocket } from 'ws';
import { PairingService } from '../src/websocket/pairing.service';
import { RemoteAgent } from '../src/network/remote-agent';
import type { LicenseService } from '../src/license/license.service';

jest.mock('electron', () => ({}));

function setup() {
  const secret = randomBytes(32).toString('hex');
  const phoneSecret = randomBytes(32).toString('hex');
  const desktop = publicKey(secret);
  const phone = publicKey(phoneSecret);
  const pairing = new PairingService();
  const phones = new Map<string, string>();
  Object.assign(pairing, { secret, desktop, phones });
  const socket = Object.assign(new EventEmitter(), { readyState: 1, send: jest.fn(), close: jest.fn() });
  const ready = jest.fn();
  const message = jest.fn(async () => {});
  function handshake(remote: boolean, token?: string) {
    pairing.connect(socket as unknown as WebSocket, () => 'customer', ready, message, jest.fn(), true);
    const { challenge } = JSON.parse(socket.send.mock.calls[0][0]);
    const prefix = randomBytes(16).toString('hex');
    const channel = new PairedChannel(false, phoneSecret, desktop, prefix, challenge);
    const proof = channel.seal(JSON.stringify({ type: 'AUTH', account: 'customer', phone, desktop, token, remote }));
    socket.emit('message', JSON.stringify({ phone, prefix, proof }), false);
    return channel;
  }
  return { socket, pairing, phones, phone, handshake, ready, message };
}

it('denies remote enrollment even with an open and matching LAN invitation', () => {
  const { socket, pairing, phones, handshake, ready } = setup();
  handshake(true, pairing.invite(() => {}).token);
  expect(socket.close).toHaveBeenCalledWith(4001, 'Pairing required');
  expect(ready).not.toHaveBeenCalled();
  expect(phones.size).toBe(0);
  expect(pairing.pairing).toBe(true);
  socket.emit('close');
});

it('refuses LAN proof on the remote channel', () => {
  const { socket, phones, phone, handshake, ready } = setup();
  phones.set(phone, 'customer');
  handshake(false);
  expect(ready).not.toHaveBeenCalled();
  expect(socket.close).toHaveBeenCalledWith(4003, 'Invalid session');
  socket.emit('close');
});

it('accepts a paired remote control record and marks its session as remote', () => {
  const { socket, phones, phone, handshake, ready, message } = setup();
  phones.set(phone, 'customer');
  const channel = handshake(true);
  const client = ready.mock.calls[0][0];
  expect(client.identity).toMatchObject({ remote: true, phoneId: phone, accountId: 'customer' });
  const move = JSON.stringify({ type: 'MOUSE_MOVE', dx: 10, dy: 5 });
  socket.emit('message', channel.seal(move), false);
  expect(message).toHaveBeenCalledWith(client, move);
  client.send('confirmation');
  expect(channel.open(socket.send.mock.calls[1][0])).toBe('confirmation');
  socket.emit('close');
});

it('only opts in with a licensed account pairing and cancels a pending dial on revocation', async () => {
  const { pairing, phones, phone } = setup();
  const old = process.env.KDECK_API_URL;
  process.env.KDECK_API_URL = 'https://example.invalid';
  try {
    let finish!: (value: { ticket: string }) => void;
    const license = {
      canControl: () => true, getUserId: () => 'customer',
      remoteTicket: jest.fn(() => new Promise(resolve => { finish = resolve; })),
    };
    const agent = new RemoteAgent(license as unknown as LicenseService, pairing, jest.fn(), jest.fn());
    agent.start();
    expect(license.remoteTicket).not.toHaveBeenCalled();
    phones.set(phone, 'customer');
    agent.start();
    expect(agent.status).toBe('connecting');
    phones.clear();
    agent.check();
    finish({ ticket: 'unused' });
    await Promise.resolve();
    expect(agent.enabled).toBe(false);
    expect(agent.status).toBe('off');
  } finally {
    if (old === undefined) delete process.env.KDECK_API_URL;
    else process.env.KDECK_API_URL = old;
  }
});
