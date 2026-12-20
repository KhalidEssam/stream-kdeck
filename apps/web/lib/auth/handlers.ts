import { getSiteUrl } from '../env';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ACCESS_TOKEN_COOKIE, sessionResponse } from './cookies';
import {
  allowAttempt,
  consumeChallenge,
  createSession,
  passwordLogin,
  readSession,
  revoke,
  sendSignIn,
  setPassword,
} from './store';

type Action =
  | 'admin-login'
  | 'admin-mfa-verify'
  | 'password-login'
  | 'magic-link'
  | 'purchase-session'
  | 'set-password'
  | 'logout'
  | 'code'
  | 'verify'
  | 'session'
  | 'confirm';

export const failure = (error: string, status = 400) => Response.json({ error }, { status });
export function bearer(request: Request) {
  return request.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/i)?.[1] ?? '';
}

export function handler(action: Action, mobile = false) {
  return async (request: Request) => {
    try {
      const origin = request.headers.get('origin');
      if (origin && origin !== new URL(getSiteUrl()).origin && origin !== new URL(request.url).origin) {
        return failure('INVALID_ORIGIN', 403);
      }
      const token = mobile ? bearer(request) : ((await cookies()).get(ACCESS_TOKEN_COOKIE)?.value ?? '');
      if (action === 'logout') {
        if (token) await revoke(token);
        return mobile ? Response.json({ ok: true }) : sessionResponse({ token: '', ttl: 0 }, { ok: true });
      }
      if (action === 'session') {
        const user = await readSession(token);
        return user?.scope === 'account'
          ? Response.json({ id: user.sub, passwordSet: user.passwordSet })
          : failure('UNAUTHENTICATED', 401);
      }
      if (!request.headers.get('content-type')?.includes('application/json')) return failure('INVALID_BODY');
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') return failure('INVALID_BODY');
      const get = (key: string): string => (typeof body[key] === 'string' ? body[key] : '');
      const password = get('password');
      if (action === 'set-password') {
        if (!token) return failure('UNAUTHENTICATED', 401);
        return (await setPassword(token, password)) ? Response.json({ ok: true }) : failure('WEAK_PASSWORD');
      }
      if (action === 'confirm') {
        const support = get('purpose') === 'support';
        const account = await consumeChallenge(support ? 'support' : 'link', get('token'));
        if (!account) return failure('INVALID_LINK', 401);
        return sessionResponse(await createSession(account.id, support ? 'support' : 'account'), {
          next: account.ready || support ? '/dashboard' : '/setup-password',
        });
      }
      const email = get('email').trim().toLowerCase();
      if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failure('INVALID_EMAIL');
      const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-vercel-forwarded-for')?.split(',')[0];
      if (ip && !(await allowAttempt('ip:' + ip, 60))) return failure('RATE_LIMITED', 429);
      if (action === 'magic-link' || action === 'code') {
        await sendSignIn(email, action === 'code' ? 'code' : 'link');
        return Response.json({ ok: true });
      }
      const staff = action === 'admin-mfa-verify';
      const user =
        staff || action === 'verify'
          ? await consumeChallenge(staff ? 'staff' : 'code', get('code'), email)
          : await passwordLogin(email, password, action === 'purchase-session');
      if (!user) return failure(staff || action === 'verify' ? 'INVALID_CODE' : 'INVALID_CREDENTIALS', 401);
      if (action === 'admin-login') {
        if (!user.role) return failure('FORBIDDEN', 403);
        await sendSignIn(email, 'staff');
        return Response.json({ mfaRequired: true });
      }
      const session = await createSession(user.id, staff ? 'staff' : 'account');
      if (mobile)
        return NextResponse.json(
          { token: session.token, id: user.id, passwordSet: user.ready ?? true },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      return sessionResponse(session, { ok: true, email });
    } catch {
      return failure('AUTH_UNAVAILABLE', 503);
    }
  };
}
