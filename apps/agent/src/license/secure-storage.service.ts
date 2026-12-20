import { Injectable } from '@nestjs/common';
import { safeStorage, app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class SecureStorageService {
  private readonly filePath: string;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'agent-secrets.bin');
  }

  isProtected(): boolean {
    return safeStorage.isEncryptionAvailable() &&
      (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
  }

  set(key: string, value: string): void {
    const all = this.readAll();
    all[key] = safeStorage.encryptString(value).toString('base64');
    fs.writeFileSync(this.filePath, JSON.stringify(all), { mode: 0o600 });
  }

  get(key: string): string | null {
    const all = this.readAll();
    if (!all[key]) return null;
    try {
      return safeStorage.decryptString(Buffer.from(all[key], 'base64'));
    } catch {
      return null;
    }
  }

  deleteObsForAccount(account: string | null): void {
    if (!account) return;
    const prefix = JSON.stringify(['obs',account]).slice(0,-1) + ',';
    for (const key of Object.keys(this.readAll())) {
      if (key.startsWith(prefix)) this.delete(key);
    }
  }

  delete(key: string): void {
    const all = this.readAll();
    delete all[key];
    fs.writeFileSync(this.filePath, JSON.stringify(all), { mode: 0o600 });
  }

  private readAll(): Record<string, string> {
    try {
      return JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
    } catch {
      return {};
    }
  }
}
