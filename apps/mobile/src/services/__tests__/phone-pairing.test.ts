/** @jest-environment node */
import { randomBytes } from 'node:crypto';
import { PhonePairing, readInvite } from '../phone-pairing';
import { PairedChannel, publicKey } from '../../../../../packages/shared/src/paired-channel';

jest.mock('react-native', () => ({ NativeModules: {} }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock('expo-crypto', () => ({ getRandomValues: (data: Uint8Array) => require('node:crypto').randomFillSync(data) }));
jest.mock('../../lib/auth', () => ({ currentUserId: () => 'user-abc' }));
jest.mock('expo-secure-store', () => {
  const store = new Map();
  return { deleteItemAsync: async (k: string) => store.delete(k), getItem: (k: string) => store.get(k), setItem: (k: string, v: string) => store.set(k, v) };
});

const secret = randomBytes(32).toString('hex');
const desktop = publicKey(secret);
const token = randomBytes(32).toString('hex');
const invite = { type: 'KDECK_PAIR_V1' as const, desktop, token };
const hello = (challenge: string) => JSON.stringify({ type: 'KDECK_HELLO_V1', desktop, challenge });

it('requires a code matching the connected desktop and refuses legacy data', () => {
  const device = new PhonePairing();
  const send = jest.fn();
  expect(() => device.receive('{"type":"CONNECTED"}', send)).toThrow();
  expect(device.receive(hello('ab'.repeat(16)), send)).toBeNull();
  expect(device.needsCode).toBe(true);
  expect(device.seal('test')).toBeUndefined();
  expect(send).not.toHaveBeenCalled();
  expect(readInvite('unrelated', desktop)).toBeNull();
  expect(readInvite(JSON.stringify(invite), 'other')).toBeNull();
  expect(readInvite(JSON.stringify(invite), desktop)).toEqual(invite);
});

it('persists the phone after desktop proof, renews nonces and rejects replay and tampering', () => {
  let previousPhone = '';
  let previousRecord = '';
  for (const code of [invite, undefined]) {
    const device = new PhonePairing();
    const send = jest.fn();
    const challenge = randomBytes(16).toString('hex');
    device.receive(hello(challenge), send, code);
    const raw = send.mock.calls[0][0];
    expect(raw).not.toContain(token);
    const { prefix, phone, proof } = JSON.parse(raw);
    if (previousPhone) expect(previousPhone).toBe(phone);
    const channel = new PairedChannel(true, secret, phone, challenge, prefix);
    const auth = JSON.parse(channel.open(proof));
    expect(auth.token).toBe(code?.token);
    expect(device.verified).toBe(false);
    const connected = channel.seal('{"type":"CONNECTED","userId":"user-abc"}');
    expect(device.receive(connected, send)).toContain('CONNECTED');
    expect(device.verified).toBe(true);
    expect(() => device.receive(connected, send)).toThrow();
    if (previousRecord) expect(() => channel.open(previousRecord)).toThrow();
    const record = device.seal('typed text 🔒')!;
    expect(record).not.toContain('typed text');
    expect(() => channel.open(record.slice(4))).toThrow();
    expect(channel.open(record)).toBe('typed text 🔒');
    expect(() => channel.open(record)).toThrow();
    previousPhone = phone;
    previousRecord = record;
  }
});

it('removes indexed current-account desktop keys without removing another account', async () => {
  const { forgetDesktops, indexDesktop } = require('../../lib/pairedDevices');
  const storage = require('expo-secure-store');
  for (const account of ['a','b']) {
    indexDesktop(account,desktop);
    storage.setItem('kdeck.phone.' + account + '.' + desktop,'synthetic');
  }
  await forgetDesktops('a');
  expect(storage.getItem('kdeck.phone.a.' + desktop)).toBeUndefined();
  expect(storage.getItem('kdeck.phone.b.' + desktop)).toBe('synthetic');
});

it('uses separate local credentials and rejects a paid response before saving a local key', () => {
  const storage = require('expo-secure-store');
  const key = 'kdeck.phone.local.' + desktop;
  const pair = (response: object) => {
    const client = new PhonePairing(true);
    const send = jest.fn();
    const challenge = randomBytes(16).toString('hex');
    client.receive(hello(challenge), send, invite);
    const { prefix, phone, proof } = JSON.parse(send.mock.calls[0][0]);
    const channel = new PairedChannel(true, secret, phone, challenge, prefix);
    expect(JSON.parse(channel.open(proof)).account).toBe('local-' + desktop);
    client.receive(channel.seal(JSON.stringify({ type: 'CONNECTED', ...response })),send);
  };
  expect(() => pair({ userId: 'user-abc', access: 'licensed' })).toThrow();
  expect(storage.getItem(key)).toBeUndefined();
  pair({ userId: null, access: 'local' });
  expect(storage.getItem(key)).toBeTruthy();
  expect(storage.getItem(key)).not.toEqual(storage.getItem('kdeck.phone.user-abc.' + desktop));
});

it('pins remote sessions to a previously paired desktop and never enrolls remotely', () => {
  const storage = require('expo-secure-store');
  const own = randomBytes(32).toString('hex');
  const id = publicKey(own);
  const challenge = randomBytes(16).toString('hex');
  const greeting = JSON.stringify({ type: 'KDECK_HELLO_V1', desktop: id, challenge });
  const send = jest.fn();
  expect(() => new PhonePairing(false, id).receive(greeting, send)).toThrow();
  expect(() => new PhonePairing(false, id).receive(greeting, send, { ...invite, desktop: id })).toThrow();
  expect(() => new PhonePairing(false, id).receive(hello(challenge), send)).toThrow();
  expect(send).not.toHaveBeenCalled();
  storage.setItem('kdeck.phone.user-abc.' + id, randomBytes(32).toString('hex'));
  const client = new PhonePairing(false, id);
  client.receive(greeting, send);
  const { prefix, phone, proof } = JSON.parse(send.mock.calls[0][0]);
  const channel = new PairedChannel(true, own, phone, challenge, prefix);
  expect(JSON.parse(channel.open(proof))).toMatchObject({ remote: true, desktop: id });
  client.receive(channel.seal(JSON.stringify({ type: 'CONNECTED', userId: 'user-abc', remote: true })), send);
  expect(client.verified).toBe(true);
});
