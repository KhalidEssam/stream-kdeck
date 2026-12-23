import { NextRequest } from 'next/server';
import { proxy } from '../proxy';
import { ACCESS_TOKEN_COOKIE } from '../lib/auth/cookies';
import { POST as startOAuth } from '../app/api/integrations/[slug]/oauth/start/route';
import { GET as finishOAuth } from '../app/api/integrations/[slug]/oauth/callback/route';
import { POST as disconnect } from '../app/api/integrations/[slug]/disconnect/route';
import { GET as connection } from '../app/api/integrations/[slug]/connection/route';
import { executeCloudAction } from '../lib/integrations/cloud/executor';
import { reviewerEmail, seedReviewer } from '../scripts/reviewer-fixture';
import { deletionRequest } from '../lib/deletion-request';
import { processDeletion, deletionMaintenance } from '../lib/deletion-worker';
import { reconcileSubscription } from '../lib/paymob-subscriptions';
import { processPaymobTransactionPayload } from '../lib/paymob-processing';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { database, ensureAccount, sql } from '../lib/db';
import {
  createSession,
  consumeChallenge,
  digest,
  issueChallenge,
  passwordLogin,
  readSession,
  revoke,
  setPassword,
} from '../lib/auth/store';
import { activate, deviceAction } from '../lib/agent';
import { GET as catalog, POST as agentPost } from '../app/api/agent/[action]/route';
import { generate } from '../lib/ai';
import { handler } from '../lib/auth/handlers';
import { getBillingHistory, getCustomerDashboard, getDesktopLicense } from '../lib/dashboard-data';
import { deriveLicenseKey, provisionPaidOrder } from '../lib/licenses';
import { checkExistingSubscriptionForCheckout } from '../lib/subscriptions';
import { getAdminStats, getUser, getLicense, listLicenses, listSubscriptions, listUsers, parseSearch } from '../lib/admin-data';
import { requestTransfer, reviewTransfer, cancelTransfer, transferHistory } from '../lib/license-transfer';
import { createOAuthState, consumeOAuthState } from '../lib/integrations/oauth/state';
import { getCloudToken, upsertCloudTokens } from '../lib/integrations/oauth/tokens';

