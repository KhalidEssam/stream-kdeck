import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { database, ensureAccount, sql } from '../lib/db';
import { readSession, setPassword } from '../lib/auth/store';
import { googleAccount, googleNonceCookie, verifyGoogleToken } from '../lib/auth/google';
import { handler } from '../lib/auth/handlers';
import { NextRequest } from 'next/server';
import { GET, POST } from '../app/api/auth/google/route';

test('Google sign-in', async (t) => {
  const url = new URL(process.env.KDECK_TEST_URL!);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
  url.search = '';
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const name = 'kdeck_google_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE DATABASE ' + name);
  const original = global.fetch;
  t.after(async () => {
    global.fetch = original;
    await database().end();
    try {
      await admin.query('DROP DATABASE ' + name);
    } finally {
      await admin.end();
    }
  });
  process.env.NEON_DATABASE_URL = new URL('/' + name, url).href;
  delete process.env.KDECK_NEON_HTTP;
  const audience = (process.env.GOOGLE_WEB_CLIENT_ID = 'test.apps.googleusercontent.com');
  for (const file of ['schema.sql', 'auth.sql']) {
    await database().query(await readFile(new URL('../../../neon/' + file, import.meta.url), 'utf8'));
  }
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  global.fetch = async (url) => {
    assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({ keys: [{ ...jwk, kid: 'test' }] });
  };
  const email = 'user@gmail.com';
  const id = await ensureAccount(email);
  const jwt = (claims = {}) =>
    new SignJWT({
      sub: '123',
      email: 'User@gmail.com',
      email_verified: true,
      aud: audience,
      iss: 'https://accounts.google.com',
      exp: Math.floor(Date.now() / 1000) + 600,
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuedAt()
      .sign(privateKey);
  const post = (credential: string, origin?: string) =>
    handler(
      'google',
      true,
    )(
      new Request('https://example.invalid/api/mobile/google', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(origin && { origin }) },
        body: JSON.stringify({ credential, email: 'other@gmail.com', role: 'admin' }),
      }),
    );

  await t.test('web nonce and token verification', async () => {
    const config = GET();
    const { nonce, clientId } = await config.json();
    assert.equal(clientId, audience);
    assert.equal(config.cookies.get(googleNonceCookie)?.value, nonce);
    assert.equal(config.cookies.get(googleNonceCookie)?.httpOnly, true);
    assert.equal(config.headers.get('cache-control'), 'no-store');
    const token = await jwt({ nonce });
    assert.deepEqual(await verifyGoogleToken(token, nonce), { email, subject: 'google:123' });
    assert.equal(await verifyGoogleToken(token, 'x'.repeat(43)), null);
    assert.equal((await post(token)).status, 401);
    const webPost = (value: string) =>
      POST(
        new NextRequest('http://localhost:3000/api/auth/google', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:3000',
            'content-type': 'application/json',
            cookie: googleNonceCookie + '=' + value,
          },
          body: JSON.stringify({ credential: token }),
        }),
      );
    assert.equal((await webPost('x'.repeat(43))).status, 401);
    const web = await webPost(nonce);
    assert.equal(web.status, 200);
    assert.deepEqual(await web.json(), { ok: true });
    const cookie = web.headers.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/i);
    const session = await readSession(cookie.match(/kdeck-session=([\w-]+)/)![1]);
    assert.equal(session?.sub, id);
    assert.equal(session?.scope, 'google');
    assert.equal((await webPost(nonce)).status, 401);
    for (const claims of [
      { aud: 'other' },
      { iss: 'other' },
      { exp: 1 },
      { email_verified: false },
      { email: 'user@external.example' },
      { sub: '' },
    ]) {
      assert.equal(await verifyGoogleToken(await jwt(claims), null), null);
    }
    assert.ok(await verifyGoogleToken(await jwt({ email: 'a@work.example', hd: 'work.example' }), null));
    assert.equal((await post('invalid')).status, 401);
    assert.equal((await post(await jwt(), 'https://other.invalid')).status, 403);
  });

  await t.test('mobile keeps the KDeck ID and does not grant staff or password permissions', async () => {
    await sql`UPDATE kdeck.identities SET role='admin' WHERE id=${id}`;
    const result = await post(await jwt());
    assert.equal(result.status, 200);
    const session = await result.json();
    assert.equal(session.id, id);
    assert.equal(session.google, true);
    assert.equal(session.passwordSet, false);
    const user = await readSession(session.token);
    assert.equal(user?.scope, 'google');
    assert.equal(user?.role, null);
    assert.equal(await setPassword(session.token, 'new-password'), false);
    assert.equal((await post(await jwt())).status, 200);
    assert.equal((await post(await jwt({ sub: 'other' }))).status, 403);
    assert.equal((await post(await jwt({ email: 'unknown@gmail.com' }))).status, 403);
    assert.equal((await sql`SELECT id FROM kdeck.accounts`).length, 1);
    const second = 'other@gmail.com';
    await ensureAccount(second);
    assert.equal(await googleAccount({ email: second, subject: 'google:123' }), null);
    await sql`UPDATE kdeck.identities SET deleted_at=now() WHERE id=${id}`;
    assert.equal((await post(await jwt())).status, 403);
    assert.equal(await readSession(session.token), null);
  });
});
