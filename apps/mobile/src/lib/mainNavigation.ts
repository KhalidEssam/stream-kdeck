export type Destination = 'home' | 'deck';
export type StartupPreference = Destination | 'last';

// Phase 1 already recorded the last safe destination. Live is never persisted.
export const LAST_DESTINATION_KEY = 'kdeck.remoteStart';
export const STARTUP_PREFERENCE_KEY = 'kdeck.openOn';

export function restoreNavigation(preference: string | null, last: string | null, returning: boolean) {
  const startup: StartupPreference = preference === 'home' || preference === 'deck' ? preference : 'last';
  const previous = last === 'home' || last === 'deck' ? last : returning ? 'deck' : 'home';
  const destination: Destination = startup === 'last' ? previous : startup;
  return { startup, destination };
}
