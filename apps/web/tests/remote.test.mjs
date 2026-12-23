import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { remoteRole, signTicket, verifyTicket } from '../lib/remote.ts';

const desktop = 'aa'.repeat(32);
const secret = randomBytes(32).toString('hex');
const issue = (role, owner = 'customer', id = desktop) => signTicket(owner, role, id, secret);

test('only licensed account and desktop sessions get their own role', async () => {
  assert.equal(remoteRole(null), null);
  for (const scope of ['staff', 'support', 'device', 'account']) {
    assert.equal(remoteRole({ scope, licensed: true }), null);
  }
  assert.equal(remoteRole({ scope: 'device', licensed: true, deviceId: 'pc' }), 'agent');
  assert.equal(remoteRole({ scope: 'google', licensed: true }), 'phone');
  assert.equal(remoteRole({ scope: 'account', licensed: true, passwordSet: true }), 'phone');
  assert.equal(remoteRole({ scope: 'account', licensed: false, passwordSet: true }), null);
  const token = await issue('agent');
  await assert.rejects(verifyTicket(token, 'z'.repeat(64)));
  await assert.rejects(verifyTicket(token));
  await assert.rejects(issue('phone', 'customer', 'not a desktop'));
});

test('Workers issues temporary TURN credentials and rejects redirects without forwarding secrets', async t => {
  const script = (await build({
    stdin: { contents: `import {remoteAccess} from './lib/remote-access.ts';
      export default {fetch() {
        return remoteAccess({scope:'device', licensed:true, deviceId:'pc', sub:'test'}, 'agent', {}, true);
      }};`, resolveDir: process.cwd() },
    plugins: [{ name: 'mock-store', setup(b) {
      b.onResolve({ filter: /auth\/store$/ }, () => ({ path: 'store', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const allowAttempt = () => true' }));
    } }],
    bundle: true, format: 'esm', write: false,
  })).outputFiles[0].text;
  const relay = { username: 'temporary', credential: 'dummy' };
  const requests = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    script, modules: true, compatibilityDate: '2026-11-01', compatibilityFlags: ['nodejs_compat'],
    bindings: { KDECK_REMOTE_ENABLED: 'true', KDECK_TURN_KEY_ID: 'test-key', KDECK_TURN_API_TOKEN: 'test-token' },
    outboundService(request) {
      requests.push(request.url);
      if (requests.length === 2) return Response.redirect('https://other.invalid/');
      return Response.json({ iceServers: [{ urls: ['stun:test.invalid'] }, relay] }, { status: 201 });
    },
  }));
  t.after(() => mf.dispose());
  const issued = await mf.dispatchFetch('https://test.invalid/');
  assert.equal(issued.status, 200);
  assert.deepEqual(await issued.json(), { relay });
  assert.equal((await mf.dispatchFetch('https://test.invalid/')).status, 503);
  assert.deepEqual(requests, Array(2).fill('https://rtc.live.cloudflare.com/v1/turn/keys/test-key/credentials/generate-ice-servers'));
});

function message(socket) {
  return new Promise(resolve => socket.addEventListener('message', event => resolve(event.data), { once: true }));
}

test('a reconnect can replace stale sockets without a late close tearing down the new pair', async t => {
  const { RemoteRoom } = await import('../remote-relay.mjs');
  let now = 100_000;
  t.mock.method(Date, 'now', () => now);
  const sockets = [];
  const state = {
    storage: { get: async () => [], put: async () => {}, setAlarm: async () => {} },
    getWebSockets: role => sockets.filter(s => !role || s.meta.role === role),
    acceptWebSocket: ws => sockets.push(ws),
    setWebSocketAutoResponse() {},
  };
  class FakeSocket {
    readyState = 1;
    messages = [];
    serializeAttachment(meta) { this.meta = meta; }
    deserializeAttachment() { return this.meta; }
    close() { this.readyState = 2; }
    send(data) { this.messages.push(data); }
  }
  const mock = (key, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
  };
  mock('WebSocketRequestResponsePair', class {});
  mock('WebSocketPair', class { constructor() { return [{}, new FakeSocket()]; } });
  mock('Response', class { constructor(_, { status }) { this.status = status; } });
  const room = new RemoteRoom(state);
  const join = role => room.fetch({ headers: new Headers({ role, ticket: crypto.randomUUID(), expires: '140000' }) });
  const old = new FakeSocket();
  old.serializeAttachment({ role: 'agent', connected: true, until: 300000 });
  old.close();
  sockets.push(old);
  assert.equal((await join('agent')).status, 101);
  const waiting = sockets.at(-1);
  assert.equal((await join('agent')).status, 409);
  now += 13_000;
  assert.equal((await join('agent')).status, 101);
  assert.equal(waiting.readyState, 2);
  const agent = sockets.at(-1);
  assert.equal((await join('phone')).status, 101);
  const phone = sockets.at(-1);
  room.webSocketClose(old);
  room.webSocketError(old);
  room.webSocketMessage(old, 'stale');
  room.webSocketMessage(phone, 'fresh');
  assert.deepEqual(agent.messages, ['KDECK_REMOTE_READY', 'fresh']);
  assert.deepEqual(phone.messages, []);
  assert.equal(agent.readyState, 1);
  assert.equal(phone.readyState, 1);
  assert.equal((await join('agent')).status, 409);
  agent.close();
  assert.equal((await join('agent')).status, 101);
  assert.equal(phone.readyState, 2);
  const replacement = sockets.at(-1);
  assert.equal((await join('phone')).status, 101);
  room.webSocketClose(agent);
  room.webSocketClose(phone);
  room.webSocketMessage(sockets.at(-1), 'reconnected');
  assert.deepEqual(replacement.messages, ['KDECK_REMOTE_READY', 'reconnected']);
});

