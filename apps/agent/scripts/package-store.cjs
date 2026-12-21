'use strict';

// Run from an x64 Windows machine with the Windows SDK and workspace dependencies.
// Use an isolated electron-builder --dir build with the standalone updater disabled.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const { extractFile, listPackage } = require('@electron/asar');
const sharp = require('sharp');
const { origin } = require('../../../release/kdeck.json');

const escapeXml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

function manifest(identity, version) {
  const { name, publisher, publisherDisplayName } = identity;
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(name) || !/^CN=.+/i.test(publisher) ||
      ![publisher, publisherDisplayName].every(s => typeof s === 'string' && s.trim() &&
        s === s.trim() && !/[\r\n]/.test(s))) throw Error('Invalid Partner Center product identity');
  return String.raw`<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="${name}" Publisher="${escapeXml(publisher)}" Version="${version}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>KDeck</DisplayName>
    <PublisherDisplayName>${escapeXml(publisherDisplayName)}</PublisherDisplayName>
    <Description>Pair your phone with KDeck Agent to control your Windows desktop.</Description>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Resources><Resource Language="en-us" /></Resources>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.22621.0" />
  </Dependencies>
  <Applications>
    <Application Id="KDeck" Executable="Agent\KDeck Agent.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="KDeck" Description="Control your desktop from your phone"
        Square150x150Logo="Assets\Square150x150Logo.png" Square44x44Logo="Assets\Square44x44Logo.png"
        BackgroundColor="transparent" />
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
`;
}

function sdkTool() {
  const bin = path.join(process.env['ProgramFiles(x86)'], 'Windows Kits', '10', 'bin');
  for (const v of fs.readdirSync(bin).filter(v => /^10\.0\.\d+\.0$/.test(v))
    .sort((a,b) => b.localeCompare(a, 'en', { numeric: true }))) {
    const exe = path.join(bin, v, 'x64', 'makeappx.exe');
    if (fs.existsSync(exe)) return exe;
  }
  throw Error('Install the Windows SDK with MakeAppx');
}

const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
async function main() {
  const { values } = parseArgs({ options: {
    source: { type: 'string' }, identity: { type: 'string' }, preflight: { type: 'boolean' },
  } });
  if (!values.source || Boolean(values.identity) === Boolean(values.preflight)) {
    throw Error('Specify --source <win-unpacked> and either --identity <identity.json> or --preflight');
  }
  const source = fs.realpathSync(values.source);
  const identity = values.preflight ? {
    name: 'KDeck.LocalCheck', publisher: 'CN=LocalCheck', publisherDisplayName: 'LocalCheck',
  } : JSON.parse(fs.readFileSync(values.identity, 'utf8').replace(/^\uFEFF/, ''));
  if (!values.preflight && JSON.stringify(identity).includes('LocalCheck')) throw Error('Test identity');
  const archive = path.join(source, 'resources', 'app.asar');
  const read = file => extractFile(archive, path.normalize(file));
  const info = JSON.parse(read('package.json').toString());
  if (info.name !== '@control-surface/agent' || !/^[1-9]\d*\.\d+\.\d+$/.test(info.version) ||
      info.version.split('.').some(n => Number(n) > 65535)) throw Error('Expected a release version of KDeck Agent');
  const version = info.version + '.0';
  const xml = manifest(identity, version);
  const config = read('dist/packaged.env').toString().split(/\r?\n/).filter(Boolean);
  if (!config.includes('KDECK_API_URL=' + origin) || !config.includes('KDECK_AGENT_UPDATES_DISABLED=1') ||
      !config.every(line => /^(KDECK_API_URL|KDECK_WEB_URL|KDECK_AGENT_UPDATE_BASE_URL|KDECK_AGENT_UPDATE_CHANNEL|KDECK_AGENT_UPDATES_DISABLED)=/.test(line)) ||
      !read('dist/nestjs.js').includes('process.windowsStore') ||
      !read('dist/updater/agent-updater.js').includes('process.windowsStore') ||
      listPackage(archive).some(f => /[\\/]\.env(?:\.|$)|\.(pfx|p12|key)$/i.test(f))) {
    throw Error('Invalid Store payload or unexpected credentials');
  }
  const sdk = sdkTool();
  const output = path.resolve(__dirname, '../release', values.preflight ? 'msix-preflight' : 'store', version);
  const filename = 'KDeck_' + version + '_x64' + (values.preflight ? '_LOCAL_ONLY' : '') + '.msix';
  const target = path.join(output, filename);
  if (fs.existsSync(target)) throw Error('Existing package at ' + target);
  fs.mkdirSync(output, { recursive: true });
  const work = fs.mkdtempSync(path.join(output, 'check-'));
  const layout = path.join(work, 'layout');
  const assets = path.join(layout, 'Assets');
  fs.mkdirSync(assets, { recursive: true });
  fs.cpSync(source, path.join(layout, 'Agent'), { recursive: true, filter(file) {
    if (fs.lstatSync(file).isSymbolicLink()) throw Error('Unexpected symlink in payload');
    if (/\.(pfx|p12|key)$|[\\/]\.env(?:\.|$)/i.test(file)) throw Error('Unexpected private file');
    return !['resources/elevate.exe','resources/app-update.yml'].includes(path.relative(source,file).replaceAll('\\','/'));
  } });
  fs.writeFileSync(path.join(layout, 'AppxManifest.xml'), xml);
  for (const [base, size] of [['StoreLogo',50],['Square44x44Logo',44],['Square150x150Logo',150]]) {
    await sharp(read('assets/icon-256.png')).resize(size, size).png().toFile(path.join(assets, base+'.png'));
  }
  const packed = path.join(work, filename);
  const unpacked = path.join(work, 'unpacked');
  execFileSync(sdk, ['pack','/d',layout,'/p',packed,'/h','SHA256','/no'], { stdio: 'inherit' });
  execFileSync(sdk, ['unpack','/p',packed,'/d',unpacked,'/no'], { stdio: 'inherit' });
  const files = fs.readdirSync(layout, { recursive:true, withFileTypes:true }).filter(f=>f.isFile());
  for (const entry of files) {
    const file = path.join(entry.parentPath, entry.name);
    if (hash(file) !== hash(path.join(unpacked,path.relative(layout,file)))) throw Error('Payload mismatch at '+file);
  }
  fs.copyFileSync(packed, target, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(target + '.sha256', hash(target) + '  ' + filename + '\n');
  console.log('Verified',files.length,'files in',target);
}

main().catch(err => { console.error(err.message); process.exitCode = 1; });
