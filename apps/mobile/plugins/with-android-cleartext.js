const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withAndroidStyles, withDangerousMod, withMainApplication } = require('expo/config-plugins');

const features = ['camera', 'camera.autofocus', 'camera.any', 'wifi', 'screen.portrait'];
const domains = ['root', 'file', 'database', 'sharedpref', 'external',
  'device_root', 'device_file', 'device_database', 'device_sharedpref'];
const exclusions = domains.map(domain => `<exclude domain="${domain}" path="." />`).join('\n    ');
const resources = {
  'network_security_config.xml': `<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="true">lan.kdeck.invalid</domain>
  </domain-config>
</network-security-config>`,
  'kdeck_backup.xml': `<full-backup-content>
    ${exclusions}
</full-backup-content>`,
  'kdeck_extraction.xml': `<data-extraction-rules>
  <cloud-backup>
    ${exclusions}
  </cloud-backup>
  <device-transfer>
    ${exclusions}
  </device-transfer>
</data-extraction-rules>`,
};

function hardenManifest(manifest, blocked) {
  const app = manifest.application[0];
  Object.assign(app.$, {
    'android:allowBackup': 'false',
    'android:fullBackupContent': '@xml/kdeck_backup',
    'android:dataExtractionRules': '@xml/kdeck_extraction',
    'android:usesCleartextTraffic': 'false',
    'android:networkSecurityConfig': '@xml/network_security_config',
  });
  const uses = manifest['uses-feature'] ??= [];
  for (const feature of features) {
    const name = 'android.hardware.' + feature;
    const existing = uses.find(item => item.$['android:name'] === name);
    if (existing) existing.$['android:required'] = 'false';
    else uses.push({ $: { 'android:name': name, 'android:required': 'false' } });
  }
  manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  manifest['uses-permission'] = (manifest['uses-permission'] || [])
    .filter(item => !blocked.includes(item.$['android:name']))
    .concat(blocked.map(name => ({ $: { 'android:name': name, 'tools:node': 'remove' } })));
  for (const activity of app.activity ?? []) {
    if (activity['intent-filter']) activity['intent-filter'] = activity['intent-filter'].filter(filter =>
      !filter.data?.some(tag => tag.$['android:scheme'] === 'exp+kdeck'));
  }
}

function installLan(source) {
  if (source.includes('KDeckLan.install()')) return source;
  if (!source.includes('super.onCreate()')) throw new Error('Review Android application startup');
  return source.replace('super.onCreate()', 'super.onCreate()\n    if (!BuildConfig.DEBUG) KDeckLan.install()');
}

async function writeFiles(root, packageName = require('../app.json').expo.android.package) {
  if (!/^[a-z]\w*(?:\.[a-z]\w*)+$/.test(packageName)) throw new Error('Invalid Android package name');
  const src = path.join(root, 'app', 'src');
  const write = async (file, value) => {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, value + '\n');
  };
  for (const [file, data] of Object.entries(resources)) {
    await write(path.join(src, 'main/res/xml', file), data);
  }
  const kotlin = path.join(src, 'main/java', ...packageName.split('.'), 'KDeckLan.kt');
  const source = await fs.promises.readFile(path.join(__dirname, 'KDeckLan.kt'), 'utf8');
  await write(kotlin, source.replace(/^package [\w.]+/, 'package ' + packageName).trimEnd());
  for (const variant of ['debug', 'debugOptimized']) {
    const folder = path.join(src, variant);
    await write(path.join(folder, 'res/xml/network_security_config.xml'),
      '<network-security-config><base-config cleartextTrafficPermitted="true" /></network-security-config>');
    const file = path.join(folder, 'AndroidManifest.xml');
    if (!fs.existsSync(file)) continue;
    const source = await fs.promises.readFile(file, 'utf8');
    if (!source.includes('exp+kdeck')) {
      const patched = source.replace(/(<application\b[^>]*?)\s*\/>/, '$1></application>')
        .replace('</application>', `
      <activity android:name=".MainActivity" android:exported="true">
        <intent-filter>
          <action android:name="android.intent.action.VIEW"/>
          <category android:name="android.intent.category.DEFAULT"/>
          <category android:name="android.intent.category.BROWSABLE"/>
          <data android:scheme="exp+kdeck"/>
        </intent-filter>
      </activity>
    </application>`);
      await fs.promises.writeFile(file, patched);
    }
  }
}

module.exports = function withAndroidCleartext(config) {
  config = withAndroidManifest(config, mod => {
    hardenManifest(mod.modResults.manifest, config.android.blockedPermissions);
    return mod;
  });
  // Expo writes an optional API 33 attribute in unqualified styles, including on API 24.
  config = withAndroidStyles(config, mod => {
    const splash = mod.modResults.resources.style?.find(style => style.$.name === 'Theme.App.SplashScreen');
    if (splash?.item) splash.item = splash.item.filter(item => item.$.name !== 'android:windowSplashScreenBehavior');
    return mod;
  });
  config = withMainApplication(config, mod => {
    mod.modResults.contents = installLan(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    await writeFiles(mod.modRequest.platformProjectRoot, config.android.package);
    return mod;
  }]);
};

module.exports.hardenManifest = hardenManifest;
module.exports.installLan = installLan;
module.exports.writeFiles = writeFiles;
