import { Buffer } from 'buffer';
import nacl from 'tweetnacl';

export type Invite = { type: 'KDECK_PAIR_V1'; desktop: string; token: string };
export type Hello = { type: 'KDECK_HELLO_V1'; desktop: string; challenge: string };
export type LiveDisplay = { id: string; label: string; primary: boolean; width: number; height: number };
export type LivePointer = { type: 'LIVE_POINTER'; session: string; displayId?: string } & (
  | { action: 'move' | 'click' | 'right' | 'down'; x: number; y: number }
  | { action: 'up' }
);
export type LiveCommand =
  | LivePointer
  | { type: 'LIVE_START'; session: string; displayId?: string; followCursor?: boolean }
  | { type: 'LIVE_TRACK_CURSOR'; session: string; enabled: boolean }
  | { type: 'LIVE_FOLLOW'; session: string; enabled: boolean }
  | { type: 'LIVE_STOP' | 'LIVE_KEEPALIVE'; session: string }
  | { type: 'LIVE_ANSWER'; session: string; sdp: string };
export type TurnCredentials = { username: string; credential: string };

// Undefined keeps a LAN connection host-only. Null selects remote STUN without TURN.
export function liveIceServers(relay?: TurnCredentials | null) {
  if (relay === undefined) return [];
  const stun = { urls: ['stun:stun.cloudflare.com:3478'] };
  if (relay === null) return [stun];
  if (![relay.username, relay.credential].every(s => typeof s === 'string' && s.length && s.length <= 1024)) {
    throw new Error('Invalid relay credentials');
  }
  return [stun, {
    urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:3478?transport=tcp',
      'turns:turn.cloudflare.com:443?transport=tcp'],
    username: relay.username, credential: relay.credential,
  }];
}

export type LiveEvent =
  | { type: 'LIVE_OFFER'; relay?: TurnCredentials | null; session: string; sdp: string; displays?: LiveDisplay[]; displayId?: string; directTouch?: boolean; trackCursor?: boolean; followCursor?: boolean }
  | { type: 'LIVE_CURSOR'; session: string; displayId: string; x: number; y: number }
  | { type: 'LIVE_DISPLAY'; session: string; displayId: string; followCursor: boolean }
  | { type: 'LIVE_ENDED'; session: string; reason: string };

export function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

export function isHex(value: unknown, bytes = 32): value is string {
  return typeof value === 'string' && value.length === bytes * 2 && /^[0-9a-f]+$/.test(value);
}

export function publicKey(secret: string): string {
  if (!isHex(secret)) throw new Error('Invalid device credential');
  return hex(nacl.box.keyPair.fromSecretKey(Buffer.from(secret, 'hex')).publicKey);
}

// Each endpoint chooses its own fresh 128-bit nonce prefix on every connection.
// The last eight bytes encode direction and sequence. Bind every authenticated
// record to the receiver's challenge too, so old handshakes cannot be replayed.
export class PairedChannel {
  private readonly key: Uint8Array;
  private sent = 0;
  private received = 0;

  constructor(
    private readonly desktop: boolean,
    secret: string,
    peer: string,
    private readonly local: string,
    private readonly remote: string,
  ) {
    if (!isHex(secret) || !isHex(peer) || !isHex(local, 16) || !isHex(remote, 16)) {
      throw new Error('Invalid pairing parameters');
    }
    const sk = Buffer.from(secret, 'hex');
    const pk = Buffer.from(peer, 'hex');
    if (!nacl.scalarMult(sk, pk).some(Boolean)) throw new Error('Invalid peer');
    this.key = nacl.box.before(pk, sk);
  }

  private nonce(prefix: string, fromDesktop: boolean, sequence: number) {
    const nonce = Buffer.alloc(nacl.box.nonceLength);
    nonce.set(Buffer.from(prefix, 'hex'));
    nonce[16] = fromDesktop ? 1 : 0;
    nonce.writeUIntBE(sequence, 18, 6);
    return nonce;
  }

  seal(text: string): string {
    const data = Buffer.from(this.remote + text, 'utf8');
    const boxed = nacl.box.after(data, this.nonce(this.local, this.desktop, this.sent++), this.key);
    return Buffer.from(boxed).toString('base64');
  }

  open(record: string): string {
    const data = nacl.box.open.after(Buffer.from(record, 'base64'),
      this.nonce(this.remote, !this.desktop, this.received), this.key);
    if (!data) throw new Error('Unauthenticated record');
    const text = Buffer.from(data).toString('utf8');
    if (!text.startsWith(this.local)) throw new Error('Unexpected session');
    this.received++;
    return text.slice(this.local.length);
  }
}
