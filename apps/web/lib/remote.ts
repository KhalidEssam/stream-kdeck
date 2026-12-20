import { SignJWT, jwtVerify } from 'jose';
import type { SessionUser } from './auth/store';

const audience = 'kdeck-remote-v1';
const desktopId = /^[a-f0-9]{64}$/;
type Role = 'agent' | 'phone';

export function remoteRole(user: SessionUser | null): Role | null {
  if (!user?.licensed) return null;
  if (user.scope === 'device' && user.deviceId) return 'agent';
  if (user.scope === 'google' || (user.scope === 'account' && user.passwordSet)) return 'phone';
  return null;
}

function key(secret?: string) {
  if (!secret || secret.length < 32) throw new Error('Remote access unavailable');
  return new TextEncoder().encode(secret);
}

export async function signTicket(subject: string, role: Role, desktop: string, secret?: string) {
  if (!desktopId.test(desktop)) throw new Error('Invalid desktop');
  return new SignJWT({ role, desktop })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(subject).setAudience(audience).setJti(crypto.randomUUID())
    .setIssuedAt().setExpirationTime('45s').sign(key(secret));
}

export async function verifyTicket(token: string, secret?: string) {
  const { payload } = await jwtVerify(token, key(secret), {
    audience, algorithms: ['HS256'], maxTokenAge: '45s', requiredClaims: ['exp', 'sub', 'jti'],
  });
  const { sub, role, desktop, jti, exp } = payload;
  if (!sub || !jti || !exp || typeof desktop !== 'string' || !desktopId.test(desktop) ||
      (role !== 'phone' && role !== 'agent')) throw new Error('Invalid ticket');
  return { room: JSON.stringify([sub, desktop]), role, jti, expires: exp * 1000 };
}
