import crypto from 'crypto';
import { getEnv } from './env';
import { sendLicenseEmail } from './mail';
import { getPlanConfig, PlanId } from './plans';
import { sql, findAuthUserByEmail } from './db';

interface ProvisionInput {
  userId: string;
  email: string;
  plan: PlanId;
  paymobOrderId: string;
  paymobTransactionId?: string | null;
  paymobSubscriptionId?: string | null;
}

interface UserLicenseSummary {
  paymobOrderId: string | null;
  planId: PlanId;
  version: string | null;
}

export async function getUserLicenseByEmail(
  email: string,
): Promise<UserLicenseSummary | null> {
  const user = await findAuthUserByEmail(email);
  if (!user) return null;

  return getUserLicenseByUserId(user.id);
}

export async function getUserLicenseByUserId(
  userId: string,
): Promise<UserLicenseSummary | null> {
  const [data] = await sql`SELECT paymob_order_id, plan_id, v.version FROM kdeck.licenses l
    LEFT JOIN kdeck.current_license_versions v ON v.license_id=l.id
    WHERE user_id = ${userId} AND status <> 'revoked' ORDER BY created_at LIMIT 1`;

  if (!data) return null;
  return {
    paymobOrderId: typeof data.paymob_order_id === 'string' ? data.paymob_order_id : null,
    planId: (data.plan_id ?? 'desktop_license') as PlanId,
    version: data.version,
  };
}

export async function provisionPaidOrder(input: ProvisionInput): Promise<{ status: 'created' | 'already_processed' }> {
  const { userId } = input;
  const owner = await findAuthUserByEmail(input.email);
  if (!owner || owner.id !== userId) throw new Error('Inactive buyer');
  const plan = await getPlanConfig(input.plan);

  // Idempotency: order already produced a license row
  const [existingByOrder] = await sql`SELECT id, user_id, status, plan_id, v.version FROM kdeck.licenses l
    LEFT JOIN kdeck.current_license_versions v ON v.license_id=l.id WHERE paymob_order_id = ${input.paymobOrderId}`;

  if (existingByOrder) {
    if (existingByOrder.user_id !== userId) throw new Error('Order mismatch');
    if (existingByOrder.status === 'revoked') return { status: 'already_processed' };
    if (plan.includesAiPro) {
      await ensureSubscription({
        userId: existingByOrder.user_id,
        plan: input.plan,
        paymobOrderId: input.paymobOrderId,
        paymobSubscriptionId: input.paymobSubscriptionId,
      });
    }
    const licenseKey = deriveLicenseKey({ ...input, plan: existingByOrder.plan_id }, existingByOrder.version);
    await sendLicenseEmail({ to: input.email, licenseKey, planName: plan.name });
    return { status: 'already_processed' };
  }

  // Idempotency for upgrade orders (no license row expected): check subscriptions table
  if (plan.includesAiPro) {
    const [existingSub] = await sql`SELECT id FROM kdeck.subscriptions WHERE paymob_order_id = ${input.paymobOrderId}`;
    if (existingSub) {
      if (input.paymobSubscriptionId) await ensureSubscription(input);
      return { status: 'already_processed' };
    }
  }

  const existingLicenseRow = await getUserLicenseByUserId(userId);

  const isUpgrade = plan.includesAiPro && !!existingLicenseRow;

  if (isUpgrade && existingLicenseRow) {
    // Only add the subscription; do not create a second license record
    await ensureSubscription({
      userId,
      plan: input.plan,
      paymobOrderId: input.paymobOrderId,
      paymobSubscriptionId: input.paymobSubscriptionId,
    });
    // Upgrades preserve the current desktop key, including any replacement.
    const originalKey = deriveLicenseKey({
      email: input.email,
      plan: existingLicenseRow.planId,
      paymobOrderId: existingLicenseRow.paymobOrderId as string,
    }, existingLicenseRow.version);
    await sendLicenseEmail({ to: input.email, licenseKey: originalKey, planName: plan.name });
    return { status: 'created' };
  }

  // First-time purchase: create license
  const licenseKey = deriveLicenseKey(input);
  const keyHash = hashLicenseKey(licenseKey);
  const nextReset = nextMonthlyReset();

  await sql`INSERT INTO kdeck.licenses
    (user_id,key_hash,monthly_ai_credits,plan_id,credits_reset_at,paymob_order_id)
    VALUES (${userId},${keyHash},${plan.desktopMonthlyAiCredits},${input.plan},${nextReset},${input.paymobOrderId})`;

  if (plan.includesAiPro) {
    await ensureSubscription({
      userId,
      plan: input.plan,
      paymobOrderId: input.paymobOrderId,
      paymobSubscriptionId: input.paymobSubscriptionId,
    });
  }

  await sendLicenseEmail({ to: input.email, licenseKey, planName: plan.name });
  return { status: 'created' };
}

async function ensureSubscription(input: {
  userId: string;
  plan: PlanId;
  paymobOrderId: string;
  paymobSubscriptionId?: string | null;
}): Promise<void> {
  const plan = await getPlanConfig(input.plan);
  if (!plan.includesAiPro) return;

  const currentPeriodEnd = addMonths(new Date(), plan.subscriptionPeriodMonths ?? 1);
  await sql`INSERT INTO kdeck.subscriptions
    (user_id,paymob_subscription_id,paymob_order_id,credits_remaining,credits_reset_at,current_period_end)
    VALUES (${input.userId},${input.paymobSubscriptionId ?? null},${input.paymobOrderId},
      ${plan.monthlyAiCredits},${nextMonthlyReset()},${currentPeriodEnd})
    ON CONFLICT (paymob_order_id) DO UPDATE SET paymob_subscription_id=excluded.paymob_subscription_id
      WHERE subscriptions.user_id=excluded.user_id AND subscriptions.paymob_subscription_id IS NULL
        AND excluded.paymob_subscription_id IS NOT NULL AND subscriptions.status<>'cancelled'`;
}

export function deriveLicenseKey(input: Pick<ProvisionInput, 'email' | 'plan' | 'paymobOrderId'>, version?: string | null): string {
  const digest = crypto
    .createHmac('sha256', getEnv('LICENSE_KEY_SECRET'))
    .update(`${input.paymobOrderId}:${input.email.toLowerCase()}:${input.plan}${version ? ':' + version : ''}`)
    .digest('hex')
    .toUpperCase();
  const chunks = digest.slice(0, 20).match(/.{1,4}/g) ?? [];
  return `CS-${chunks.join('-')}`;
}

export function hashLicenseKey(licenseKey: string): string {
  return crypto.createHash('sha256').update(licenseKey.toLowerCase().trim()).digest('hex');
}

function nextMonthlyReset(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}
