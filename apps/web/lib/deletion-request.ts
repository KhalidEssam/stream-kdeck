import { createHmac, randomInt } from 'node:crypto';
import { sql } from './db';
import { getEnv, getSiteUrl } from './env';
import { allowAttempt, type SessionUser } from './auth/store';

const response = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (error: string, status = 400) => response({ error }, status);
const proof = (email: string, code: string) =>
  createHmac('sha256', getEnv('KDECK_AUTH_SECRET')).update('deletion:' + email + ':' + code).digest('hex');

export function sameOrigin(request: Request) {
  return request.headers.get('origin') === new URL(getSiteUrl()).origin &&
    ['same-origin', 'none', null].includes(request.headers.get('sec-fetch-site'));
}

async function sendCode(email: string) {
  const code = randomInt(100000000).toString().padStart(8, '0');
  const rows = await sql`INSERT INTO kdeck.deletion_codes(user_id,proof,expires_at)
    SELECT id,${proof(email,code)},now()+interval '10 minutes' FROM kdeck.identities WHERE email=${email}
    ON CONFLICT (user_id) DO UPDATE SET proof=excluded.proof,expires_at=excluded.expires_at RETURNING user_id`;
  if (!rows.length) return;
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + getEnv('RESEND_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: getEnv('EMAIL_FROM'), to: email, subject: 'Confirm your KDeck account deletion',
      text: 'Your KDeck deletion code is ' + code + '. It expires in 10 minutes. Enter it only on the KDeck deletion page. ' +
        'Confirmation disables access and requests permanent deletion. Never share this code. Ignore this message if you did not request it.',
    }),
  });
  if (!sent.ok) throw new Error('Delivery failed');
}

export async function deletionRequest(request: Request, user: SessionUser | null) {
  if (!sameOrigin(request) || request.headers.has('authorization')) return fail('FORBIDDEN', 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return fail('INVALID_REQUEST');
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('INVALID_REQUEST');
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-vercel-forwarded-for')?.split(',')[0];
  if (ip && !await allowAttempt('delete-ip:' + ip, 60)) return fail('RATE_LIMITED', 429);
  if (request.method === 'POST' && data.action === 'status') {
    if (typeof data.receipt !== 'string' || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(data.receipt))
      return fail('INVALID_RECEIPT');
    const [job] = await sql`SELECT completed_at IS NOT NULL AS complete,issue,manual_disconnect AS manual
      FROM kdeck.deletions WHERE receipt=${data.receipt}
      AND (completed_at IS NULL OR completed_at>now()-interval '90 days')`;
    return job ? response(job) : fail('RECEIPT_NOT_FOUND', 404);
  }
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>320 ||
      Object.keys(data).some(key => !['action','email','code','confirmed'].includes(key))) return fail('INVALID_REQUEST');
  if (user && (!['account','google'].includes(user.scope) || user.email !== email)) return fail('WRONG_ACCOUNT', 403);
  if (request.method === 'POST' && data.action === 'code') {
    if (!await allowAttempt('delete-send:' + email, 4)) return fail('RATE_LIMITED', 429);
    // The public response must not reveal which emails have accounts.
    try { await sendCode(email); } catch { console.error('[deletion] Code delivery unavailable'); }
    return response({ accepted: true }, 202);
  }
  if (request.method !== 'DELETE' || data.confirmed !== true || typeof data.code !== 'string' ||
      !/^\d{8}$/.test(data.code)) return fail('CONFIRMATION_REQUIRED');
  if (!await allowAttempt('delete-check:' + email, 6)) return fail('RATE_LIMITED', 429);
  const [row] = await sql`SELECT kdeck.request_deletion(${proof(email,data.code)},${user?.sub ?? null}) AS receipt`;
  return row?.receipt ? response({ receipt: row.receipt }, 202) : fail('INVALID_CODE', 401);
}
