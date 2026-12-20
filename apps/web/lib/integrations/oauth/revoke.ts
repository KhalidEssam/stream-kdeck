import { getEnv } from '../../env';
import { getProvider, getProviderClientId, getProviderClientSecret } from './providers';
import type { CloudTokenRow } from './tokens';

// Never accept a destination from the account record. Return false for manual disconnection.
export async function revokeGrant(token: CloudTokenRow): Promise<boolean> {
  const slug = token.provider;
  const config = getProvider(slug);
  let url = config.revokeUrl;
  const headers: Record<string,string> = { Accept: 'application/json' };
  let method = 'POST';
  let body: string | URLSearchParams;
  if (slug === 'kick') {
    const credentials = getProviderClientId(config) + ':' + getEnv('KICK_CLIENT_SECRET');
    headers.Authorization = 'Basic ' + Buffer.from(credentials).toString('base64');
    for (const [hint, value] of [['refresh_token', token.refreshToken], ['access_token', token.accessToken]]) {
      if (!value || !hint) continue;
      const result = await fetch('https://id.kick.com/oauth/revoke', {
        method, headers, body: new URLSearchParams({ token: value, token_type_hint: hint }),
        redirect: 'error', signal: AbortSignal.timeout(6000),
      });
      if (!result.ok) throw new Error('Provider revocation pending');
    }
    return true;
  }
  if (slug === 'github' || slug === 'notion') {
    const client = getProviderClientId(config);
    headers.Authorization = 'Basic ' + Buffer.from(client + ':' + getProviderClientSecret(config)).toString('base64');
    headers['Content-Type'] = 'application/json';
    if (slug === 'github') {
      url = 'https://api.github.com/applications/' + encodeURIComponent(client) + '/grant';
      headers['User-Agent'] = 'KDeck';
      method = 'DELETE';
      body = JSON.stringify({ access_token: token.accessToken });
    } else {
      url = 'https://api.notion.com/v1/oauth/revoke';
      body = JSON.stringify({ token: token.accessToken });
    }
  } else {
    if (!url) return false;
    const value = ['linear','youtube'].includes(slug) ? token.refreshToken || token.accessToken : token.accessToken;
    body = new URLSearchParams({ token: value });
    if (slug === 'tiktok') {
      body.set('client_key', getProviderClientId(config));
      body.set('client_secret', getProviderClientSecret(config));
    }
    if (slug === 'twitch') body.set('client_id', getProviderClientId(config));
  }
  const result = await fetch(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!result.ok) throw new Error('Provider revocation pending');
  if (slug === 'slack' && (await result.json()).ok !== true) throw new Error('Revocation pending');
  return true;
}
