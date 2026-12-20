import { NextResponse } from 'next/server';
import { apiAuthErrorResponse, requireApiSession } from '@/lib/auth/guards';
import { clearSessionCookies } from '@/lib/auth/cookies';
import { cancelPaymobSubscription } from '@/lib/paymob-subscriptions';
import { sql } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE() {
  try {
    const session = await requireApiSession();

    const subscriptions = await sql`SELECT paymob_subscription_id FROM kdeck.subscriptions
      WHERE user_id=${session.user.sub} AND status IN ('active','past_due')`;

    for (const subscription of subscriptions ?? []) {
      await cancelPaymobSubscription(subscription.paymob_subscription_id);
    }

    const id = session.user.sub;
    await sql`WITH revoked AS (UPDATE kdeck.licenses SET status='revoked' WHERE user_id=${id}),
      cancelled AS (UPDATE kdeck.subscriptions SET status='cancelled' WHERE user_id=${id}),
      removed AS (DELETE FROM kdeck.sessions WHERE user_id=${id})
      UPDATE kdeck.identities SET deleted_at=now(), password_hash=NULL WHERE id=${id}`;

    const response = NextResponse.json({ ok: true });
    clearSessionCookies(response.cookies);
    return response;
  } catch (err) {
    if (err instanceof Error) console.error('[web] Account delete failed', err);
    return apiAuthErrorResponse(err);
  }
}
