import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { app, safeStorage } from 'electron';
import { SecureStorageService } from '../license/secure-storage.service';
import { ConnectorService } from './connector.service';

jest.mock('electron', () => ({
  app: { getPath: jest.fn() },
  safeStorage: {
    isEncryptionAvailable: jest.fn(),
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: jest.fn(),
    decryptString: jest.fn(),
  },
}));

describe('desktop-only OBS settings', () => {
  const settings = { host: 'localhost', port: 4455, password: 'synthetic-obs-private' };
  const license = { getUserId: jest.fn() };
  let dir: string;
  let connector: ConnectorService;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kdeck-obs-'));
    (app.getPath as jest.Mock).mockReturnValue(dir);
    (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
    (safeStorage.encryptString as jest.Mock).mockReturnValue(Buffer.from('mock-ciphertext'));
    (safeStorage.decryptString as jest.Mock).mockReturnValue(JSON.stringify(settings));
    license.getUserId.mockReturnValue('a');
    connector = new ConnectorService(license as never, new SecureStorageService());
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('only writes opaque OS output, isolates accounts and plugins, and forgets on disconnect', async () => {
    const network = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('unexpected network'));
    const logs = (['log', 'error', 'warn'] as const).map(level => jest.spyOn(console, level).mockImplementation(() => {}));
    await connector.setDeviceConnection('obs', { ...settings, extra: 'unsupported' });
    expect(safeStorage.encryptString).toHaveBeenCalledWith(JSON.stringify(settings));
    expect(fs.readdirSync(dir)).toEqual(['agent-secrets.bin']);
    const file = path.join(dir, 'agent-secrets.bin');
    expect(Object.values(JSON.parse(fs.readFileSync(file, 'utf8')))).toEqual([Buffer.from('mock-ciphertext').toString('base64')]);
    expect(await connector.getDeviceConnection('obs')).toEqual(settings);
    expect(await connector.getDeviceConnection('other')).toBeNull();
    license.getUserId.mockReturnValue('b');
    expect(await connector.getDeviceConnection('obs')).toBeNull();
    license.getUserId.mockReturnValue('a');
    await connector.clearDeviceConnection('obs');
    expect(await connector.getDeviceConnection('obs')).toBeNull();
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({});
    expect(network).not.toHaveBeenCalled();
    expect(JSON.stringify(logs.map(log => log.mock.calls))).not.toContain(settings.password);
  });

  it('never falls back to plaintext if OS storage or account is unavailable', async () => {
    await expect(connector.setDeviceConnection('obs', { ...settings, host: 'host/path' })).rejects.toThrow();
    license.getUserId.mockReturnValue(null);
    await expect(connector.setDeviceConnection('obs', settings)).rejects.toThrow();
    license.getUserId.mockReturnValue('a');
    (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(false);
    await expect(connector.setDeviceConnection('obs', settings)).rejects.toThrow();
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
