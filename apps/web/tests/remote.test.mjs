import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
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

test('Worker isolates account and desktop rooms, consumes tickets once and forwards records both ways',
  { timeout: 30000 }, async t => {
    const script = (await build({
      stdin: { contents: `import {upgradeRemote} from './remote-relay.mjs';
        export {RemoteRoom} from './remote-relay.mjs';
        export default {fetch:upgradeRemote};`, resolveDir: process.cwd() },
      bundle: true, format: 'esm', write: false,
    })).outputFiles[0].text;
    const mf = new Miniflare(convertV4MiniflareOptions({
      script, modules: true, compatibilityDate: '2026-11-01',
      durableObjects: { REMOTE_ROOMS: { className: 'RemoteRoom', useSQLite: true } },
      bindings: { KDECK_REMOTE_ENABLED: 'true', KDECK_REMOTE_SECRET: secret },
    }));
    t.after(() => mf.dispose());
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
  });