test('Worker isolates account and desktop rooms, consumes tickets once and forwards records both ways',
  { timeout: 30000 }, async t => {
    const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
    const binding = config.durable_objects.bindings.find(b => b.name === 'REMOTE_ROOMS');
    assert.ok(config.migrations.some(m => m.new_sqlite_classes?.includes(binding.class_name)));
    const script = (await build({
      entryPoints: [config.main],
      // Exercise the real Worker router and class export without requiring a Next build.
      plugins: [{ name: 'stub-next', setup(b) {
        b.onResolve({ filter: /^\.\/\.open-next\/worker\.js$/ }, () => ({ path: 'next', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: 'export default { fetch: () => new Response("Next fallback") }',
        }));
      } }],
      bundle: true, format: 'esm', write: false,
    })).outputFiles[0].text;
    const mf = new Miniflare(convertV4MiniflareOptions({
      script, modules: true, compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
      durableObjects: { [binding.name]: { className: binding.class_name, useSQLite: true } },
      bindings: { KDECK_REMOTE_ENABLED: config.vars.KDECK_REMOTE_ENABLED, KDECK_REMOTE_SECRET: secret },
    }));
    t.after(() => mf.dispose());
    assert.equal(await (await mf.dispatchFetch('https://test.invalid/')).text(), 'Next fallback');
    const connect = ticket => mf.dispatchFetch('https://test.invalid/api/remote/socket', {
      headers: { Upgrade: 'websocket', Authorization: 'Bearer ' + ticket, role: 'agent' },
    });
    assert.equal((await connect('not-signed')).status, 401);
    assert.equal((await connect(await issue('phone'))).status, 404);
    const a = await issue('agent');
    const agent = (await connect(a)).webSocket;
    assert.ok(agent);
    agent.accept();
    assert.equal((await connect(a)).status, 403);
    assert.equal((await connect(await issue('agent'))).status, 409);
    assert.equal((await connect(await issue('phone', 'other'))).status, 404);
    assert.equal((await connect(await issue('phone', 'customer', 'bb'.repeat(32)))).status, 404);
    const ready = message(agent);
    const phone = (await connect(await issue('phone'))).webSocket;
    assert.ok(phone);
    phone.accept();
    assert.equal(await ready, 'KDECK_REMOTE_READY');
    assert.equal((await connect(await issue('phone'))).status, 409);
    const hello = message(phone);
    agent.send('hello');
    assert.equal(await hello, 'hello');
    const pong = message(phone);
    phone.send('KDECK_PING');
    assert.equal(await pong, 'KDECK_PONG');
    const proof = message(agent);
    phone.send('sealed proof');
    assert.equal(await proof, 'sealed proof');
    const closed = new Promise(resolve => agent.addEventListener('close', resolve));
    phone.close(1000, 'done');
    await closed;
    const replacement = (await connect(await issue('agent'))).webSocket;
    assert.ok(replacement);
    replacement.accept();
    const nextReady = message(replacement);
    const nextPhone = (await connect(await issue('phone'))).webSocket;
    assert.ok(nextPhone);
    nextPhone.accept();
    assert.equal(await nextReady, 'KDECK_REMOTE_READY');
    const nextHello = message(nextPhone);
    replacement.send('reconnected');
    assert.equal(await nextHello, 'reconnected');
    nextPhone.close(1000, 'done');
  });
