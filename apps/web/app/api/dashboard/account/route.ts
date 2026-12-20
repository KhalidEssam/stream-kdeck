import { NextRequest, NextResponse } from 'next/server';
import { ACCESS_TOKEN_COOKIE, clearSessionCookies } from '@/lib/auth/cookies';
import { readSession } from '@/lib/auth/store';
import { deletionRequest } from '@/lib/deletion-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(request: NextRequest) {
  try {
    const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    const result = await deletionRequest(request, token ? await readSession(token) : null);
    if (request.method !== 'DELETE' || !result.ok) return result;
    const response = new NextResponse(result.body, { status: result.status, headers: result.headers });
    clearSessionCookies(response.cookies);
    return response;
  } catch {
    return Response.json({ error: 'DELETION_UNAVAILABLE' }, { status: 503 });
  }
}

export { handle as POST, handle as DELETE };
