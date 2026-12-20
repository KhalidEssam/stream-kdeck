// Playback only. Long-lived library changes, publishing and repository access await review.
export const playbackScopes = Object.freeze(['user-read-playback-state', 'user-modify-playback-state']);
export const playbackActions = Object.freeze([
  'spotify.playback.toggle', 'spotify.playback.next', 'spotify.playback.previous',
  'spotify.volume.set', 'spotify.shuffle.toggle',
]);

export function playbackGrant(scopes: string[]) {
  return scopes.length === playbackScopes.length && playbackScopes.every(scope => scopes.includes(scope));
}

export const oauthEndpoints = {
  twitch: 'https://id.twitch.tv/oauth2/authorize',
  spotify: 'https://accounts.spotify.com/authorize',
  youtube: 'https://accounts.google.com/o/oauth2/v2/auth',
  tiktok: 'https://www.tiktok.com/v2/auth/authorize/',
  kick: 'https://id.kick.com/oauth/authorize',
  linear: 'https://linear.app/oauth/authorize',
  notion: 'https://api.notion.com/v1/oauth/authorize',
  slack: 'https://slack.com/oauth/v2/authorize',
  github: 'https://github.com/login/oauth/authorize',
} as const;
