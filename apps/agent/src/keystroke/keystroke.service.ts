import { isBasicKey } from '@control-surface/shared';
import { Injectable } from '@nestjs/common';
import { keyTap, unicodeTap } from '@jitsi/robotjs';
import { requireInputAccess } from '../input/accessibility';

const ALIASES = new Map([
  ['ctrl', 'control'], ['win', 'command'], ['super', 'command'],
  ['cmd', 'command'], ['return', 'enter'], ['esc', 'escape'],
]);
const MODIFIERS = new Set(['control', 'alt', 'shift', 'command']);
const NAMED_KEYS = new Set([
  'tab', 'enter', 'escape', 'space', 'backspace', 'delete', 'home', 'end',
  'pageup', 'pagedown', 'up', 'down', 'left', 'right',
]);

function resolveKey(input: string): string {
  const name = input.toLowerCase();
  const key = ALIASES.get(name) ?? name;
  if (MODIFIERS.has(key) || NAMED_KEYS.has(key) || /^([a-z0-9]|f[1-9]|f1[0-2])$/.test(key)) {
    return key;
  }
  throw new Error(`Unknown key: "${input}"`);
}

@Injectable()
export class KeystrokeService {
  async typeKey(key: string): Promise<void> {
    if (!isBasicKey(key)) throw new Error('Invalid character');
    if (key === 'Backspace' || key === 'Enter' || /^[a-z0-9]$/.test(key)) return this.execute([key]);
    if (key === ' ') return this.execute(['Space']);
    requireInputAccess();
    // RobotJS accepts one UTF-16 code unit per native call on Windows and macOS.
    for (let i = 0; i < key.length; i++) unicodeTap(key.charCodeAt(i));
  }

  async execute(keys: string[]): Promise<void> {
    const modifiers = keys.map(resolveKey);
    const key = modifiers.pop();
    if (!key || modifiers.some((k) => !MODIFIERS.has(k))) {
      throw new Error('Expected a key preceded by optional modifiers');
    }
    // One native tap presses and releases the entire chord, including modifiers.
    requireInputAccess();
    keyTap(key, modifiers);
  }
}
