import { getPlanConfig, PlanId } from './plans';
import { sql } from './db';
import { findAuthUserByEmail } from './db';

export interface ExistingSubscriptionCheck {
  exists: boolean;
  status?: 'active' | 'past_due';
}

export async function checkExistingSubscriptionForCheckout(input: {
  email: string;
  plan: PlanId;
}): Promise<ExistingSubscriptionCheck> {
  const plan = await getPlanConfig(input.plan);
  if (!plan.includesAiPro) {
    return { exists: false };
  }

  const user = await findAuthUserByEmail(input.email);
  if (!user) {
    return { exists: false };
  }

  const [data] = await sql`SELECT status FROM kdeck.subscriptions
    WHERE user_id = ${user.id} AND status IN ('active','past_due') LIMIT 1`;

  if (!data) {
    return { exists: false };
  }

  return { exists: true, status: data.status as 'active' | 'past_due' };
}
