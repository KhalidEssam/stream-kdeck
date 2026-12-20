import { handler, failure } from '@/lib/auth/handlers';

const actions = ['google', 'password-login', 'code', 'verify', 'session', 'set-password', 'logout'] as const;
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const match = actions.find((name) => name === action);
  return match ? handler(match, true)(request) : failure('UNKNOWN_ACTION', 404);
}
