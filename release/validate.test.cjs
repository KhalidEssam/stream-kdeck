const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { checkAgent, checkMobile } = require('./validate.cjs');
const release = require('./kdeck.json');
const config = require('../apps/mobile/app.json').expo;
const eas = require('../apps/mobile/eas.json');

const mobile = {
  EXPO_PUBLIC_KDECK_WEB_URL: release.origin,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: eas.build.development.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};
const agent = { KDECK_API_URL: release.origin, KDECK_AGENT_UPDATE_CHANNEL: 'preview' };

test('the candidate matches the web deployment, EAS identity and native Android package', () => {
  const worker = JSON.parse(readFileSync(join(__dirname, '../apps/web/wrangler.jsonc'), 'utf8'));
  assert.equal(worker.vars.NEXT_PUBLIC_SITE_URL, release.origin);
  assert.deepEqual(worker.routes, [{ pattern: new URL(release.origin).hostname, custom_domain: true }]);
  const gradle = readFileSync(join(__dirname, '../apps/mobile/android/app/build.gradle'), 'utf8');
  assert.ok(gradle.includes("applicationId '" + release.androidPackage + "'"));
  assert.match(gradle, new RegExp('\\bversionCode\\s+' + release.androidVersionCode + '\\b'));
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
    { android: { ...config.android, versionCode: release.androidVersionCode - 1 } },
    { android: { ...config.android, versionCode: release.androidVersionCode + 1 } },
    { updates: { url: 'https://example.org' } }, { extra: { eas: { projectId: 'wrong' } } },
  ]) assert.throws(() => checkMobile(mobile, 'preview', { ...config, ...change }), /Unexpected/);
  const copy = structuredClone(eas);
  copy.build.preview.channel = 'production';
  assert.throws(() => checkMobile(mobile, 'preview', config, copy), /configuration/);
  assert.throws(() => checkMobile(mobile, 'unknown'), /profile/);
});

test('the installable preview and Android OTA require the same Google client and preview channel', () => {
  const env = { ...mobile, ...eas.build.preview.env };
  checkMobile(env, 'preview');
  assert.throws(() => checkMobile({ ...env, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'wrong' }, 'preview'), /Google/);
  for (const change of [{ distribution: 'store' }, { developmentClient: true },
    { android: { buildType: 'app-bundle' } }, { environment: 'production' }]) {
    const copy = structuredClone(eas);
    Object.assign(copy.build.preview, change);
    assert.throws(() => checkMobile(env, 'preview', config, copy), /configuration/);
  }
});

test('the Android preview bundle stays on preview with Google enabled and no checkout URLs', () => {
  const profile = 'preview-aab';
  const env = eas.build[profile].env;
  checkMobile(env, profile);
  for (const change of [{ channel: 'production' }, { environment: 'production' },
    { android: { buildType: 'apk' } }, { distribution: 'internal' }, { developmentClient: true }]) {
    const copy = structuredClone(eas);
    Object.assign(copy.build[profile], change);
    assert.throws(() => checkMobile(env, profile, config, copy), /configuration/);
  }
  for (const key of ['EXPO_PUBLIC_PURCHASE_URL', 'EXPO_PUBLIC_UPGRADE_URL', 'EXPO_PUBLIC_AGENT_WS_URL']) {
    assert.throws(() => checkMobile({ ...env, [key]: 'https://example.org' }, profile), /overrides/);
  }
  assert.throws(() => checkMobile({ ...env, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '' }, profile), /Google/);
});

test('Play builds and updates use only the Play identity on the preview channel', () => {
  const profile = 'play-internal';
  const buildEnv = { ...eas.build['preview-aab'].env, ...eas.build[profile].env };
  const otaEnv = { ...mobile, npm_lifecycle_event: 'update:play-internal' };
  for (const env of [buildEnv, otaEnv]) {
    const resolved = require('../apps/mobile/app.config.js')({ config }, env);
    assert.equal(resolved.android.package, 'com.kdeck.app');
    assert.equal(resolved.runtimeVersion, release.runtimeVersion + '-play');
    assert.equal(resolved.ios.bundleIdentifier, config.ios.bundleIdentifier);
    checkMobile(env, profile);
    assert.throws(() => checkMobile(env, 'preview'), /Unexpected/);
  }
  assert.throws(() => checkMobile(mobile, profile), /Unexpected/);
  const copy = structuredClone(eas);
  copy.build[profile].channel = 'production';
  assert.throws(() => checkMobile(buildEnv, profile, undefined, copy), /configuration/);
});

test('production remains held even with the correct candidate', () => {
  assert.throws(() => checkMobile(mobile, 'production'), /on hold/);
  assert.throws(() => checkAgent({ ...agent, KDECK_AGENT_UPDATE_CHANNEL: 'latest' }), /on hold/);
});
