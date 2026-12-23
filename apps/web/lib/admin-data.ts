import { sql } from './db';
import { isId } from './id';

export const pageSize = 25;


export type Search = { q: string; filter: string; page: number };
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export const filters = {
  users: ['customer', 'staff'],
  licenses: ['pending', 'active', 'unused', 'revoked'],
  subscriptions: ['active', 'past_due', 'cancelled'],
} as const;

export function parseSearch(params: Awaited<SearchParams>, section: keyof typeof filters): Search {
  const { q, filter, page } = params;
  return {
    q: typeof q === 'string' ? q.trim().replace(/^#(?=\d)/, '').slice(0, 320) : '',
    filter: filters[section].find(value => filter === value) ?? '',
    page: typeof page === 'string' && /^[1-9]\d{0,7}$/.test(page) ? Number(page) : 1,
  };
}

interface Identity {
  id: string;
  email: string;
  role: string | null;
  createdAt: string;
  lastSignInAt: string | null;
}

export interface AdminUserRow extends Identity {
  licenses: number;
  active: number;
  pending: number;
}

interface RecordRow {
  id: string;
  userId: string;
  email: string;
  status: string;
  paymobOrderId: string | null;
  createdAt: string;
}

export interface AdminLicenseRow extends RecordRow {
  planId: string;
  monthlyAiCredits: number;
  creditsUsed: number;
  deviceName: string | null;
  activatedAt: string | null;
  pending: string | null;
}

export interface AdminSubscriptionRow extends RecordRow {
  plan: string;
  creditsRemaining: number;
  paymobSubscriptionId: string | null;
  currentPeriodEnd: string | null;
}

export interface AdminStats {
  totalCustomers: number;
  totalLicenses: number;
  activeLicenses: number;
  unusedLicenses: number;
  revokedLicenses: number;
  activeSubscriptions: number;
  overdueSubscriptions: number;
  pendingTransfers: number;
}

export async function getAdminStats() {
  // Count each entity separately so multiple subscriptions cannot inflate license totals.
  const [counts, recentLicenses, recentSubscriptions] = await Promise.all([
    sql<AdminStats>`WITH accounts AS (
        SELECT id,role FROM kdeck.identities WHERE deleted_at IS NULL
      ), seats AS (
        SELECT l.id,l.status FROM kdeck.licenses l JOIN accounts a ON a.id=l.user_id
      )
      SELECT (SELECT count(*)::int FROM accounts WHERE role IS NULL) AS "totalCustomers",
        (SELECT count(*)::int FROM seats) AS "totalLicenses",
        (SELECT count(*)::int FROM seats WHERE status='active') AS "activeLicenses",
        (SELECT count(*)::int FROM seats WHERE status='unused') AS "unusedLicenses",
        (SELECT count(*)::int FROM seats WHERE status='revoked') AS "revokedLicenses",
        (SELECT count(*)::int FROM kdeck.license_transfers t JOIN seats l ON l.id=t.license_id
          WHERE t.status='pending' AND l.status='active') AS "pendingTransfers",
        count(*) FILTER (WHERE s.status='active')::int AS "activeSubscriptions",
        count(*) FILTER (WHERE s.status='past_due')::int AS "overdueSubscriptions"
      FROM kdeck.subscriptions s JOIN accounts a ON a.id=s.user_id`,
    listLicenses(undefined, { limit: 6 }),
    listSubscriptions(undefined, { limit: 6 }),
  ]);
  return { ...counts[0], recentLicenses, recentSubscriptions };
}

const all: Search = { q: '', filter: '', page: 1 };
type Counted<T> = T & { matches: number };
type Scope = { userId?: string; id?: string; limit?: number };

export async function listUsers({ q, filter, page } = all) {
  return sql<Counted<AdminUserRow>>`WITH matches AS (
    SELECT i.id, i.email, i.role, i.created_at AS "createdAt", i.last_sign_in_at AS "lastSignInAt",
      count(*) OVER()::int AS matches
    FROM kdeck.identities i WHERE i.deleted_at IS NULL
      AND (${filter}='' OR (${filter}='customer' AND i.role IS NULL) OR (${filter}='staff' AND i.role IS NOT NULL))
      AND (${q}='' OR strpos(lower(i.email),lower(${q}))>0 OR i.id::text=lower(${q})
        OR EXISTS (SELECT FROM kdeck.licenses l WHERE l.user_id=i.id AND
          (l.id::text=lower(${q}) OR strpos(lower(l.paymob_order_id),lower(${q}))>0 OR strpos(lower(l.device_name),lower(${q}))>0))
        OR EXISTS (SELECT FROM kdeck.subscriptions s WHERE s.user_id=i.id AND
          (strpos(lower(s.paymob_order_id),lower(${q}))>0 OR strpos(lower(s.paymob_subscription_id),lower(${q}))>0)))
    ORDER BY i.created_at DESC,i.id LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}
  )
  SELECT m.*, summary.* FROM matches m CROSS JOIN LATERAL (
    SELECT count(*)::int AS licenses, count(*) FILTER (WHERE l.status='active')::int AS active,
      count(t.id) FILTER (WHERE l.status='active')::int AS pending
    FROM kdeck.licenses l LEFT JOIN kdeck.license_transfers t ON t.license_id=l.id AND t.status='pending'
    WHERE l.user_id=m.id
  ) summary ORDER BY m."createdAt" DESC,m.id`;
}

export async function listLicenses({ q, filter, page } = all, scope: Scope = {}) {
  const { userId = null, id = null, limit = userId ? null : pageSize } = scope;
  return sql<Counted<AdminLicenseRow>>`
    SELECT l.id,l.user_id AS "userId",i.email,l.status,l.plan_id AS "planId",
      l.monthly_ai_credits AS "monthlyAiCredits",l.credits_used AS "creditsUsed",l.device_name AS "deviceName",
      l.activated_at AS "activatedAt", l.paymob_order_id AS "paymobOrderId",l.created_at AS "createdAt",
      t.requested_at AS pending, count(*) OVER()::int AS matches
    FROM kdeck.licenses l JOIN kdeck.identities i ON i.id=l.user_id AND i.deleted_at IS NULL
    LEFT JOIN kdeck.license_transfers t ON t.license_id=l.id AND t.status='pending' AND l.status='active'
    WHERE (${userId}::uuid IS NULL OR l.user_id=${userId}) AND (${id}::uuid IS NULL OR l.id=${id})
      AND (${filter}='' OR l.status=${filter} OR (${filter}='pending' AND t.id IS NOT NULL))
      AND (${q}='' OR strpos(lower(i.email),lower(${q}))>0 OR l.id::text=lower(${q}) OR l.user_id::text=lower(${q})
        OR strpos(lower(l.paymob_order_id),lower(${q}))>0 OR strpos(lower(l.device_name),lower(${q}))>0)
    ORDER BY CASE WHEN ${filter}='pending' THEN t.requested_at END, l.created_at DESC,l.id
    LIMIT ${limit} OFFSET ${(page-1)*pageSize}`;
}

export async function listSubscriptions({ q, filter, page } = all, scope: Scope = {}) {
  const { userId = null, limit = userId ? null : pageSize } = scope;
  return sql<Counted<AdminSubscriptionRow>>`
    SELECT s.id,s.user_id AS "userId",i.email,s.status,s.plan,s.credits_remaining AS "creditsRemaining",
      s.paymob_subscription_id AS "paymobSubscriptionId",s.paymob_order_id AS "paymobOrderId",
      s.current_period_end AS "currentPeriodEnd",s.created_at AS "createdAt",count(*) OVER()::int AS matches
    FROM kdeck.subscriptions s JOIN kdeck.identities i ON i.id=s.user_id AND i.deleted_at IS NULL
    WHERE (${userId}::uuid IS NULL OR s.user_id=${userId}) AND (${filter}='' OR s.status=${filter})
      AND (${q}='' OR strpos(lower(i.email),lower(${q}))>0 OR s.user_id::text=lower(${q})
        OR strpos(lower(s.paymob_order_id),lower(${q}))>0 OR strpos(lower(s.paymob_subscription_id),lower(${q}))>0)
    ORDER BY s.created_at DESC,s.id LIMIT ${limit} OFFSET ${(page-1)*pageSize}`;
}

export async function getLicense(id: string) {
  if (!isId(id)) return null;
  return (await listLicenses(undefined, { id }))[0] ?? null;
}

export async function getUser(id: string) {
  if (!isId(id)) return null;
  const [account] = await sql<Identity>`SELECT id,email,role,created_at AS "createdAt",
    last_sign_in_at AS "lastSignInAt" FROM kdeck.identities WHERE id=${id} AND deleted_at IS NULL`;
  if (!account) return null;
  const [licenses, subscriptions] = await Promise.all([
    listLicenses(undefined, { userId: id }), listSubscriptions(undefined, { userId: id }),
  ]);
  return { ...account, licenses, subscriptions };
}
