import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { ConsentStoreService } from './consent-store.service';

function makeTempDir(): string {
  const dir = path.join(os.tmpdir(), `kdeck-consent-test-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

describe('ConsentStoreService', () => {
  let dir: string;
  let service: ConsentStoreService;

  beforeEach(() => {
    dir = makeTempDir();
    service = new ConsentStoreService(dir);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const permission = {
    accountId: 'one', phoneId: 'phone', sessionId: 'socket', packId: 'pack',
    toolId: 'summarize', providerId: 'clipboard', purposeHash: 'purpose',
  };

  it('does not cache a one-time decision', () => {
    service.grant(permission, 'once');
    expect(service.isGranted(permission)).toBe(false);
    expect(service.getAll()).toHaveLength(0);
  });

  it('ends a session on disconnect without affecting another connection', () => {
    const second = { ...permission, sessionId: 'other' };
    service.grant(permission, 'session');
    service.grant(second, 'session');
    service.clearSession(permission.sessionId);
    expect(service.isGranted(permission)).toBe(false);
    expect(service.isGranted(second)).toBe(true);
    expect(new ConsentStoreService(dir).isGranted(second)).toBe(false);
  });

  it.each(['accountId', 'phoneId', 'packId', 'toolId', 'providerId', 'purposeHash'])(
    'does not share grants across a changed %s', field => {
      service.grant(permission, 'permanent');
      expect(service.isGranted({ ...permission, [field]: 'different' })).toBe(false);
    },
  );

  it('reuses permanent grants after reconnect until revoked', () => {
    service.grant(permission, 'permanent');
    const reloaded = new ConsentStoreService(dir);
    expect(reloaded.isGranted({ ...permission, sessionId: 'other' })).toBe(true);
    reloaded.revokeAll();
    expect(new ConsentStoreService(dir).isGranted(permission)).toBe(false);
  });

  it('ignores legacy grants missing identity and purpose', () => {
    fs.writeFileSync(path.join(dir, 'context-consent.json'), JSON.stringify([{ ...permission, scope: 'permanent' }]));
    expect(new ConsentStoreService(dir).getAll()).toEqual([]);
  });
});
