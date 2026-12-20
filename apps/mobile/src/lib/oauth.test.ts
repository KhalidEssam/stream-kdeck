import { isAuthorizationUrl } from './oauth';
import { oauthEndpoints } from '../../../../packages/shared/src/oauth-endpoints';

const origin = 'https://kdeck.rwaq.app';
const callback = origin + '/api/integrations/github/oauth/callback';
const params = '?state=synthetic&redirect_uri=' + encodeURIComponent(callback);
const start = oauthEndpoints.github + params;

it('only accepts the selected provider and a single callback to the configured KDeck API', () => {
  expect(isAuthorizationUrl('github', start, origin)).toBe(true);
  expect(isAuthorizationUrl('spotify', start, origin)).toBe(false);
  expect(isAuthorizationUrl('github', start, undefined)).toBe(false);
  expect(isAuthorizationUrl('github', start, 'https://example.org')).toBe(false);
  for (const url of [origin + '/dashboard/upgrade', start + '&redirect_uri=other',
    'https://github.com.example.org/login/oauth/authorize' + params,
    'https://github.com/pricing' + params, 'not a URL']) {
    expect(isAuthorizationUrl('github', url, origin)).toBe(false);
  }
});
