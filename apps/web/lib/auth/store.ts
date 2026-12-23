import { createHash, randomBytes, randomInt, createHmac } from 'node:crypto';
import { compare, hash, truncates } from 'bcryptjs';
import { sql } from '../db';
import { getEnv, getSiteUrl } from '../env';

export type StaffRole = 'admin' | 'owner';
type Scope = 'account' | 'google' | 'staff' | 'device' | 'support';
type Purpose = 'link' | 'code' | 'staff' | 'support';
export interface SessionUser {
  sub: string;
  email: string;
  role: StaffRole | null;
  /** Navigation only. Staff authorization requires the verified session role. */
  showAdminLink: boolean;
  scope: Scope;
  deviceId: string | null;
  passwordSet: boolean;
  licensed: boolean;
  aiPro: boolean;
  creditsRemaining: number;
  creditQuota: number;
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');
const challengeHash = (purpose: Purpose, value: string) =>
  createHmac('sha256', getEnv('KDECK_AUTH_SECRET'))
    .update(purpose + ':' + value)
    .digest('hex');

export async function allowAttempt(key: string, limit: number) {
  const [result] = await sql`
    INSERT INTO kdeck.attempts AS a VALUES (${digest(key)},1,now()+interval '10 minutes')
    ON CONFLICT (key) DO UPDATE SET
      attempts=CASE WHEN a.expires_at<=now() THEN 1 ELSE a.attempts+1 END,
      expires_at=CASE WHEN a.expires_at<=now() THEN excluded.expires_at ELSE a.expires_at END
    RETURNING attempts`;
  return result.attempts <= limit;
}

export async function createSession(id: string, scope: Scope, device?: { license: string; id: string }) {
  const token = randomToken();
  const ttl = scope === 'support' ? 900 : scope === 'staff' ? 28800 : 2592000;
  const rows = await sql`WITH signed AS (
    UPDATE kdeck.identities SET last_sign_in_at=now()
    WHERE id=${id} AND deleted_at IS NULL RETURNING id
  ) INSERT INTO kdeck.sessions(digest,user_id,scope,license_id,device_id,expires_at)
    SELECT ${digest(token)},id,${scope},${device?.license},${device?.id},now()+${ttl}*interval '1 second'
    FROM signed RETURNING user_id`;
  if (!rows.length) throw new Error('Inactive account');
  return { token, ttl };
}

export async function readSession(token: string): Promise<SessionUser | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [user] = await sql<SessionUser>`
    SELECT i.id AS sub,i.email,s.scope,s.device_id AS "deviceId",i.password_hash IS NOT NULL AS "passwordSet",
      CASE WHEN s.scope='staff' THEN i.role END AS role,
      (s.scope IN ('account','google','staff') AND coalesce(i.role IN ('admin','owner'),false)) AS "showAdminLink",
      l.id IS NOT NULL AS licensed, p.id IS NOT NULL AS "aiPro",
      greatest(0,coalesce(p.credits_remaining,q.desktop-l.credits_used,0)) AS "creditsRemaining",
      CASE WHEN p.id IS NOT NULL THEN q.pro WHEN l.id IS NOT NULL THEN q.desktop ELSE 0 END AS "creditQuota"
    FROM kdeck.sessions s JOIN kdeck.identities i ON i.id=s.user_id
    LEFT JOIN LATERAL (SELECT id,credits_used FROM kdeck.licenses
      WHERE user_id=i.id AND status='active'
        AND (s.scope<>'device' OR (id=s.license_id AND device_fingerprint=s.device_id))
      ORDER BY created_at DESC,id LIMIT 1) l ON true
    LEFT JOIN LATERAL (SELECT id,credits_remaining FROM kdeck.subscriptions
      WHERE user_id=i.id AND status='active' ORDER BY created_at DESC,id LIMIT 1) p ON true
    CROSS JOIN (SELECT
      coalesce(max(value::int) FILTER (WHERE key='desktop_monthly_ai_credits'),50) desktop,
      coalesce(max(value::int) FILTER (WHERE key='ai_pro_monthly_credits'),500) pro
      FROM kdeck.platform_config) q
    WHERE s.digest=${digest(token)} AND s.expires_at>now() AND i.deleted_at IS NULL
      AND (s.scope<>'device' OR l.id IS NOT NULL)`;
  return user ?? null;
}

