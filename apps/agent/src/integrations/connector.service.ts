import { Injectable } from '@nestjs/common';
import { LicenseService } from '../license/license.service';
import { SecureStorageService } from '../license/secure-storage.service';

type ObsSettings = { host: string; port: number; password: string };

export function obsSettings(value: unknown): ObsSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { host, port, password } = value as Record<string, unknown>;
  if (typeof host !== 'string' || !/^[a-z0-9.-]{1,253}$/i.test(host) ||
      typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535 ||
      typeof password !== 'string' || password.length > 4096) return null;
  return { host, port, password };
}

@Injectable()
export class ConnectorService {
  constructor(
    private readonly license: LicenseService,
    private readonly storage: SecureStorageService,
  ) {}

  private key(pluginId: string): string | null {
    const account = this.license.getUserId();
    return account && pluginId ? JSON.stringify(['obs', account, pluginId]) : null;
  }

  async getDeviceConnection(pluginId: string): Promise<ObsSettings | null> {
    const key = this.key(pluginId);
    if (!key || !this.storage.isProtected()) return null;
    try {
      const value = this.storage.get(key);
      return value ? obsSettings(JSON.parse(value)) : null;
    } catch { return null; }
  }

  async setDeviceConnection(pluginId: string, metadata: unknown): Promise<void> {
    const key = this.key(pluginId);
    const settings = obsSettings(metadata);
    if (!key || !settings || !this.storage.isProtected()) throw new Error('Protected OBS storage unavailable');
    this.storage.set(key, JSON.stringify(settings));
  }

  async clearDeviceConnection(pluginId: string): Promise<void> {
    const key = this.key(pluginId);
    if (key) this.storage.delete(key);
  }
}
