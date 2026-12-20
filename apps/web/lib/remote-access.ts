import { allowAttempt, type SessionUser } from './auth/store';
import { remoteRole, signTicket } from './remote';

const unavailable = () => Response.json({ error: 'REMOTE_UNAVAILABLE' }, { status: 503 });
const privateResponse = (data: object) => Response.json(data, { headers: { 'Cache-Control': 'no-store' } });

export async function remoteAccess(user: SessionUser | null, role: 'agent' | 'phone', body: unknown, ice = false) {
  if (process.env.KDECK_REMOTE_ENABLED !== 'true') return unavailable();
  if (!user || remoteRole(user) !== role) return Response.json({ error: 'UNAUTHORIZED' }, { status: 403 });
  if (ice && role !== 'agent') return unavailable();
  const desktop = body && typeof body === 'object' && 'desktop' in body ? body.desktop : undefined;
  if (!ice && (typeof desktop !== 'string' || !/^[a-f0-9]{64}$/.test(desktop))) {
    return Response.json({ error: 'INVALID_DESKTOP' }, { status: 400 });
  }
  if (!await allowAttempt('remote:' + (ice ? 'ice' : role) + ':' + user.sub, ice ? 30 : 60)) {
    return Response.json({ error: 'RATE_LIMIT' }, { status: 429 });
  }
  if (!ice && typeof desktop === 'string') {
    return privateResponse({ ticket: await signTicket(user.sub, role, desktop, process.env.KDECK_REMOTE_SECRET) });
  }
  const id = process.env.KDECK_TURN_KEY_ID;
  const token = process.env.KDECK_TURN_API_TOKEN;
  if (!id && !token) return privateResponse({ relay: null });
  if (!id || !token || !/^[\w-]+$/.test(id)) return unavailable();
  const response = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + id + '/credentials/generate-ice-servers', {
    // Workers supports manual redirects. Reject every 3xx below without forwarding the token.
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 2100 }), cache: 'no-store',
  });
  if (!response.ok) return unavailable();
  const result = await response.json() as { iceServers?: { username?: string; credential?: string }[] };
  const server = result.iceServers?.find(s => typeof s.username === 'string' && typeof s.credential === 'string');
  if (!server) return unavailable();
  return privateResponse({ relay: { username: server.username, credential: server.credential } });
}
