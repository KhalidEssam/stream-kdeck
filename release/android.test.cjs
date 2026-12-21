const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { AndroidConfig } = require('expo/config-plugins');
const { hardenManifest, installLan, writeFiles } = require('../apps/mobile/plugins/with-android-cleartext');
const { android } = require('../apps/mobile/app.json').expo;

const native = join(__dirname, '../apps/mobile/android/app/src');
const read = async path => (await readFile(path, 'utf8')).replaceAll('\r\n', '\n');

test('checked-in manifest matches the permission and backup policy after repeated prebuilds', async () => {
  const { manifest } = await AndroidConfig.Manifest.readAndroidManifestAsync(join(native, 'main/AndroidManifest.xml'));
  const baseline = structuredClone(manifest);
  for (let pass = 0; pass < 2; pass++) {
    hardenManifest(manifest, android.blockedPermissions);
    assert.deepEqual(manifest, baseline);
  }
  const permissions = manifest['uses-permission'].map(item => item.$);
  assert.deepEqual(permissions.filter(p => !p['tools:node']).map(p => p['android:name']).sort(),
    [...android.permissions].sort());
  assert.deepEqual(permissions.filter(p => p['tools:node'] === 'remove').map(p => p['android:name']).sort(),
    [...android.blockedPermissions].sort());
  assert.equal(manifest.application[0].$['android:allowBackup'], 'false');
  assert.equal(manifest.application[0].$['android:usesCleartextTraffic'], 'false');
  assert.ok(manifest['uses-feature'].every(item => item.$['android:required'] === 'false'));
  assert.doesNotMatch(JSON.stringify(manifest), /exp\+kdeck/);
});

test('Play internal generates its LAN helper in the Play package', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'kdeck-play-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await writeFiles(temp, 'com.kdeck.app');
  assert.match(await read(join(temp, 'app/src/main/java/com/kdeck/app/KDeckLan.kt')), /^package com\.kdeck\.app\n/);
});

test('generated Android network and backup files match the native project', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'kdeck-android-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await writeFiles(temp);
  for (const path of ['main/java/com/khalid/kdeck/KDeckLan.kt', 'main/res/xml/network_security_config.xml',
    'main/res/xml/kdeck_backup.xml', 'main/res/xml/kdeck_extraction.xml',
    'debug/res/xml/network_security_config.xml', 'debugOptimized/res/xml/network_security_config.xml']) {
    assert.equal(await read(join(native, path)), await read(join(temp, 'app/src', path)), path);
  }
  const app = await read(join(native, 'main/java/com/khalid/kdeck/MainApplication.kt'));
  assert.equal(installLan(app), app);
  assert.match(app, /if \(!BuildConfig\.DEBUG\) KDeckLan\.install\(\)/);
  assert.throws(() => installLan(''), /startup/);
});
