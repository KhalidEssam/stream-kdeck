import { Injectable, OnModuleInit } from '@nestjs/common';
import { Hello, Invite, PairedChannel, isHex, publicKey, localIdentity } from '@control-surface/shared';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { WebSocket } from 'ws';
import { PairedClient } from './paired-client';

const random = (size: number) => randomBytes(size).toString('hex');
export const PAIRING_TIMEOUT_MS = 120_000;

@Injectable()
export class PairingService implements OnModuleInit {
  private secret = '';
  private desktop = '';
  private phones = new Map<string, string>();
  private pending?: { token: string; expires: number; dismiss: (paired: boolean) => void };
  private get directory() { return app.getPath('userData'); }

  async onModuleInit() {
    try {
      if (!await safeStorage.isAsyncEncryptionAvailable() ||
          (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
        throw new Error('Protected storage unavailable');
      }
      const file = path.join(this.directory, 'device-key.bin');
      if (fs.existsSync(file)) {
        this.secret = (await safeStorage.decryptStringAsync(fs.readFileSync(file))).result;
      } else {
        this.secret = random(32);
        fs.writeFileSync(file, await safeStorage.encryptStringAsync(this.secret), { mode: 0o600, flag: 'wx' });
      }
      const devices = path.join(this.directory, 'paired-phones.json');
      if (fs.existsSync(devices)) {
        const keys = JSON.parse(fs.readFileSync(devices, 'utf8'));
        if (!Array.isArray(keys)) throw new Error('Invalid devices');
        // Older records have no owner. Require a new scan before granting access.
        for (const item of keys) {
          if (typeof item === 'string' && isHex(item)) continue;
          if (!Array.isArray(item) || !isHex(item[0]) || typeof item[1] !== 'string') throw new Error('Invalid devices');
          this.phones.set(item[0], item[1]);
        }
      }
      this.desktop = publicKey(this.secret);
    } catch {
      console.error('[Agent] Pairing unavailable. Check OS key storage and KDeck data permissions.');
    }
  }

  get desktopId() { return this.desktop; }
  hasAccountPhone(account: string | null) {
    return !!this.desktop && !!account && [...this.phones.values()].includes(account);
  }

  get localId() { return this.desktop ? localIdentity(this.desktop) : null; }
  get available() { return !!this.desktop; }
  get pairing() { return !!this.pending; }
  get hasPhones() { return this.phones.size > 0; }

  invite(dismiss: (paired: boolean) => void): Invite {
    if (!this.desktop) throw new Error('Device storage unavailable');
    this.cancelInvite();
    const token = random(32);
    this.pending = { token, expires: Date.now() + PAIRING_TIMEOUT_MS, dismiss };
    return { type: 'KDECK_PAIR_V1', desktop: this.desktop, token };
  }

  cancelInvite(token?: string, paired = false) {
    if (token && token !== this.pending?.token) return;
    const pending = this.pending;
    this.pending = undefined;
    pending?.dismiss(paired);
  }

  private save(phones: Map<string, string>) {
    const file = path.join(this.directory, 'paired-phones.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify([...phones]), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    this.phones = phones;
  }

  forgetAll() {
    this.cancelInvite();
    this.save(new Map());
  }

  connect(socket: WebSocket, currentIdentity: () => string | null, ready: (client: PairedClient) => void,
    message: (client: PairedClient, data: string) => Promise<void>, closed: (client: PairedClient) => void,
    remote = false) {
    if (!this.desktop) return socket.close(4010, 'Device storage unavailable');
    const account = currentIdentity();
    if (!account) return socket.close(4002, 'Access unavailable');
    const challenge = random(16);
    const hello: Hello = { type: 'KDECK_HELLO_V1', desktop: this.desktop, challenge };
    let client: PairedClient | undefined;
    let channel: PairedChannel | undefined;
    const timeout = setTimeout(() => socket.close(4001, 'Pairing timed out'), remote ? 12_000 : PAIRING_TIMEOUT_MS);
    socket.once('close', () => {
      clearTimeout(timeout);
      if (client) closed(client);
    });
    socket.on('message', (raw, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      try {
        if (binary) throw new Error();
        const text = raw.toString();
        if (client && channel) {
          void message(client, channel.open(text)).catch(() => socket.close(4003, 'Invalid request'));
          return;
        }
        if (text.length > 2048) throw new Error();
        const { phone, prefix, proof } = JSON.parse(text);
        if (!isHex(phone) || !isHex(prefix, 16) || typeof proof !== 'string') throw new Error();
        if (this.phones.get(phone) !== account && (remote || !this.pending)) return socket.close(4001, 'Pairing required');
        const session = new PairedChannel(true, this.secret, phone, challenge, prefix);
        const auth = JSON.parse(session.open(proof));
        if ((auth.remote === true) !== remote || auth.type !== 'AUTH' || auth.phone !== phone || auth.desktop !== this.desktop) throw new Error();
        if (currentIdentity() !== account || auth.account !== account) return socket.close(4002, 'Account mismatch');
        if (this.phones.get(phone) !== account) {
          if (remote || !this.pending || this.pending.expires <= Date.now() || auth.token !== this.pending.token) {
            return socket.close(4001, 'Pairing required');
          }
          this.save(new Map(this.phones).set(phone, account));
          this.cancelInvite(this.pending.token, true);
        }
        clearTimeout(timeout);
        channel = session;
        client = new PairedClient(socket, session, { accountId: account, phoneId: phone, sessionId: challenge, remote });
        ready(client);
      } catch {
        socket.close(4003, 'Invalid session');
      }
    });
    socket.send(JSON.stringify(hello));
  }
}
