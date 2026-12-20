import { NextResponse } from 'next/server';

export const ACCESS_TOKEN_COOKIE = 'kdeck-session';
export function sessionResponse(session: { token: string; ttl: number }, data: object) {
  const response = NextResponse.json(data);
  response.cookies.set(ACCESS_TOKEN_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: session.ttl,
  });
  return response;
}

export function clearSessionCookies(writer: NextResponse['cookies']) {
  writer.delete(ACCESS_TOKEN_COOKIE);
}
