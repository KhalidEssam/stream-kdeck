import { apiAuthErrorResponse, requireApiSession } from '@/lib/auth/guards';
import { cancelPaymobSubscription } from '@/lib/paymob-subscriptions';
import { sql } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const session = await requireApiSession();
      const [data] = await sql`SELECT id,paymob_subscription_id FROM kdeck.subscriptions
      WHERE user_id=${session.user.sub} AND status IN ('active','past_due') ORDER BY created_at DESC LIMIT 1`;

    if (data) {
      await cancelPaymobSubscription(data.paymob_subscription_id);
      await sql`UPDATE kdeck.subscriptions SET status='cancelled' WHERE id=${data.id}`;
    }

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof Error) console.error('[web] Cancel subscription failed', err);
    return apiAuthErrorResponse(err);
  }
}
