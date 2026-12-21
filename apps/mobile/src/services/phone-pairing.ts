import { localIdentity } from '../../../../packages/shared/src/schema';
import { indexDesktop } from '../lib/pairedDevices';
import { getPairingCrypto } from './native-features';
import * as SecureStore from 'expo-secure-store';
import { Hello, Invite, PairedChannel, hex, isHex, publicKey } from '../../../../packages/shared/src/paired-channel';
import { currentUserId } from '../lib/auth';

export function readInvite(text: string, desktop: string): Invite | null {
  try {
    const invite = JSON.parse(text);
    if (invite.type === 'KDECK_PAIR_V1' && invite.desktop === desktop && isHex(invite.token)) return invite;
  } catch { /* Ignore unrelated QR codes. */ }
  return null;
}

export class PhonePairing {
  constructor(private readonly local = false, private readonly remoteDesktop?: string) {}
  private channel?: PairedChannel;
  private save?: () => void;
  desktop?: string;
  verified = false;

  receive(text: string, send: (proof: string) => void, invite?: Invite): string | null {
    if (!this.channel) {
      const hello: Hello = JSON.parse(text);
      const account = this.local ? localIdentity(hello.desktop) : currentUserId();
      if (hello.type !== 'KDECK_HELLO_V1' || !isHex(hello.desktop) || !isHex(hello.challenge, 16) || !account) {
        throw new Error('Update KDeck Agent on your PC to use secure pairing.');
      }
      if (this.remoteDesktop && (this.local || invite || hello.desktop !== this.remoteDesktop)) {
        throw new Error('Unexpected remote desktop');
      }
      const desktop = this.desktop = hello.desktop;
      const { getRandomValues } = getPairingCrypto();
      const random = (size: number) => hex(getRandomValues(new Uint8Array(size)));
      const key = 'kdeck.phone.' + (this.local ? 'local' : account) + '.' + desktop;
      if (invite && invite.desktop !== desktop) throw new Error('The desktop changed. Try connecting again.');
      const saved = SecureStore.getItem(key);
      if (!saved && this.remoteDesktop) throw new Error('Pair on the same Wi-Fi first');
      if (!saved && !invite) return null;
      const secret = saved ?? random(32);
      const phone = publicKey(secret);
      const prefix = random(16);
      this.channel = new PairedChannel(false, secret, desktop, prefix, hello.challenge);
      this.save = () => {
        if (!this.local && currentUserId() !== account) throw new Error('Account changed during pairing');
        indexDesktop(this.local ? 'local' : account, desktop);
        if (!saved) SecureStore.setItem(key, secret, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
      };
      const proof = this.channel.seal(JSON.stringify({ type: 'AUTH', phone, desktop, account, remote: this.remoteDesktop ? true : undefined, token: invite?.token }));
      send(JSON.stringify({ phone, prefix, proof }));
      return null;
    }
    const plain = this.channel.open(text);
    if (!this.verified) {
      const response = JSON.parse(plain);
      if ((response.remote === true) !== !!this.remoteDesktop || response.type !== 'CONNECTED' || (this.local
        ? response.access !== 'local' || response.userId != null
        : response.access === 'local' || response.userId !== currentUserId())) {
        throw new Error('Invalid desktop response');
      }
      this.save?.();
      this.save = undefined;
      this.verified = true;
    }
    return plain;
  }

  get needsCode() { return !!this.desktop && !this.channel; }
  seal(text: string) { return this.verified ? this.channel?.seal(text) : undefined; }
}