test('Neon server flows', async (t) => {
  const url = new URL(process.env.KDECK_TEST_URL!);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
  url.search = '';
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const name = 'kdeck_review_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE DATABASE ' + name);
  process.env.NEON_DATABASE_URL = new URL('/' + name, url).href;
  process.env.KDECK_AUTH_SECRET = randomUUID();
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY = 'ab'.repeat(32);
  process.env.GEMINI_API_KEY = 'synthetic';
  process.env.RESEND_API_KEY = 'synthetic';
  process.env.EMAIL_FROM = 'test@example.invalid';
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
  for (const file of ['schema.sql', 'auth.sql', 'deletion.sql', 'license-transfers.sql']) {
    await database().query(await readFile(new URL('../../../neon/' + file, import.meta.url), 'utf8'));
  }
  await t.test('review fixture uses ordinary password and device validation and rejects a local identity as a bearer', async () => {
    const password = randomUUID();
    const license = 'CS-' + randomUUID().replaceAll('-', '').toUpperCase().slice(0,20).match(/.{4}/g)!.join('-');
    const target = process.env.NEON_DATABASE_URL!;
    await assert.rejects(seedReviewer('postgresql://host.invalid/kdeck_review_test', password, license), /loopback/);
    const reviewer = await seedReviewer(target, password, license);
    await assert.rejects(seedReviewer(target, password, license), /clean review/);
    for (let attempt = 0; attempt < 2; attempt++) {
      const signed = await passwordLogin(reviewerEmail, password);
      assert.equal(signed?.id, reviewer);
      assert.equal(signed?.role, null);
    }
    const activation = await activate({ key: license, deviceFingerprint: 'review-vm' }, 'review');
    const device = await readSession((await activation.json()).token);
    assert.equal(device?.sub, reviewer);
    assert.equal(device?.licensed, true);
    assert.equal(device?.aiPro, false);
    assert.equal((await agentPost(new Request('https://example.invalid/api/agent/session', {
      method: 'POST', headers: { authorization: 'Bearer local-' + 'a'.repeat(64) }, body: '{}',
    }), { params: Promise.resolve({ action: 'session' }) })).status, 401);
    assert.equal((await sql`SELECT 1 FROM kdeck.subscriptions WHERE user_id=${reviewer}`).length, 0);
  });

  const email = 'test@example.invalid';
  const id = await ensureAccount(email);
  await sql`UPDATE kdeck.identities SET role='admin' WHERE id=${id}`;
  const [plugin] = await sql`INSERT INTO kdeck.integration_plugins(slug,name,category,icon,status)
    VALUES ('test','test','test','test','published') RETURNING id`;
  await t.test('imported passwords require email access, including during checkout', async () => {
    assert.equal(await passwordLogin(email, 'new-password', true), null);
    const link = await issueChallenge(id, 'link');
    const hits = await Promise.all([consumeChallenge('link', link), consumeChallenge('link', link)]);
    assert.equal(hits.filter(Boolean).length, 1);
    const account = await createSession(id, 'account');
    assert.equal((await readSession(account.token))?.role, null);
    assert.equal((await readSession(account.token))?.showAdminLink, true);
    assert.ok(await setPassword(account.token, 'new-password'));
    assert.equal((await passwordLogin(email, 'new-password'))?.id, id);
    assert.equal(await passwordLogin(email, 'bad-password'), null);
    const code = await issueChallenge(id, 'staff');
    assert.equal(await consumeChallenge('code', code, email), null);
    assert.equal((await consumeChallenge('staff', code, email))?.id, id);
    const staff = await createSession(id, 'staff');
    assert.equal((await readSession(staff.token))?.role, 'admin');
    await revoke(staff.token);
    assert.equal(await readSession(staff.token), null);
    assert.ok((await listUsers()).some(user => user.id === id));
  });

  await t.test('owners need staff sign-in even when already signed in to their customer dashboard', async () => {
    const owner = await ensureAccount('owner-login@example.invalid');
    await sql`UPDATE kdeck.identities SET role='owner' WHERE id=${owner}`;
    const visit = (path: string, token: string) => proxy(new NextRequest('https://example.invalid' + path, {
      headers: { cookie: `${ACCESS_TOKEN_COOKIE}=${token}` },
    }));
    for (const scope of ['account', 'google', 'support'] as const) {
      const { token } = await createSession(owner, scope);
      const session = await readSession(token);
      assert.equal(session?.showAdminLink, scope !== 'support');
      assert.equal(session?.role, null);
      for (const path of ['/admin', '/admin/platform', '/admin/users?page=2']) {
        const response = await visit(path, token);
        assert.equal(response.status, 307);
        const redirect = new URL(response.headers.get('location')!);
        assert.equal(redirect.pathname, '/admin/login');
        assert.equal(redirect.searchParams.get('next'), path);
      }
      assert.equal((await visit('/admin/login', token)).status, 200);
      assert.equal((await visit('/dashboard', token)).status, 200);
    }
    const verified = await createSession(owner, 'staff');
    assert.equal((await readSession(verified.token))?.showAdminLink, true);
    assert.equal((await visit('/admin', verified.token)).status, 200);
    assert.equal((await visit('/admin/platform', verified.token)).status, 200);
    const admin = await createSession(id, 'staff');
    assert.equal((await readSession(admin.token))?.showAdminLink, true);
    assert.equal((await visit('/admin', admin.token)).status, 200);
    assert.equal((await visit('/admin/platform', admin.token)).headers.get('location'), 'https://example.invalid/forbidden');
    await sql`UPDATE kdeck.identities SET role=NULL WHERE id=${owner}`;
    assert.equal((await readSession(verified.token))?.showAdminLink, false);
    const customer = await createSession(owner, 'account');
    assert.equal((await readSession(customer.token))?.showAdminLink, false);
  });

  await t.test('mobile code delivery, replay protection, password setup and logout', async () => {
    const email = 'mobile@example.invalid';
    const mobile = await ensureAccount(email);
    let code = '';
    global.fetch = async (_url, options) => {
      code = JSON.parse(String(options?.body)).text.match(/\d{8}/)[0];
      return Response.json({ ok: true });
    };
    const post = (action: Parameters<typeof handler>[0], body: object, token = '') =>
      handler(
        action,
        true,
      )(
        new Request('https://example.invalid', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify(body),
        }),
      );
    assert.equal((await post('code', { email })).status, 200);
    assert.equal((await post('verify', { email, code: '000' })).status, 401);
    const session = await (await post('verify', { email, code })).json();
    assert.equal(session.id, mobile);
    assert.equal(session.passwordSet, false);
    assert.equal((await post('verify', { email, code })).status, 401);
    assert.equal(
      (await post('set-password', { password: 'strong-new-password' }, session.token)).status,
      200,
    );
    assert.equal((await post('session', {}, session.token)).status, 200);
    assert.equal((await post('logout', {}, session.token)).status, 200);
    assert.equal((await post('session', {}, session.token)).status, 401);
    const passwordSession = await (await post('password-login', { email, password: 'strong-new-password' })).json();
    assert.equal(passwordSession.id, mobile);
    assert.equal(passwordSession.passwordSet, true);
    assert.equal((await post('logout', {}, passwordSession.token)).status, 200);
  });

  await t.test('the public agent API holds AI and local plugins without disabling commands or OAuth', async () => {
    const context = (action: string) => ({ params: Promise.resolve({ action }) });
    const request = new Request('https://example.invalid/api/agent');
    for (const action of ['ai', 'connect', 'connection']) {
      const result = await agentPost(request, context(action));
      assert.equal(result.status, 403);
      assert.deepEqual(await result.json(), { error: 'FEATURE_UNAVAILABLE' });
    }
    await sql`INSERT INTO kdeck.integration_plugins(slug,name,category,icon,status,connector_type)
      VALUES ('obs','OBS','test','test','published','local-websocket')`;
    const plugins = await (await catalog(request, context('plugins'))).json();
    assert.deepEqual(plugins.map((p: {slug: string}) => p.slug), ['test']);
    const [pack] = await sql`INSERT INTO kdeck.packs(slug,name,icon) VALUES ('test','test','test') RETURNING id`;
    await sql`INSERT INTO kdeck.pack_tools(pack_id,label,prompt,output_mode,kind,command)
      VALUES (${pack.id},'hidden','synthetic','viewer','ai',NULL),(${pack.id},'visible','','viewer','command','echo')`;
    const packs = await (await catalog(request, context('packs'))).json();
    assert.deepEqual(packs[0].pack_tools.map((t: {kind: string}) => t.kind), ['command']);
  });

  await t.test('device access, account separation, connection data and credit limits', async () => {
    await sql`INSERT INTO kdeck.licenses(user_id,key_hash,credits_used) VALUES (${id},${digest('demo')},49)`;
    const key = 'demo';
    const result = await activate({ key, deviceFingerprint: 'device' }, 'test');
    assert.equal(result.status, 200);
    const { token } = await result.json();
    const user = (await readSession(token))!;
    assert.equal(user.creditsRemaining, 1);
    assert.equal(user.role, null);
    assert.equal(await setPassword(token, 'unauthorized'), false);
    assert.equal((await activate({ key, deviceFingerprint: 'other' }, 'test')).status, 409);
    const body = { pluginId: plugin.id };
    await deviceAction('install', user, body);
    assert.deepEqual(await (await deviceAction('installed', user, {})).json(), [plugin.id]);
    const metadata = { nested: [{ password: 'synthetic-obs' }] };
    assert.equal((await deviceAction('connect', user, { ...body, metadata })).status, 403);
    assert.equal((await deviceAction('install', user, { ...body, metadata })).status, 400);
    assert.equal((await sql`SELECT 1 FROM kdeck.user_device_connections`).length, 0);
    await sql`INSERT INTO kdeck.user_device_connections(user_id,device_id,plugin_id,status,metadata)
      VALUES (${id},${user.deviceId},${plugin.id},'connected',${metadata})`;
    const legacy = await deviceAction('connection', user, body);
    assert.equal(legacy.status, 403);
    assert.ok(!(await legacy.text()).includes('synthetic-obs'));
    assert.equal((await deviceAction('disconnect', user, body)).status, 200);
    assert.deepEqual(await sql`SELECT metadata,status FROM kdeck.user_device_connections`,
      [{ metadata: {}, status: 'not_configured' }]);
    global.fetch = async () => new Response('', { status: 500 });
    assert.equal((await generate(user, token, { prompt: 'test' })).status, 502);
    assert.equal((await readSession(token))?.creditsRemaining, 1);
    global.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: 'result' }] } }] });
    const calls = await Promise.all([1, 2].map(() => generate(user, token, { prompt: 'test' })));
    assert.deepEqual(calls.map((r) => r.status).sort(), [200, 402]);
    assert.equal((await getCustomerDashboard(id, email)).credits.remaining, 0);
    await sql`UPDATE kdeck.licenses SET status='revoked' WHERE user_id=${id}`;
    assert.equal(await readSession(token), null);
  });

  await t.test('payment retries and upgrades preserve the original license and account', async () => {
    process.env.LICENSE_KEY_SECRET = randomUUID();
    const { vars } = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
    assert.equal(vars.LICENSE_EMAIL_FROM, 'KDeck <support@kdeck.rwaq.app>');
    process.env.LICENSE_EMAIL_FROM = vars.LICENSE_EMAIL_FROM;
    const email = 'buyer@example.invalid';
    const buyer = await ensureAccount(email);
    const order = { userId: buyer, email, plan: 'desktop_license' as const, paymobOrderId: 'order-1' };
    const upgrade = { userId: buyer, email, plan: 'ai_pro_yearly' as const, paymobOrderId: 'order-2' };
    const keys = new Set<string>();
    global.fetch = async (_url, options) => {
      const message = JSON.parse(String(options?.body));
      assert.equal(message.to, email);
      assert.equal(message.from, 'KDeck <support@kdeck.rwaq.app>');
      keys.add(message.text.match(/CS-[A-F0-9-]+/)[0]);
      return Response.json({ ok: true });
    };
    for (const input of [order, upgrade]) {
      assert.equal((await provisionPaidOrder(input)).status, 'created');
      assert.equal((await provisionPaidOrder(input)).status, 'already_processed');
    }
    assert.equal(keys.size, 1);
    const [key] = keys;
    assert.deepEqual(await sql`SELECT key_hash FROM kdeck.licenses WHERE user_id=${buyer}`,
      [{ key_hash: digest(key.toLowerCase()) }]);
    assert.deepEqual(await sql`SELECT paymob_order_id FROM kdeck.subscriptions WHERE user_id=${buyer}`,
      [{ paymob_order_id: 'order-2' }]);
    assert.equal((await checkExistingSubscriptionForCheckout(upgrade)).exists, true);
    assert.equal(await passwordLogin(email, 'unverified', true), null);
  });

  await t.test('dashboard keeps an activated PC selected and shows only fulfilled purchases for this account', async () => {
    process.env.LICENSE_KEY_SECRET = randomUUID();
    const email = 'desktop@example.invalid';
    const customer = await ensureAccount(email);
    await sql`INSERT INTO kdeck.checkout_orders(order_id,user_id,plan,amount_cents,currency)
      VALUES ('desktop-paid',${customer},'desktop_license',1299,'USD'),
             ('desktop-unpaid',${customer},'desktop_license',2500,'USD')`;
    await sql`INSERT INTO kdeck.licenses(user_id,key_hash,status,device_fingerprint,paymob_order_id,created_at)
      VALUES (${customer},${randomUUID()},'active','test-pc','desktop-paid',now()-interval '1 day'),
             (${customer},${randomUUID()},'revoked',null,'desktop-old',now())`;
    const { license, licenseKey } = await getDesktopLicense(customer, email);
    assert.equal(license?.deviceName, null);
    assert.equal(license?.deviceFingerprint, 'test-pc');
    assert.ok(licenseKey);
    assert.equal((await getDesktopLicense(customer, null)).licenseKey, null);
    const { purchases, subscriptions } = await getBillingHistory(customer);
    assert.deepEqual(purchases.map(p => [p.license.paymobOrderId, p.amountCents, p.currency]), [
      ['desktop-old', null, null], ['desktop-paid', 1299, 'USD'],
    ]);
    assert.equal(subscriptions.length, 0);
    await sql`UPDATE kdeck.licenses SET status='revoked' WHERE user_id=${customer}`;
    assert.equal((await getDesktopLicense(customer, email)).licenseKey, null);
  });

  await t.test('OAuth state is single-use and encrypted tokens round-trip', async () => {
    const account = { userId: id, pluginId: plugin.id, provider: 'test' };
    const { rawState } = await createOAuthState({
      ...account,
      requestedScopes: ['read'],
      redirectUri: 'https://example.invalid',
    });
    assert.equal((await consumeOAuthState(rawState)).userId, id);
    await assert.rejects(consumeOAuthState(rawState));
    await upsertCloudTokens({
      ...account,
      tokenResponse: { access_token: 'dummy' },
      fallbackScopes: ['read'],
    });
    assert.equal((await getCloudToken(id, plugin.id))?.accessToken, 'dummy');
  });
  process.env.NEXT_PUBLIC_SITE_URL = 'https://example.invalid';
  await t.test('OAuth binds a playback grant to the installed plugin, original device session and account', async () => {
    const base = 'https://example.invalid';
    process.env.SPOTIFY_CLIENT_ID = 'test';
    const sub = await ensureAccount('playback@example.invalid');
    await sql`INSERT INTO kdeck.licenses(user_id,key_hash) VALUES (${sub},${digest('music')})`;
    const activatePlayer = async () => (await (await activate({ key: 'music', deviceFingerprint: 'player' }, 'test')).json()).token;
    let token = await activatePlayer();
    const [music] = await sql`INSERT INTO kdeck.integration_plugins(slug,name,category,icon,status,connector_type)
      VALUES ('spotify','Spotify','test','test','published','oauth2') RETURNING id`;
    await sql`INSERT INTO kdeck.integration_plugins(slug,name,category,icon,status,connector_type)
      VALUES ('github','GitHub','test','test','published','oauth2')`;
    const [next, save] = await sql`INSERT INTO kdeck.integration_tools(plugin_id,slug,name,action_id,execution_mode,status)
      VALUES (${music.id},'next','Next','spotify.playback.next','cloud','published'),
             (${music.id},'save','Save','spotify.track.save','cloud','published') RETURNING id`;
    const list = await (await catalog(new Request(base), { params: Promise.resolve({ action: 'plugins' }) })).json();
    assert.ok(!list.some((item: { slug: string }) => item.slug === 'github'));
    assert.deepEqual(list.find((item: { slug: string }) => item.slug === 'spotify').integration_tools.map((x: { id: string }) => x.id), [next.id]);
    await deviceAction('install', (await readSession(token))!, { pluginId: music.id });
    const context = { params: Promise.resolve({ slug: 'spotify' }) };
    const device = (method = 'POST') => new NextRequest(base, {
      method, headers: { authorization: 'Bearer ' + token },
      body: method === 'GET' ? undefined : JSON.stringify({ scopes: ['repo'], deviceId: 'spoof', returnUrl: 'https://elsewhere.invalid' }),
    });
    const callback = base + '/api/integrations/spotify/oauth/callback';
    const start = async () => {
      const response = await startOAuth(device(), context);
      assert.equal(response.status, 200);
      const auth = new URL((await response.json()).authorizeUrl);
      assert.equal(auth.searchParams.get('redirect_uri'), callback);
      assert.equal(auth.searchParams.get('scope'), 'user-read-playback-state user-modify-playback-state');
      assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
      return auth.searchParams.get('state')!;
    };
    const finish = async (state: string, query = 'code=test', cookie = '') => {
      const result = await finishOAuth(new NextRequest(callback + '?state=' + state + '&' + query, { headers: { cookie } }), context);
      return result.headers.get('location');
    };
    const result = base + '/integration-result';
    const failed = result + '?incomplete=1';
    const status = async () => (await (await connection(device('GET'), context)).json()).status;
    let account = 'demo';
    let requested = 0;
    let extra = false;
    let revoked = false;
    global.fetch = async (url, options) => {
      requested++;
      if (String(url).endsWith('/me')) return Response.json({ account_id: account, display_name: 'Demo' });
      if (String(url).endsWith('/next')) return new Response(null, { status: revoked ? 401 : 204 });
      assert.equal(String(url), 'https://accounts.spotify.com/api/token');
      const form = new URLSearchParams(String(options?.body));
      assert.ok(!form.has('client_secret'));
      assert.ok(form.has('code_verifier') || form.has('refresh_token'));
      return Response.json({ access_token: 'fake', refresh_token: 'test', expires_in: 3600, ...(extra ? { scope: 'repo' } : {}) });
    };
    const denied = await start();
    assert.equal(await finish(denied, 'error=access_denied'), failed);
    assert.equal(await finish(denied), failed);
    const other = await createSession(id, 'account');
    assert.equal(await finish(await start(), 'code=test', 'kdeck-session=' + other.token), failed);
    const old = await start();
    await revoke(token);
    token = await activatePlayer();
    assert.equal(await finish(old), failed);
    assert.equal(requested, 0);
    extra = true;
    assert.equal(await finish(await start()), failed);
    extra = false;
    assert.equal(await finish(await start()), result);
    assert.equal(await status(), 'connected');
    account = 'different';
    assert.equal(await finish(await start()), failed);
    assert.equal((await getCloudToken(sub, music.id))?.providerAccountId, 'demo');
    const action = { userId: sub, pluginId: music.id, params: {}, confirmed: true };
    assert.equal((await executeCloudAction({ ...action, toolId: save.id, actionId: 'spotify.track.save' })).success, false);
    assert.equal((await executeCloudAction({ ...action, toolId: next.id, actionId: 'spotify.playback.next' })).success, true);
    await sql`UPDATE kdeck.user_cloud_connection_tokens SET expires_at=now()-interval '1 hour' WHERE user_id=${sub}`;
    assert.equal(await status(), 'connected');
    revoked = true;
    assert.equal((await executeCloudAction({ ...action, toolId: next.id, actionId: 'spotify.playback.next' })).success, false);
    assert.equal(await status(), 'expired');
    account = 'demo';
    assert.equal(await finish(await start()), result);
    await sql`UPDATE kdeck.user_cloud_connection_tokens SET expires_at=now()-interval '1 hour',refresh_token_ciphertext=NULL WHERE user_id=${sub}`;
    assert.equal(await status(), 'expired');
    const waiting = await start();
    assert.deepEqual(await (await disconnect(device(), context)).json(), { ok: true, manual: true });
    assert.equal(await finish(waiting), failed);
    assert.equal(await status(), 'not_configured');
    assert.equal(await getCloudToken(sub, music.id), null);
  });
  const request = (method: string, body: object, origin = 'https://example.invalid') =>
    new Request('https://example.invalid/api/dashboard/account', {
      method, headers: { origin, 'Content-Type':'application/json' }, body:JSON.stringify(body),
    });
  async function getCode(email: string) {
    let code = '';
    global.fetch = async (_url, options) => {
      const message = JSON.parse(String(options?.body));
      assert.equal(message.to, email);
      code = message.text.match(/\b\d{8}\b/)[0];
      return Response.json({});
    };
    assert.equal((await deletionRequest(request('POST',{ action:'code', email }),null)).status,202);
    assert.ok(code);
    return { email, code, confirmed:true };
  }

  await t.test('signed-out unlicensed account, recent proof, scope, origin, idempotency and retention', async () => {
    const email = 'abandoned@example.invalid';
    const sub = await ensureAccount(email);
    const session = await createSession(sub,'account');
    const support = await createSession(sub,'support');
    const credentials = await getCode(email);
    const confirm = () => deletionRequest(request('DELETE',credentials),null);
    assert.equal((await deletionRequest(request('DELETE',credentials,'https://other.invalid'),null)).status,403);
    assert.equal((await deletionRequest(request('DELETE',credentials),await readSession(support.token))).status,403);
    assert.equal((await deletionRequest(request('DELETE',{...credentials,userId:id}),null)).status,400);
    assert.equal((await deletionRequest(request('DELETE',{...credentials,confirmed:false}),null)).status,400);
    await sql`UPDATE kdeck.deletion_codes SET expires_at=now() WHERE user_id=${sub}`;
    assert.equal((await confirm()).status,401);
    Object.assign(credentials,await getCode(email));
    const challenge = await issueChallenge(sub,'link');
    const first = await confirm();
    assert.equal(first.status,202);
    const {receipt} = await first.json();
    assert.equal((await (await confirm()).json()).receipt,receipt);
    assert.equal(await readSession(session.token),null);
    assert.equal(await consumeChallenge('link',challenge),null);
    assert.equal(await processDeletion(),'complete');
    const check = () => deletionRequest(request('POST',{action:'status',receipt}),null);
    assert.equal((await (await check()).json()).complete,true);
    assert.equal((await sql`SELECT id FROM kdeck.accounts WHERE id=${sub}`).length,0);
    assert.notEqual(await ensureAccount(email),sub);
    await sql`UPDATE kdeck.deletions SET completed_at=now()-interval '91 days' WHERE receipt=${receipt}`;
    await deletionMaintenance();
    assert.equal((await check()).status,404);
  });

  await t.test('paid device invalidation, OAuth outage, retry, scoped purge and late payment', async () => {
    const email='paid@example.invalid';
    const sub=await ensureAccount(email);
    await sql`INSERT INTO kdeck.licenses(user_id,key_hash,paymob_order_id) VALUES(${sub},${digest('paid-key')},'777')`;
    await sql`INSERT INTO kdeck.checkout_orders(order_id,user_id,plan,amount_cents,currency)
      VALUES('777',${sub},'desktop_license',1900,'EGP')`;
    const {token}=await (await activate({key:'paid-key',deviceFingerprint:'pc'},'test')).json();
    const user=(await readSession(token))!;
    await deviceAction('install',user,{pluginId:plugin.id});
    await sql`INSERT INTO kdeck.user_device_connections(user_id,device_id,plugin_id,status)
      VALUES(${sub},'pc',${plugin.id},'connected')`;
    await sql`INSERT INTO kdeck.user_cloud_connections(user_id,plugin_id,status) VALUES(${sub},${plugin.id},'connected')`;
    await sql`INSERT INTO kdeck.ai_usage_log(user_id) VALUES(${sub})`;
    await upsertCloudTokens({userId:sub,pluginId:plugin.id,provider:'twitch',tokenResponse:{access_token:'fake'},fallbackScopes:[]});
    const credentials=await getCode(email);
    assert.equal((await deletionRequest(request('DELETE',credentials),user)).status,403);
    assert.equal((await deletionRequest(request('DELETE',credentials),null)).status,202);
    const revoked = await agentPost(new Request('https://example.invalid/api/agent/session',{
      method:'POST',headers:{authorization:'Bearer '+token},body:'{}',
    }),{params:Promise.resolve({action:'session'})});
    assert.equal(revoked.status,410);
    assert.equal(await readSession(token),null);
    process.env.TWITCH_CLIENT_ID='test';
    global.fetch=async()=>new Response('',{status:503});
    assert.equal(await processDeletion(),'connections');
    assert.ok(await getCloudToken(sub,plugin.id));
    await sql`UPDATE kdeck.deletions SET next_attempt=now() WHERE user_id=${sub}`;
    global.fetch=async()=>Response.json({});
    assert.equal(await processDeletion(),'complete');
    for (const table of ['licenses','ai_usage_log','user_device_connections','user_cloud_connections',
      'user_plugin_installs','user_cloud_connection_tokens','checkout_orders']) {
      assert.equal((await database().query('SELECT 1 FROM kdeck.'+table+' WHERE user_id=$1',[sub])).rowCount,0);
    }
    assert.ok(await getCloudToken(id,plugin.id));
    const late=()=>processPaymobTransactionPayload({obj:{success:true,order:{id:777},currency:'EGP',amount_cents:1900,email}});
    assert.equal((await late()).status,'ignored_unbound_order');
    assert.equal((await sql`SELECT 1 FROM kdeck.identities WHERE email=${email}`).length,0);
    const replacement=await ensureAccount(email);
    assert.equal((await late()).status,'ignored_unbound_order');
    assert.equal((await sql`SELECT 1 FROM kdeck.licenses WHERE user_id=${replacement}`).length,0);
    global.fetch = async () => new Response('', { status: 503 });
    await assert.rejects(deletionMaintenance(), /Support notification pending/);
    let notices = 0;
    global.fetch = async (url, options) => {
      assert.equal(String(url), 'https://api.resend.com/emails');
      const alert = JSON.parse(String(options?.body));
      assert.equal(alert.to, 'support@kdeck.rwaq.app');
      assert.match(alert.text,/1 unmatched/);
      assert.ok(!alert.text.includes(email) && !alert.text.includes('777'));
      notices++;
      return Response.json({});
    };
    await deletionMaintenance();
    await deletionMaintenance();
    assert.equal(notices,1);
  });

  await t.test('active, past due, missing references, cancellation readback, out-of-order events and worker lease', async () => {
    const email='subscriber@example.invalid';
    const sub=await ensureAccount(email);
    await sql`INSERT INTO kdeck.subscriptions(user_id,status,paymob_subscription_id,paymob_order_id)
      VALUES(${sub},'past_due','21','121'),(${sub},'active',NULL,'122')`;
    const credentials=await getCode(email);
    const {receipt}=await (await deletionRequest(request('DELETE',credentials),null)).json();
    process.env.PAYMOB_API_KEY='synthetic';
    global.fetch=async()=>new Response('',{status:503});
    assert.equal(await processDeletion(),'billing');
    const retry=async()=>{await sql`UPDATE kdeck.deletions SET next_attempt=now() WHERE receipt=${receipt}`;};
    const stopped=new Set(['22']);
    let posts=0;
    global.fetch=async (url) => {
      if(String(url).endsWith('/auth/tokens')) return Response.json({token:'test'});
      const id=String(url).match(/subscriptions\/(\d+)/)![1];
      if(String(url).endsWith('/cancel')) {
        posts++;
        stopped.add(id);
        return new Response('',{status:409});
      }
      return Response.json({id,client_info:{email},state:stopped.has(id)?'canceled':'active'});
    };
    await retry();
    assert.equal(await processDeletion(),'billing');
    assert.equal(posts,1);
    const billing = global.fetch;
    let alerted = false;
    global.fetch = async (_url, options) => {
      assert.match(String(options?.body),/1 delayed/);
      assert.ok(!String(options?.body).includes(receipt));
      alerted = true;
      return Response.json({});
    };
    await sql`UPDATE kdeck.deletions SET requested_at=now()-interval '25 hours' WHERE receipt=${receipt}`;
    assert.equal((await deletionMaintenance()).overdue,1);
    assert.equal(alerted,true);
    global.fetch = billing;
    assert.equal(await reconcileSubscription('121','21','1'),'ignored');
    await sql`UPDATE kdeck.subscriptions SET paymob_subscription_id='22' WHERE user_id=${sub} AND paymob_order_id='122'`;
    await retry();
    const outcomes=await Promise.all([processDeletion(),processDeletion()]);
    assert.deepEqual(outcomes.sort(),['complete','idle']);
    assert.equal(posts,1);
    assert.equal((await sql`SELECT id FROM kdeck.subscriptions WHERE user_id=${sub}`).length,0);
  });
  await t.test('rate limits apply even when there is no account', async () => {
    const email = 'missing@example.invalid';
    const send = () => deletionRequest(request('POST', { action: 'code', email }), null);
    const check = () => deletionRequest(request('DELETE', { email, code: '12345678', confirmed: true }), null);
    for (let n = 0; n < 4; n++) assert.equal((await send()).status, 202);
    assert.equal((await send()).status, 429);
    for (let n = 0; n < 6; n++) assert.equal((await check()).status, 401);
    assert.equal((await check()).status, 429);
  });

  await t.test('restricted runtime can finalize only the leased request and a rollback restores the fixture', async t => {
    const [role] = await sql`SELECT rolsuper FROM pg_roles WHERE rolname=current_user`;
    if (!role.rolsuper) return t.skip('Requires a disposable local cluster with test role creation');
    const sub = await ensureAccount('runtime@example.invalid');
    const session = await createSession(sub,'account');
    const client = await database().connect();
    const runtime = 'test_' + randomUUID().replaceAll('-', '');
    try {
      await client.query('BEGIN');
      await client.query('CREATE ROLE ' + runtime + ' NOLOGIN');
      const grants = await readFile(new URL('../../../neon/runtime.sql', import.meta.url), 'utf8');
      await client.query(grants.replaceAll('kdeck_runtime', runtime));
      await client.query('SET LOCAL ROLE ' + runtime);
      await client.query("INSERT INTO kdeck.deletion_codes VALUES ($1,'test-proof',now()+interval '1 minute')", [sub]);
      const result = await client.query("SELECT kdeck.request_deletion('test-proof', $1) AS receipt", [sub]);
      const receipt = result.rows[0].receipt;
      const lease = randomUUID();
      await client.query('UPDATE kdeck.deletions SET lease=$1 WHERE receipt=$2', [lease, receipt]);
      const finish = async (key: string) =>
        (await client.query('SELECT kdeck.finish_deletion($1,$2) AS done', [receipt,key])).rows[0].done;
      assert.equal(await finish(randomUUID()),false);
      assert.equal(await finish(lease),true);
      assert.equal((await client.query('SELECT id FROM kdeck.accounts WHERE id=$1',[sub])).rowCount,0);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    assert.equal((await readSession(session.token))?.sub,sub);
  });

  await t.test('staff counts span all pages and lookup finds older customers and purchases', async () => {
    const before = await getAdminStats();
    const customer = await ensureAccount('history@example.invalid');
    await sql`INSERT INTO kdeck.licenses(user_id,key_hash,status,device_name,paymob_order_id,created_at)
      SELECT ${customer},gen_random_uuid()::text,'active','Studio '||n,'historic-'||n,now()-n*interval '1 day'
      FROM generate_series(1,225) n`;
    await sql`INSERT INTO kdeck.subscriptions(user_id,status,paymob_subscription_id)
      SELECT ${customer},'active','demo-'||n FROM generate_series(1,215) n`;
    const stats = await getAdminStats();
    assert.equal(stats.totalCustomers,before.totalCustomers+1);
    assert.equal(stats.totalLicenses,before.totalLicenses+225);
    assert.equal(stats.activeLicenses,before.activeLicenses+225);
    assert.equal(stats.activeSubscriptions,before.activeSubscriptions+215);
    assert.equal(stats.recentLicenses.length,6);
    const account = await getUser(customer);
    assert.equal(account?.licenses.length,225);
    assert.equal(account?.subscriptions.length,215);
    const license = account!.licenses[224];
    assert.equal((await getLicense(license.id))?.paymobOrderId,'historic-225');
    assert.equal(await getLicense('invalid'),null);
    for (const q of ['HISTORY@','historic-225','studio 225',license.id,customer,'demo-215']) {
      assert.equal((await listUsers(parseSearch({ q },'users')))[0].id,customer);
    }
    assert.equal((await listUsers(parseSearch({ q:'%_' },'users'))).length,0);
    const search = parseSearch({ q:'history@', filter:'active', page:'9' },'licenses');
    assert.equal((await listLicenses(search))[24].id,license.id);
    assert.equal((await listSubscriptions(search))[0].matches,215);
    await sql`UPDATE kdeck.identities SET deleted_at=now() WHERE id=${customer}`;
    assert.equal((await getAdminStats()).totalLicenses,before.totalLicenses);
    assert.equal(await getUser(customer),null);
    assert.equal(await getLicense(license.id),null);
  });

  await t.test('transfer requires the customer and staff, rotates the key once and preserves other sessions', async () => {
    process.env.LICENSE_KEY_SECRET = randomUUID();
    const email = 'move@example.invalid';
    const userId = await ensureAccount(email);
    const order = { userId, email, plan: 'desktop_license' as const, paymobOrderId: 'move-order' };
    const key = deriveLicenseKey(order);
    const [license] = await sql`INSERT INTO kdeck.licenses(user_id,key_hash,paymob_order_id,credits_used)
      VALUES(${userId},${digest(key.toLowerCase())},${order.paymobOrderId},7) RETURNING id`;
    const session = await createSession(userId,'account');
    const customer = (await readSession(session.token))!;
    const staffId = await ensureAccount('staff-transfer@example.invalid');
    await sql`UPDATE kdeck.identities SET role='admin' WHERE id=${staffId}`;
    const staff = (await readSession((await createSession(staffId,'staff')).token))!;
    const history = () => transferHistory(license.id);
    const request = () => requestTransfer(customer,license.id,'replacement');
    assert.equal(await request(),false);
    const device = await activate({ key, deviceFingerprint: 'previous' },'move');
    const originalToken = (await device.json()).token;
    assert.ok(await readSession(originalToken));
    assert.equal(await requestTransfer({...customer,scope:'support'},license.id,'replacement'),false);
    assert.equal(await requestTransfer({...customer,sub:staffId},license.id,'replacement'),false);
    assert.equal(await request(),true);
    assert.equal(await request(),false);
    const first = (await history())[0].id;
    assert.equal(await cancelTransfer(customer,license.id,first),true);
    assert.equal(await reviewTransfer(staff,license.id,first,'approve'),false);
    assert.equal(await request(),true);
    assert.equal(await reviewTransfer(staff,license.id,(await history())[0].id,'decline'),true);
    assert.ok(await readSession(originalToken));
    assert.equal(await request(),true);
    const requestId = (await history())[0].id;
    assert.equal(await reviewTransfer(customer,license.id,requestId,'approve'),false);
    const queue = await listLicenses(parseSearch({ filter:'pending' },'licenses'));
    assert.equal(queue[0].id,license.id);
    const approve = () => reviewTransfer(staff,license.id,requestId,'approve');
    assert.deepEqual((await Promise.all([approve(),approve()])).sort(),[false,true]);
    assert.equal((await history())[0].reviewer,staff.email);
    assert.equal(await readSession(originalToken),null);
    assert.equal((await readSession(session.token))?.sub,userId);
    assert.equal((await activate({ key,deviceFingerprint:'previous' },'move')).ok,false);
    const replacement = await getDesktopLicense(userId,email);
    assert.equal(replacement.last?.status,'approved');
    assert.equal((await getDesktopLicense(staffId,staff.email,license.id)).licenseKey,null);
    assert.equal(replacement.license?.status,'unused');
    assert.equal(replacement.license?.creditsUsed,7);
    assert.notEqual(replacement.licenseKey,key);
    assert.equal((await activate({ key:replacement.licenseKey,deviceFingerprint:'new' },'move')).ok,true);
    assert.equal((await getDesktopLicense(userId,email)).license?.deviceFingerprint,'new');
    global.fetch = async (_,opts) => {
      assert.ok(JSON.parse(String(opts?.body)).text.includes(replacement.licenseKey));
      return Response.json({ ok:true });
    };
    assert.equal((await provisionPaidOrder(order)).status,'already_processed');
    assert.equal(await request(),true);
    assert.equal(await cancelTransfer(customer,license.id,(await history())[0].id),true);
    assert.equal((await getDesktopLicense(userId,email)).licenseKey,replacement.licenseKey);
    assert.equal(await request(),true);
    assert.equal(await reviewTransfer(staff,license.id,(await history())[0].id,'approve'),true);
    const next = await getDesktopLicense(userId,email);
    assert.notEqual(next.licenseKey,replacement.licenseKey);
    assert.equal((await activate({ key:replacement.licenseKey,deviceFingerprint:'new' },'move')).ok,false);
    assert.equal((await activate({ key:next.licenseKey,deviceFingerprint:'latest' },'move')).ok,true);
    await sql`DELETE FROM kdeck.accounts WHERE id=${userId}`;
    assert.equal((await history()).length,0);
  });
});
