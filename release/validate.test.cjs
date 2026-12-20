const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { checkAgent, checkMobile } = require('./validate.cjs');
const release = require('./kdeck.json');
const config = require('../apps/mobile/app.json').expo;
const eas = require('../apps/mobile/eas.json');

const mobile = { EXPO_PUBLIC_KDECK_WEB_URL: release.origin };
const agent = { KDECK_API_URL: release.origin, KDECK_AGENT_UPDATE_CHANNEL: 'preview' };

test('the candidate matches the web deployment, EAS identity and native Android package', () => {
  const worker = JSON.parse(readFileSync(join(__dirname, '../apps/web/wrangler.jsonc'), 'utf8'));
  assert.equal(worker.vars.NEXT_PUBLIC_SITE_URL, release.origin);
  assert.deepEqual(worker.routes, [{ pattern: new URL(release.origin).hostname, custom_domain: true }]);
  const gradle = readFileSync(join(__dirname, '../apps/mobile/android/app/build.gradle'), 'utf8');
  assert.ok(gradle.includes("applicationId '" + release.androidPackage + "'"));
  assert.ok(gradle.includes('versionCode ' + config.android.versionCode));
  assert.doesNotMatch(gradle, /release\s*\{[^}]*signingConfigs\.debug/);
  checkMobile(mobile, 'preview');
  checkAgent(agent);
});

test('no local or unapproved endpoints in preview or production', () => {
  for (const origin of [undefined, '', 'http://kdeck.rwaq.app', 'https://kdeck-stream.vercel.app',
    'https://kdeck.rwaq.app.invalid', 'https://kdeck.rwaq.app/path', 'https://127.0.0.1']) {
    assert.throws(() => checkMobile({ EXPO_PUBLIC_KDECK_WEB_URL: origin }, 'preview'), /HTTPS origin/);
    assert.throws(() => checkAgent({ ...agent, KDECK_API_URL: origin }), /HTTPS origin/);
  }
  for (const key of ['EXPO_PUBLIC_AGENT_WS_URL', 'EXPO_PUBLIC_UPGRADE_URL', 'EXPO_PUBLIC_PURCHASE_URL']) {
    assert.throws(() => checkMobile({ ...mobile, [key]: 'override' }, 'preview'), /overrides/);
  }
  assert.throws(() => checkAgent({ ...agent, KDECK_DEV_API_URL: 'local' }), /development/);
  assert.throws(() => checkAgent({ ...agent, KDECK_WEB_URL: 'https://example.org' }), /HTTPS origin/);
});

test('the wrong Expo project, version, update destination or channel fails closed', () => {
  for (const change of [
    { android: { ...config.android, package: 'wrong' } }, { runtimeVersion: '0' },
    { updates: { url: 'https://example.org' } }, { extra: { eas: { projectId: 'wrong' } } },
  ]) assert.throws(() => checkMobile(mobile, 'preview', { ...config, ...change }), /Unexpected/);
  const copy = structuredClone(eas);
  copy.build.preview.channel = 'production';
  assert.throws(() => checkMobile(mobile, 'preview', config, copy), /configuration/);
  assert.throws(() => checkMobile(mobile, 'unknown'), /profile/);
});

test('production remains held even with the correct candidate', () => {
  assert.throws(() => checkMobile(mobile, 'production'), /on hold/);
  assert.throws(() => checkAgent({ ...agent, KDECK_AGENT_UPDATE_CHANNEL: 'latest' }), /on hold/);
});
