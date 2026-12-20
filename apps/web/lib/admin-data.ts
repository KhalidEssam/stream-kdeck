import { getPlatformConfigInt } from './platform-config';
import { sql } from './db';

export interface AdminStats {
  totalLicenses: number;
  activeLicenses: number;
  activeSubscriptions: number;
  estimatedRevenueCents: number;
  recentLicenses: AdminLicenseRow[];
  recentSubscriptions: AdminSubscriptionRow[];
}

export interface AdminLicenseRow {
  id: string;
  userId: string;
  email: string | null;
  status: string;
  planId: string;
  monthlyAiCredits: number;
  creditsUsed: number;
  deviceName: string | null;
  paymobOrderId: string | null;
  createdAt: string;
}

export interface AdminSubscriptionRow {
  id: string;
  userId: string;
  email: string | null;
  status: string;
  plan: string;
  creditsRemaining: number;
  paymobSubscriptionId: string | null;
  paymobOrderId: string | null;
  currentPeriodEnd: string | null;
  createdAt: string;
}

export interface AdminUserRow {
  id: string;
  email: string | null;
  role: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

export async function getAdminStats(): Promise<AdminStats> {
  const [licenses, subscriptions, licensePrice, monthlyPrice] = await Promise.all([
    listLicenses(),
    listSubscriptions(),
    getPlatformConfigInt('license_amount_cents'),
    getPlatformConfigInt('ai_pro_monthly_amount_cents'),
  ]);

  const activeSubscriptions = subscriptions.filter((row) => row.status === 'active').length;
  return {
    totalLicenses: licenses.length,
    activeLicenses: licenses.filter((row) => row.status === 'active').length,
    activeSubscriptions,
    estimatedRevenueCents: licenses.length * licensePrice + activeSubscriptions * monthlyPrice,
    recentLicenses: licenses.slice(0, 6),
    recentSubscriptions: subscriptions.slice(0, 6),
  };
}

export async function listLicenses(): Promise<AdminLicenseRow[]> {
  const [data, users] = await Promise.all([
    sql`SELECT * FROM kdeck.licenses ORDER BY created_at DESC LIMIT 200`, listAuthUsersMap(),
  ]);

  return (data ?? []).map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    email: users.get(String(row.user_id))?.email ?? null,
    status: String(row.status),
    planId: String(row.plan_id ?? 'desktop_license'),
    monthlyAiCredits: Number(row.monthly_ai_credits) || 0,
    creditsUsed: Number(row.credits_used) || 0,
    deviceName: typeof row.device_name === 'string' ? row.device_name : null,
    paymobOrderId: typeof row.paymob_order_id === 'string' ? row.paymob_order_id : null,
    createdAt: String(row.created_at),
  }));
}

export async function getLicense(id: string): Promise<AdminLicenseRow | null> {
  const rows = await listLicenses();
  return rows.find((row) => row.id === id) ?? null;
}

export async function listSubscriptions(): Promise<AdminSubscriptionRow[]> {
  const [data, users] = await Promise.all([
    sql`SELECT * FROM kdeck.subscriptions ORDER BY created_at DESC LIMIT 200`, listAuthUsersMap(),
  ]);

  return (data ?? []).map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    email: users.get(String(row.user_id))?.email ?? null,
    status: String(row.status),
    plan: String(row.plan),
    creditsRemaining: Number(row.credits_remaining) || 0,
    paymobSubscriptionId: typeof row.paymob_subscription_id === 'string' ? row.paymob_subscription_id : null,
    paymobOrderId: typeof row.paymob_order_id === 'string' ? row.paymob_order_id : null,
    currentPeriodEnd: typeof row.current_period_end === 'string' ? row.current_period_end : null,
    createdAt: String(row.created_at),
  }));
}

export async function listUsers(): Promise<AdminUserRow[]> {
  const users = Array.from((await listAuthUsersMap()).values());
  return users.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function getUser(id: string): Promise<AdminUserRow | null> {
  return (await listAuthUsersMap()).get(id) ?? null;
}

async function listAuthUsersMap(): Promise<Map<string, AdminUserRow>> {
  const users = await sql<AdminUserRow>`SELECT id,email,role,created_at AS "createdAt",
    last_sign_in_at AS "lastSignInAt" FROM kdeck.identities WHERE deleted_at IS NULL`;
  return new Map(users.map(user => [user.id, user]));
}
