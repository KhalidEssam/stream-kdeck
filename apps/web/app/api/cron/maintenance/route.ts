import { deletionMaintenance } from '@/lib/deletion-worker';
import { sql } from '@/lib/db';
import { getEnv } from '@/lib/env';

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== 'Bearer ' + getEnv('CRON_SECRET')) {
    return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
  if (new URL(request.url).searchParams.get('scope') !== 'deletion') {
    await sql`SELECT kdeck.reset_due_credits()`;
    await Promise.all([
      sql`DELETE FROM kdeck.sessions WHERE expires_at <= now()`,
      sql`DELETE FROM kdeck.challenges WHERE expires_at <= now()`,
      sql`DELETE FROM kdeck.attempts WHERE expires_at <= now()`,
    ]);
  } else {
    await sql`DELETE FROM kdeck.attempts WHERE expires_at <= now()`;
  }
  const deletions = await deletionMaintenance();
  return Response.json({ ok: true, deletions }, { headers: { 'Cache-Control': 'no-store' } });
}
