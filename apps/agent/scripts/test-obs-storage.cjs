// Run with Node after building the desktop agent. No real account, OBS server or user profile.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');

if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kdeck-storage-test-'));
  const password = randomUUID();
  try {
    const child = spawnSync(require('electron'), ['--user-data-dir=' + root, __filename], {
      env: { ...process.env, KDECK_TEST_PROFILE: root, KDECK_TEST_VALUE: password },
      timeout: 30000, windowsHide: true, encoding: 'utf8',
    });
    if ((child.stdout + child.stderr).includes(password)) throw new Error('Synthetic secret found in logs');
    if (child.status !== 0 || !child.stdout.includes('STORAGE_OK')) throw new Error('Electron storage check failed');
    console.log('PASS: isolated OS storage, credential round trip, account separation, removal and log check');
  } finally {
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('kdeck-storage-test-')) {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    }
  }
} else {
  const { app } = require('electron');
  const root = process.env.KDECK_TEST_PROFILE;
  if (!root || path.resolve(app.getPath('userData')) !== root || !process.env.KDECK_TEST_VALUE) {
    throw new Error('Run with Node in an isolated profile');
  }
  app.whenReady().then(async () => {
    const { SecureStorageService } = require('../dist/license/secure-storage.service');
    const { ConnectorService } = require('../dist/integrations/connector.service');
    let account = 'test';
    let requests = 0;
    global.fetch = async () => { requests++; throw new Error('Network disabled'); };
    const connector = () => new ConnectorService({ getUserId: () => account }, new SecureStorageService());
    const password = process.env.KDECK_TEST_VALUE;
    await connector().setDeviceConnection('obs', { host: 'localhost', port: 4455, password });
    const data = fs.readFileSync(path.join(root, 'agent-secrets.bin'), 'utf8');
    const encrypted = Object.values(JSON.parse(data));
    if (data.includes(password) || encrypted.length !== 1 || Buffer.from(encrypted[0], 'base64').includes(password)) {
      throw new Error('Unexpected storage content');
    }
    if ((await connector().getDeviceConnection('obs'))?.password !== password) throw new Error('Read failed');
    account = 'other';
    if (await connector().getDeviceConnection('obs')) throw new Error('Account isolation failed');
    account = 'test';
    await connector().clearDeviceConnection('obs');
    if (await connector().getDeviceConnection('obs') || requests) throw new Error('Cleanup or network check failed');
    console.log('STORAGE_OK');
    app.exit(0);
  }).catch(() => app.exit(1));
}
