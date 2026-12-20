import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { sql } from '../db';
import { getOptionalEnv } from '../env';

export const googleNonceCookie = 'kdeck-google-nonce';
export const googleClientId = () => getOptionalEnv('GOOGLE_WEB_CLIENT_ID')?.trim();

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export async function verifyGoogleToken(credential: string, nonce: string | null) {
  const audience = googleClientId();
  if (!audience || !credential || credential.length > 8192) return null;
  if (nonce !== null && !/^[\w-]{43}$/.test(nonce)) return null;
  try {
    const { payload } = await jwtVerify(credential, keys, {
      algorithms: ['RS256'],
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience,
      requiredClaims: ['sub', 'iat', 'exp', 'email'],
      maxTokenAge: nonce === null ? '1h' : '10m',
      clockTolerance: 5,
    });
    // Browser credentials are bound to the login page. The native SDK
    // returns an ID token for the server client ID without a browser nonce.
    if (nonce === null ? payload.nonce !== undefined : payload.nonce !== nonce) return null;
    if (
      payload.aud !== audience ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      payload.sub.length > 255
    )
      return null;
    if (typeof payload.email !== 'string' || payload.email_verified !== true) return null;
    const email = payload.email.trim().toLowerCase();
    if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
    // Google may have verified an external mailbox long before this login.
    if (!email.endsWith('@gmail.com') && !(typeof payload.hd === 'string' && payload.hd.trim())) return null;
    return { email, subject: 'google:' + payload.sub };
  } catch (error) {
    if (error instanceof errors.JWKSTimeout) throw error;
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

export async function googleAccount({ email, subject }: { email: string; subject: string }) {
  // Match the existing identity once, then require the same immutable Google
  // subject. The unique index also prevents linking a subject to two accounts.
  try {
    const [user] = await sql<{ id: string; ready: boolean }>`
      UPDATE kdeck.accounts a SET auth_subject=${subject}
      FROM kdeck.identities i
      WHERE i.id=a.id AND i.email=${email} AND i.deleted_at IS NULL
        AND (a.auth_subject IS NULL OR a.auth_subject=${subject})
      RETURNING a.id, i.password_hash IS NOT NULL AS ready`;
    return user ?? null;
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return null;
    throw error;
  }
}
