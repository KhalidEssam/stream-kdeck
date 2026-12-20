import { Injectable, Inject, Optional } from '@nestjs/common';
import type { ConsentScope } from '@control-surface/shared';
import * as fs from 'fs';
import * as path from 'path';

export interface Permission {
  accountId: string;
  phoneId: string;
  sessionId: string;
  packId: string;
  toolId: string;
  providerId: string;
  purposeHash: string;
}

interface Grant extends Permission {
  scope: 'session' | 'permanent';
}

export const USER_DATA_DIR_TOKEN = 'USER_DATA_DIR';

function key(p: Permission, session: string) {
  return JSON.stringify([p.accountId, p.phoneId, session, p.packId, p.toolId, p.providerId, p.purposeHash]);
}

@Injectable()
export class ConsentStoreService {
  private grants = new Map<string, Grant>();
  private readonly storePath: string;
  private revision = 0;

  constructor(@Optional() @Inject(USER_DATA_DIR_TOKEN) userDataDir?: string) {
    this.storePath = path.join(userDataDir ?? require('electron').app.getPath('userData'), 'context-consent.json');
    if (!fs.existsSync(this.storePath)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
      // The old array format has no account, phone or purpose. Never import it.
      if (saved?.version !== 2 || !Array.isArray(saved.grants)) return;
      for (const grant of saved.grants) {
        if (grant?.scope !== 'permanent' || grant.sessionId !== '') continue;
        if (![grant.accountId, grant.phoneId, grant.packId, grant.toolId, grant.providerId, grant.purposeHash]
          .every(value => typeof value === 'string' && value.length)) continue;
        this.grants.set(key(grant, ''), grant);
      }
    } catch { this.grants.clear(); }
  }

  get generation() { return this.revision; }

  grant(p: Permission, scope: ConsentScope): void {
    if (scope !== 'session' && scope !== 'permanent') return;
    const sessionId = scope === 'session' ? p.sessionId : '';
    const id = key(p, sessionId);
    this.grants.set(id, { ...p, sessionId, scope });
    if (scope === 'permanent') {
      try { this.persist(); }
      catch (error) {
        this.grants.delete(id);
        throw error;
      }
    }
  }

  isGranted(p: Permission): boolean {
    return this.grants.has(key(p, p.sessionId)) || this.grants.has(key(p, ''));
  }

  clearSession(sessionId: string): void {
    for (const [id, grant] of this.grants) {
      if (grant.scope === 'session' && grant.sessionId === sessionId) this.grants.delete(id);
    }
  }

  revokeAll(): void {
    this.revision++;
    this.grants.clear();
    this.persist();
  }

  getAll(): Grant[] {
    return Array.from(this.grants.values());
  }

  private persist(): void {
    const grants = this.getAll().filter(g => g.scope === 'permanent');
    fs.writeFileSync(this.storePath, JSON.stringify({ version: 2, grants }), { mode: 0o600 });
  }
}
