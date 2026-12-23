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

export async function getDesktopLicense(userId: string, email: string | null, licenseId: string | null = null) {
  // A later purchase or revocation must not hide the PC already in use.
  const [row] = await sql`SELECT l.*, v.version, t.id AS transfer_id, t.status AS transfer_status
    FROM kdeck.licenses l
    LEFT JOIN kdeck.current_license_versions v ON v.license_id=l.id
    LEFT JOIN LATERAL (
      SELECT id,status FROM kdeck.license_transfers WHERE license_id=l.id
      ORDER BY requested_at DESC,id DESC LIMIT 1
    ) t ON true
    WHERE user_id = ${userId} AND (${licenseId}::uuid IS NULL OR l.id=${licenseId})
    ORDER BY CASE l.status WHEN 'active' THEN 0 WHEN 'unused' THEN 1 ELSE 2 END,
      l.created_at DESC, l.id LIMIT 1`;
  const license = mapLicense(row);
  const licenseKey = email && license?.paymobOrderId && license.status !== 'revoked'
    ? deriveLicenseKey({ email, plan: license.planId, paymobOrderId: license.paymobOrderId }, row.version)
    : null;
  const last = typeof row?.transfer_id === 'string' ? { id: row.transfer_id, status: String(row.transfer_status) } : null;
  return { license, licenseKey, last };
}

export async function getBillingHistory(userId: string) {
  // Only show fulfilled purchases. Checkout intentions may expire without payment.
  const [licenses, subscriptions] = await Promise.all([
    sql`SELECT l.*, o.amount_cents, o.currency FROM kdeck.licenses l
      LEFT JOIN kdeck.checkout_orders o ON o.order_id=l.paymob_order_id AND o.user_id=l.user_id
      WHERE l.user_id=${userId} ORDER BY l.created_at DESC`,
    sql`SELECT * FROM kdeck.subscriptions WHERE user_id=${userId} ORDER BY created_at DESC`,
  ]);
  return {
    purchases: licenses.map(row => ({
      license: mapLicense(row)!,
      amountCents: typeof row.amount_cents === 'number' ? row.amount_cents : null,
      currency: typeof row.currency === 'string' ? row.currency : null,
    })),
    subscriptions: subscriptions.map(row => mapSubscription(row)!),
  };
}

export async function getCustomerDashboard(userId: string, email: string | null): Promise<CustomerDashboard> {
  const [{ license, licenseKey }, [subscriptionRow], usage] = await Promise.all([
    getDesktopLicense(userId, email),
    sql`SELECT * FROM kdeck.subscriptions WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 1`,
    sql`SELECT * FROM kdeck.ai_usage_log WHERE user_id = ${userId} ORDER BY used_at DESC LIMIT 8`,
  ]);
  const subscription = mapSubscription(subscriptionRow);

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
