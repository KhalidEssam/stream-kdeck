import { readSession } from '@/lib/auth/store';
import { remoteAccess } from '@/lib/remote-access';
import { bearer, handler, failure } from '@/lib/auth/handlers';

const actions = ['google', 'password-login', 'code', 'verify', 'session', 'set-password', 'logout'] as const;
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action === 'remote-ticket') {
    try {
      return await remoteAccess(await readSession(bearer(request)), 'phone', await request.json());
    } catch { return failure('REMOTE_UNAVAILABLE', 503); }
  }
  const match = actions.find((name) => name === action);
  return match ? handler(match, true)(request) : failure('UNKNOWN_ACTION', 404);
}
