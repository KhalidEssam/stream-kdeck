import { NextRequest, NextResponse } from 'next/server';

// Email scanners may prefetch links. Only an explicit POST redeems the token.
export function GET(request: NextRequest) {
  const target = new URL('/login/confirm',request.url);
  target.hash = new URLSearchParams({
    token: request.nextUrl.searchParams.get('token') ?? '',
    purpose: request.nextUrl.searchParams.get('purpose') ?? 'link',
  }).toString();
  const response = NextResponse.redirect(target);
  response.headers.set('Cache-Control','no-store');
  response.headers.set('Referrer-Policy','no-referrer');
  return response;
}
