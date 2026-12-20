import { oauthEndpoints } from '../../../../packages/shared/src/oauth-endpoints';

export function isAuthorizationUrl(slug: string, value: string, apiOrigin?: string): boolean {
  if (!apiOrigin || !Object.prototype.hasOwnProperty.call(oauthEndpoints, slug)) return false;
  try {
    const url = new URL(value);
    const redirects = url.searchParams.getAll('redirect_uri');
    return !url.username && !url.password && !url.hash &&
      url.origin + url.pathname === oauthEndpoints[slug as keyof typeof oauthEndpoints] &&
      redirects.length === 1 && redirects[0] === apiOrigin + '/api/integrations/' + slug + '/oauth/callback' &&
      !!url.searchParams.get('state');
  } catch {
    return false;
  }
}
