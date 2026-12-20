import { isAuthorizationUrl } from './oauth';
import { oauthEndpoints, playbackScopes } from '../../../../packages/shared/src/oauth-endpoints';
import { isActionEnabled, visiblePlugins } from '../../../../packages/shared/src/release-policy';
import type { ButtonAction, IntegrationPlugin } from '../../../../packages/shared/src/schema';

const origin = 'https://kdeck.rwaq.app';
const params = '?' + new URLSearchParams({
  state: 'a'.repeat(64), redirect_uri: origin + '/api/integrations/spotify/oauth/callback',
  client_id: 'test', response_type: 'code', scope: playbackScopes.join(' '),
  code_challenge_method: 'S256', code_challenge: 'b'.repeat(43),
});
const start = oauthEndpoints.spotify + params;

it('accepts a single HTTPS callback, PKCE and only playback permissions', () => {
  expect(isAuthorizationUrl('spotify', start, origin)).toBe(true);
  expect(isAuthorizationUrl('github', start, origin)).toBe(false);
  expect(isAuthorizationUrl('spotify', start, undefined)).toBe(false);
  expect(isAuthorizationUrl('spotify', start, 'https://example.org')).toBe(false);
  for (const url of [origin + '/dashboard/upgrade', start + '&redirect_uri=other', start + '&state=other',
    start + '&scope=user-library-modify', start.replace('S256', 'plain'), start.replace('https:', 'http:'),
    'https://accounts.spotify.com.example.org/authorize' + params,
    'https://accounts.spotify.com/pricing' + params, 'not a URL']) {
    expect(isAuthorizationUrl('spotify', url, origin)).toBe(false);
  }
});

it('filters legacy plugins and stops publishing steps before any workflow runs', () => {
  const tools = ['spotify.playback.next', 'spotify.track.save'].map(actionId => ({ actionId, executionMode: 'cloud' }));
  const plugins = ['github', 'twitch', 'spotify'].map(slug => ({ slug, connectorType: 'oauth2', tools })) as IntegrationPlugin[];
  expect(visiblePlugins(plugins)).toEqual([{ ...plugins[2], tools: [tools[0]] }]);
  for (const actionId of ['twitch.chat.send', 'github.issue.create', 'github.workflow.dispatch', 'spotify.track.save']) {
    const action = { kind: 'INTEGRATION_ACTION', actionId, confirmed: true } as ButtonAction;
    expect(isActionEnabled(action)).toBe(false);
    expect(isActionEnabled({ kind: 'WORKFLOW', steps: [{ action }] } as ButtonAction)).toBe(false);
  }
});
