"""Inspect a merged manifest or a signed preview bundle and its local bundletool splits."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RELEASE = json.loads((ROOT / 'release/kdeck.json').read_text())
APP = json.loads((ROOT / 'apps/mobile/app.json').read_text())['expo']
A = '{http://schemas.android.com/apk/res/android}'
ABIS = {'arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def run(*args):
    result = subprocess.run(args, capture_output=True, text=True, errors='replace')
    require(result.returncode == 0, f'{args[0]} failed: {result.stderr[-500:]}')
    return result.stdout


def check_manifest(xml, signed):
    root = ET.fromstring(xml)
    pkg = RELEASE['androidPackage']
    require(root.get('package') == pkg, 'Unexpected package')
    code = int(root.get(A+'versionCode'))
    require(code == RELEASE['androidVersionCode'], 'Unexpected version code')
    require(root.get(A+'versionName') == APP['version'], 'Unexpected version name')
    sdk = root.find('uses-sdk')
    versions = [int(sdk.get(A+name+'SdkVersion')) for name in ('min', 'target')]
    require(versions == [24, 36], f'Review SDK changes: {versions}')
    internal = pkg + '.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
    permissions = {e.get(A+'name') for e in root if e.tag.startswith('uses-permission')}
    expected = {'android.permission.' + name for name in (
        'INTERNET', 'CAMERA', 'ACCESS_NETWORK_STATE', 'ACCESS_WIFI_STATE', 'CHANGE_WIFI_MULTICAST_STATE')}
    require(permissions == expected | {internal}, f'Review permissions: {permissions}')
    guards = {e.get(A+'name'): e.get(A+'protectionLevel') for e in root.findall('permission')}
    require(guards.get(internal) in ('signature', '2', '0x2', '0x00000002'), 'Receiver permission must be signature-only')
    optional = {e.get(A+'name') for e in root.findall('uses-feature') if e.get(A+'required') == 'false'}
    for name in ('wifi', 'camera', 'camera.any', 'camera.autofocus', 'screen.portrait'):
        require('android.hardware.' + name in optional, f'{name} must be optional')
    app = root.find('application')
    require(app.get(A+'debuggable', 'false') == 'false', 'Debuggable release')
    for key, value in dict(allowBackup='false', usesCleartextTraffic='false',
                           networkSecurityConfig='@xml/network_security_config',
                           fullBackupContent='@xml/kdeck_backup',
                           dataExtractionRules='@xml/kdeck_extraction').items():
        require(app.get(A+key) == value, f'Review {key}: {app.get(A+key)}')
    exports = {e.get(A+'name'): e.get(A+'permission') for e in app if e.get(A+'exported') == 'true'}
    require(exports == {pkg+'.MainActivity': None,
                        'com.google.android.gms.auth.api.signin.RevocationBoundService':
                        'com.google.android.gms.auth.api.signin.permission.REVOCATION_NOTIFICATION',
                        'androidx.profileinstaller.ProfileInstallReceiver': 'android.permission.DUMP'},
            f'Review exported components: {exports}')
    require(not app.findall('.//intent-filter/data'), 'Review new intent routes')
    meta = {e.get(A+'name'): e.get(A+'value') for e in app.findall('meta-data')}
    prefix = 'expo.modules.updates.'
    require(meta.get(prefix+'EXPO_UPDATE_URL') == 'https://u.expo.dev/'+RELEASE['projectId'], 'Wrong EAS project')
    require(meta.get(prefix+'ENABLED') == 'true', 'Review Expo updates')
    require(meta.get(prefix+'EXPO_RUNTIME_VERSION') == '@string/expo_runtime_version', 'Review runtime')
    if signed:
        headers = json.loads(meta.get(prefix+'UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY', '{}'))
        require(headers.get('expo-channel-name') == 'preview', 'Expected preview update channel')
    return dict(package=pkg, code=code, version=APP['version'], minSdk=versions[0], targetSdk=versions[1],
                permissions=sorted(permissions), optional=sorted(optional), exports=exports)


def elf_alignment(data):
    require(data[:4] == b'\x7fELF' and data[4] in (1, 2) and data[5] == 1, 'Unknown ELF format')
    wide = data[4] == 2
    word = '<Q' if wide else '<I'
    start = struct.unpack_from(word, data, 32 if wide else 28)[0]
    size, count = struct.unpack_from('<HH', data, 54 if wide else 42)
    loads = []
    for i in range(count):
        pos = start + size*i
        if struct.unpack_from('<I', data, pos)[0] == 1:
            offset, address = struct.unpack_from('<QQ' if wide else '<II', data, pos+(8 if wide else 4))
            align = struct.unpack_from(word, data, pos+(48 if wide else 28))[0]
            require(align and (address-offset) % align == 0, 'Invalid segment alignment')
            loads.append(align)
    require(loads, 'No loadable segments')
    return min(loads)


def inspect_bundle(bundle, tool, out):
    def bundletool(*cmd):
        return run('java', '-jar', tool, *cmd, '--bundle='+str(bundle))

    bundletool('validate')
    verified = run('jarsigner', '-J-Duser.language=en', '-verify', bundle).lower()
    require('jar verified.' in verified and 'unsigned entries' not in verified, 'Incomplete JAR signature')
    cert = run('keytool', '-J-Duser.language=en', '-printcert', '-jarfile', bundle)
    fingerprint = re.search(r'SHA256:\s*([0-9A-F:]{95})', cert)
    require(fingerprint and 'android debug' not in cert.lower(), 'Check upload certificate')
    xml = bundletool('dump', 'manifest')
    (out / 'manifest.xml').write_text(xml, encoding='utf-8')
    report = check_manifest(xml, True)
    config = bundletool('dump', 'config')
    require('PAGE_ALIGNMENT_16K' in config, 'Missing 16 KB bundle alignment request')
    runtime = bundletool('dump', 'resources', '--resource=string/expo_runtime_version', '--values')
    require('"'+RELEASE['runtimeVersion']+'"' in runtime, f'Review runtime: {runtime}')
    report.update(runtime=RELEASE['runtimeVersion'], channel='preview',
                  sha256=hashlib.sha256(bundle.read_bytes()).hexdigest(), certificate=fingerprint[1])
    with ZipFile(bundle) as archive:
        names = archive.namelist()
        js = archive.read('base/assets/index.android.bundle')
        require(RELEASE['origin'].encode() in js, 'Missing candidate origin')
        for marker in (b'kdeck-stream.vercel.app', b'/pricing', b'/dashboard/upgrade', b'/api/paymob/'):
            require(marker not in js, f'Review embedded route {marker!r}')
        report['symbols'] = sum('/com.android.tools.build.debugsymbols/' in name for name in names)
        report['mapping'] = [name for name in names if name.endswith('/proguard.map')]
        libs = {name: elf_alignment(archive.read(name)) for name in names if name.endswith('.so') and '/lib/' in name}
        counts = {}
        for name in libs:
            abi = name.split('/')[-2]
            counts[abi] = counts.get(abi, 0) + 1
        require(set(counts) == ABIS, f'Review ABI coverage: {counts}')
        report['libraries'] = counts
        # Android's 16 KB guidance calls out arm64-v8a and x86_64. Preserve
        # 32-bit findings separately for the project's wider ABI review.
        report['below16KB'] = {name: align for name, align in libs.items() if align < 16384
                               and name.split('/')[-2] in ('arm64-v8a', 'x86_64')}
        report['below16KB32bit'] = {name: align for name, align in libs.items() if align < 16384
                                    and name.split('/')[-2] in ('armeabi-v7a', 'x86')}
    return report


def inspect_splits(apks):
    checks = []
    with ZipFile(apks) as archive, tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / 'test.apk'
        for name in archive.namelist():
            if not name.endswith('.apk'):
                continue
            file.write_bytes(archive.read(name))
            with ZipFile(file) as apk:
                if not any(entry.endswith('.so') for entry in apk.namelist()):
                    continue
            run('zipalign', '-c', '-P', '16', '4', file)
            checks.append(name)
    for abi in ABIS:
        require(any(name == 'splits/base-'+abi.replace('-', '_')+'.apk' for name in checks), f'Missing split for {abi}')
    return checks


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--manifest', type=Path)
    source.add_argument('--bundle', type=Path)
    parser.add_argument('--bundletool', type=Path)
    parser.add_argument('--apks', type=Path)
    parser.add_argument('--all-abis', action='store_true', help='Also require 16 KB ELF alignment on 32-bit ABIs')
    parser.add_argument('--play-internal', action='store_true')
    args = parser.parse_args()
    if args.play_internal:
        RELEASE['androidPackage'] = RELEASE['playInternalPackage']
        RELEASE['runtimeVersion'] += '-play'
    if args.manifest:
        print(json.dumps(check_manifest(args.manifest.read_text(encoding='utf-8'), False), indent=2))
    else:
        if not args.bundletool:
            parser.error('--bundletool JAR required for AAB verification')
        folder = args.bundle.parent
        results = inspect_bundle(args.bundle, args.bundletool, folder)
        if args.apks:
            results['alignedLocalSplits'] = inspect_splits(args.apks)
        (folder / 'signed-report.json').write_text(json.dumps(results, indent=2)+'\n')
        print(json.dumps(results, indent=2))
        require(not results['below16KB'], 'Review 64-bit ELF segments below 16 KB')
        if args.all_abis:
            require(not results['below16KB32bit'], 'Review 32-bit ELF segments below 16 KB')
