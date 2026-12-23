import { sql } from './db';
import { deriveLicenseKey, hashLicenseKey } from './licenses';
import type { SessionUser } from './auth/store';

export const reasons = {
  replacement: 'Replacing a computer',
  reinstall: 'Reinstalled Windows',
  lost: 'Lost or damaged computer',
};

export interface Transfer {
  id: string;
  licenseId: string;
  reason: keyof typeof reasons;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  requestedAt: string;
  resolvedAt: string | null;
  reviewer: string | null;
}

export function transferHistory(licenseId: string) {
  return sql<Transfer>`SELECT t.id,t.license_id AS "licenseId",t.reason,t.status,
      t.requested_at AS "requestedAt",t.resolved_at AS "resolvedAt",i.email AS reviewer
    FROM kdeck.license_transfers t LEFT JOIN kdeck.identities i ON i.id=t.reviewed_by AND i.deleted_at IS NULL
    WHERE t.license_id=${licenseId} ORDER BY t.requested_at DESC,t.id DESC`;
}

export async function requestTransfer(user: SessionUser, licenseId: string, reason: string) {
  if (!['account','google'].includes(user.scope) || !Object.hasOwn(reasons,reason)) return false;
  const rows = await sql`INSERT INTO kdeck.license_transfers(license_id,reason)
    SELECT l.id,${reason} FROM kdeck.licenses l JOIN kdeck.identities i ON i.id=l.user_id
    WHERE l.id=${licenseId} AND l.user_id=${user.sub} AND l.status='active'
      AND l.device_fingerprint IS NOT NULL AND l.paymob_order_id IS NOT NULL AND i.deleted_at IS NULL
    FOR UPDATE OF l ON CONFLICT DO NOTHING RETURNING id`;
  return rows.length === 1;
}

export async function cancelTransfer(user: SessionUser, licenseId: string, requestId: string) {
  if (!['account','google'].includes(user.scope)) return false;
  const rows = await sql`UPDATE kdeck.license_transfers t SET status='cancelled',resolved_at=now()
    FROM kdeck.licenses l WHERE t.id=${requestId} AND t.status='pending' AND l.id=t.license_id
      AND l.id=${licenseId} AND l.user_id=${user.sub} RETURNING t.id`;
  return rows.length === 1;
}

export async function reviewTransfer(staff: SessionUser, licenseId: string, requestId: string, decision: 'approve' | 'decline') {
  if (staff.scope !== 'staff' || !staff.role) return false;
  const [row] = await sql`SELECT l.user_id,l.paymob_order_id,l.plan_id,i.email FROM kdeck.licenses l
    JOIN kdeck.identities i ON i.id=l.user_id AND i.deleted_at IS NULL
    JOIN kdeck.license_transfers t ON t.license_id=l.id AND t.status='pending'
    WHERE t.id=${requestId} AND l.id=${licenseId} AND l.status='active' AND l.user_id<>${staff.sub}`;
  if (!row?.paymob_order_id) return false;
  const approve = decision === 'approve';
  // The agent retries stored keys. Rotate the key and retire only this license's
  // device sessions in the same statement as the decision, including over Neon HTTP.
  const hash = approve ? hashLicenseKey(deriveLicenseKey({
    paymobOrderId: row.paymob_order_id, email: row.email, plan: row.plan_id,
  }, requestId)) : null;
  const rows = await sql`WITH eligible AS (
    SELECT l.id FROM kdeck.licenses l JOIN kdeck.identities i ON i.id=l.user_id
    WHERE l.id=${licenseId} AND l.user_id=${row.user_id} AND i.deleted_at IS NULL AND i.email=${row.email}
      AND l.status='active' AND l.paymob_order_id=${row.paymob_order_id} AND l.plan_id=${row.plan_id}
      AND EXISTS (SELECT FROM kdeck.identities WHERE id=${staff.sub} AND role IN ('owner','admin') AND deleted_at IS NULL)
    FOR UPDATE OF l
  ), decision AS (
    UPDATE kdeck.license_transfers t SET status=${approve ? 'approved' : 'declined'},
      reviewed_by=${staff.sub},resolved_at=clock_timestamp()
    FROM eligible e WHERE t.id=${requestId} AND t.license_id=e.id AND t.status='pending'
    RETURNING t.license_id,t.status
  ), released AS (
    UPDATE kdeck.licenses l SET status='unused',device_name=NULL,device_fingerprint=NULL,
      activated_at=NULL,key_hash=${hash}
    FROM decision d WHERE l.id=d.license_id AND d.status='approved' RETURNING l.id
  ), retired AS (
    DELETE FROM kdeck.sessions s USING released r WHERE s.scope='device' AND s.license_id=r.id
  ) SELECT license_id FROM decision`;
  return rows.length === 1;
}
