import { platform, versions } from 'node:process';

let prompted = false;
let trusted = false;

// RobotJS leaves macOS Accessibility permission handling to the host app.
export function requireInputAccess(): void {
  if (platform !== 'darwin' || !versions.electron || trusted) return;

  const { systemPreferences } = require('electron') as typeof import('electron');
  trusted = systemPreferences.isTrustedAccessibilityClient(!prompted);
  prompted = true;
  if (!trusted) {
    throw new Error('Allow KDeck Agent in System Settings > Privacy & Security > Accessibility');
  }
}
