import { deriveLicenseKey } from './licenses';
import { getPlanConfig, isPlanId, PlanId } from './plans';
import { sql } from './db';

export interface CustomerDashboard {
  email: string | null;
  license: CustomerLicense | null;
  subscription: CustomerSubscription | null;
  recentUsage: CustomerUsage[];
  licenseKey: string | null;
  credits: {
    total: number;
    used: number;
    remaining: number;
    label: string;
  };
}

export interface CustomerLicense {
  id: string;
  status: string;
  planId: PlanId;
  monthlyAiCredits: number;
  creditsUsed: number;
  paymobOrderId: string | null;
  deviceFingerprint: string | null;
  deviceName: string | null;
  activatedAt: string | null;
  createdAt: string;
}

export interface CustomerSubscription {
  id: string;
  status: string;
  plan: string;
  creditsRemaining: number;
  paymobSubscriptionId: string | null;
  paymobOrderId: string | null;
  currentPeriodEnd: string | null;
  creditsResetAt: string | null;
  createdAt: string;
}

export interface CustomerUsage {
  id: string;
  usedAt: string;
  provider: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
}

export async function getCustomerDashboard(userId: string, email: string | null): Promise<CustomerDashboard> {

  const [[licenseRow], [subscriptionRow], usage] = await Promise.all([
    sql`SELECT * FROM kdeck.licenses WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 1`,
    sql`SELECT * FROM kdeck.subscriptions WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 1`,
    sql`SELECT * FROM kdeck.ai_usage_log WHERE user_id = ${userId} ORDER BY used_at DESC LIMIT 8`,
  ]);
  const license = mapLicense(licenseRow);
  const subscription = mapSubscription(subscriptionRow);
  const licenseKey =
    email && license?.paymobOrderId
      ? deriveLicenseKey({ email, plan: license.planId, paymobOrderId: license.paymobOrderId })
      : null;

  return {
    email,
    license,
    subscription,
    recentUsage: usage.map((row) => ({
      id: String(row.id),
      usedAt: String(row.used_at),
      provider: typeof row.provider === 'string' ? row.provider : null,
      tokensIn: typeof row.tokens_in === 'number' ? row.tokens_in : null,
      tokensOut: typeof row.tokens_out === 'number' ? row.tokens_out : null,
    })),
    licenseKey,
    credits: await getCreditSummary(license, subscription),
  };
}

async function getCreditSummary(
  license: CustomerLicense | null,
  subscription: CustomerSubscription | null,
): Promise<CustomerDashboard['credits']> {
  if (subscription?.status === 'active') {
    const plan = await getPlanConfig('ai_pro_monthly');
    return {
      total: plan.monthlyAiCredits,
      used: Math.max(0, plan.monthlyAiCredits - subscription.creditsRemaining),
      remaining: subscription.creditsRemaining,
      label: 'AI Pro credits',
    };
  }

  if (!license) {
    return { total: 0, used: 0, remaining: 0, label: 'AI credits' };
  }

  // Always read quota from platform_config — the licenses.monthly_ai_credits column
  // is a snapshot taken at purchase time and does not update when the admin changes
  // the platform setting.
  const plan = await getPlanConfig('desktop_license');
  const quota = plan.monthlyAiCredits;
  return {
    total: quota,
    used: license.creditsUsed,
    remaining: Math.max(0, quota - license.creditsUsed),
    label: 'Desktop credits',
  };
}

function mapLicense(row: Record<string, unknown> | null): CustomerLicense | null {
  if (!row) return null;
  const planId = isPlanId(row.plan_id) ? row.plan_id : 'desktop_license';
  return {
    id: String(row.id),
    status: String(row.status),
    planId,
    monthlyAiCredits: Number(row.monthly_ai_credits) || 0,
    creditsUsed: Number(row.credits_used) || 0,
    paymobOrderId: typeof row.paymob_order_id === 'string' ? row.paymob_order_id : null,
    deviceFingerprint: typeof row.device_fingerprint === 'string' ? row.device_fingerprint : null,
    deviceName: typeof row.device_name === 'string' ? row.device_name : null,
    activatedAt: typeof row.activated_at === 'string' ? row.activated_at : null,
    createdAt: String(row.created_at),
  };
}

function mapSubscription(row: Record<string, unknown> | null): CustomerSubscription | null {
  if (!row) return null;
  return {
    id: String(row.id),
    status: String(row.status),
    plan: String(row.plan),
    creditsRemaining: Number(row.credits_remaining) || 0,
    paymobSubscriptionId: typeof row.paymob_subscription_id === 'string' ? row.paymob_subscription_id : null,
    paymobOrderId: typeof row.paymob_order_id === 'string' ? row.paymob_order_id : null,
    currentPeriodEnd: typeof row.current_period_end === 'string' ? row.current_period_end : null,
    creditsResetAt: typeof row.credits_reset_at === 'string' ? row.credits_reset_at : null,
    createdAt: String(row.created_at),
  };
}
