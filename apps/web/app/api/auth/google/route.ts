import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { googleClientId, googleNonceCookie } from '@/lib/auth/google';
import { handler } from '@/lib/auth/handlers';

export function GET() {
  const clientId = googleClientId();
  const nonce = clientId ? randomBytes(32).toString('base64url') : null;
  const response = NextResponse.json(
    { clientId: clientId ?? null, nonce },
    {
      headers: { 'Cache-Control': 'no-store' },
    },
  );
  if (nonce)
    response.cookies.set(googleNonceCookie, nonce, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/auth/google',
      maxAge: 600,
    });
  return response;
}

export const POST = handler('google');
