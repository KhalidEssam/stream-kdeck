import { oauthEndpoints, playbackScopes } from '../../../../packages/shared/src/oauth-endpoints';

export function isAuthorizationUrl(slug: string, value: string, apiOrigin?: string): boolean {
  if (slug !== 'spotify' || !apiOrigin?.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    const single = (key: string) => {
      const values = url.searchParams.getAll(key);
      return values.length === 1 ? values[0] : '';
    };
    return !url.username && !url.password && !url.hash &&
      url.origin + url.pathname === oauthEndpoints.spotify &&
      single('redirect_uri') === apiOrigin + '/api/integrations/spotify/oauth/callback' &&
      single('response_type') === 'code' && !!single('client_id') &&
      single('scope') === playbackScopes.join(' ') &&
      single('code_challenge_method') === 'S256' && /^[\w-]{43}$/.test(single('code_challenge')) &&
      /^[a-f0-9]{64}$/.test(single('state'));
  } catch {
    return false;
  }
}
