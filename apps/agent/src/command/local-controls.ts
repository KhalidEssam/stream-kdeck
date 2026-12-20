import { shell } from 'electron';
import { keyTap } from '@jitsi/robotjs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { localControls, type LocalControl } from '@control-surface/shared';
import { requireInputAccess } from '../input/accessibility';

// Only fixed OS destinations and media keys. No deck overrides, arbitrary paths or history.
export async function runLocalControl(control: LocalControl) {
  if (!localControls.includes(control)) throw new Error('Unknown local control');
  if (control === 'files' || control === 'calculator') {
    const path = control === 'files' ? homedir() : process.platform === 'darwin'
      ? '/System/Applications/Calculator.app' : join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'calc.exe');
    if (await shell.openPath(path)) throw new Error('App unavailable');
    return;
  }
  requireInputAccess();
  keyTap(control);
}