export async function revoke(token: string) {
  await sql`DELETE FROM kdeck.sessions WHERE digest=${digest(token)}`;
}

export async function passwordLogin(email: string, password: string, checkout = false) {
  if (!password || truncates(password) || !(await allowAttempt('password:' + email, 10))) return null;
  const [user] = await sql`SELECT id,role,password_hash FROM kdeck.identities
    WHERE email=${email} AND deleted_at IS NULL`;
  if (!user && checkout && password.length >= 8) {
    // A unique email conflict rolls back the whole statement. Never set a
    // password on a previously imported account through checkout.
    const [created] = await sql`WITH account AS (
      INSERT INTO kdeck.accounts(id) VALUES (gen_random_uuid()) RETURNING id)
      INSERT INTO kdeck.identities(id,email,password_hash)
      SELECT id,${email},${await hash(password, 12)} FROM account RETURNING id,role`;
    return created;
  }
  if (!user?.password_hash || !(await compare(password, user.password_hash))) return null;
  return { id: user.id, role: user.role };
}

export async function setPassword(token: string, password: string) {
  if (password.length < 8 || truncates(password)) return false;
  const session = await readSession(token);
  if (!session || !['account', 'staff'].includes(session.scope)) return false;
  const key = digest(token);
  const result = await sql`WITH changed AS (
    UPDATE kdeck.identities SET password_hash=${await hash(password, 12)}
    WHERE id=${session.sub} AND deleted_at IS NULL
      AND EXISTS (SELECT FROM kdeck.sessions WHERE digest=${key} AND expires_at>now())
    RETURNING id
  ), purge AS (DELETE FROM kdeck.challenges WHERE user_id IN (SELECT id FROM changed)),
  revoked AS (DELETE FROM kdeck.sessions WHERE user_id IN (SELECT id FROM changed)
    AND scope<>'device' AND digest<>${key})
  SELECT id FROM changed`;
  return !!result.length;
}

export async function issueChallenge(id: string, purpose: Purpose) {
  const isCode = purpose === 'code' || purpose === 'staff';
  const value = isCode ? randomInt(100000000).toString().padStart(8, '0') : randomToken();
  const key = challengeHash(purpose, isCode ? id + ':' + value : value);
  await sql`INSERT INTO kdeck.challenges VALUES (${id},${purpose},${key},now()+interval '10 minutes')
    ON CONFLICT (user_id,purpose) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at`;
  return value;
}

export async function sendSignIn(email: string, purpose: Exclude<Purpose, 'support'>) {
  if (!(await allowAttempt('send:' + email, 4))) throw new Error('Sign-in rate limit reached');
  const [user] = await sql`SELECT id,role FROM kdeck.identities WHERE email=${email} AND deleted_at IS NULL`;
  if (!user || (purpose === 'staff' && !user.role)) return;
  const value = await issueChallenge(user.id, purpose);
  const text =
    purpose === 'link'
      ? 'Sign in to KDeck at ' + getSiteUrl() + '/login/confirm#token=' + value
      : 'Your KDeck sign-in code is ' + value;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + getEnv('RESEND_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: getEnv('EMAIL_FROM'),
      to: email,
      subject: 'Sign in to KDeck',
      text: text + '\n\nThis expires in 10 minutes. If you did not request it, ignore this email.',
    }),
  });
  if (!response.ok) throw new Error('Email delivery failed');
}

export async function consumeChallenge(purpose: Purpose, value: string, email?: string) {
  let input = value;
  if (purpose === 'staff' || purpose === 'code') {
    if (!email || !/^\d{8}$/.test(value) || !(await allowAttempt('check:' + purpose + email, 6))) return null;
    const [user] = await sql`SELECT id FROM kdeck.identities WHERE email=${email}`;
    if (!user) return null;
    input = user.id + ':' + value;
  }
  const [row] = await sql`DELETE FROM kdeck.challenges c USING kdeck.identities i
    WHERE c.user_id=i.id AND i.deleted_at IS NULL AND c.expires_at>now()
      AND c.purpose=${purpose} AND c.digest=${challengeHash(purpose, input)}
      AND (${purpose}::text<>'staff' OR i.role IS NOT NULL)
      AND (${purpose}::text<>'support' OR i.role IS NULL)
    RETURNING i.id, i.password_hash IS NOT NULL AS ready`;
  return row ?? null;
}
