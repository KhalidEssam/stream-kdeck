import { sql } from './db';
import { allowAttempt, createSession, digest, readSession, type SessionUser } from './auth/store';
import { failure } from './auth/handlers';
import { releaseFeatures } from '../../../packages/shared/src/release-policy';

export function claims(user: SessionUser) {
  return {
    sub: user.sub,
    licensed: user.licensed,
    ai_pro: user.aiPro,
    credits_remaining: user.creditsRemaining,
    credit_quota: user.creditQuota,
  };
}

export async function activate(body: Record<string, unknown>, ip: string) {
  const { key, deviceFingerprint: device, deviceName: name } = body;
  if (
    typeof key !== 'string' ||
    !key.trim() ||
    key.length > 256 ||
    typeof device !== 'string' ||
    !device.trim() ||
    device.length > 256 ||
    (name != null && (typeof name !== 'string' || name.length > 256))
  )
    return failure('INVALID_KEY');
  if (!(await allowAttempt('activate:' + ip, 60))) return failure('RATE_LIMITED', 429);
  const keyHash = digest(key.toLowerCase().trim());
  const [license] = await sql`UPDATE kdeck.licenses l SET status='active',device_fingerprint=${device},
    device_name=${name}, activated_at=coalesce(activated_at,now()),
    credits_reset_at=coalesce(credits_reset_at,date_trunc('month',now())+interval '1 month')
    FROM kdeck.identities i WHERE i.id=l.user_id AND i.deleted_at IS NULL AND l.key_hash=${keyHash}
      AND (l.status='unused' OR (l.status='active' AND l.device_fingerprint=${device}))
    RETURNING l.user_id,l.id`;
  if (!license) {
    const [row] = await sql`SELECT status FROM kdeck.licenses WHERE key_hash=${keyHash}`;
    if (!row) return failure('INVALID_KEY');
    return row.status === 'revoked' ? failure('REVOKED', 403) : failure('DEVICE_MISMATCH', 409);
  }
  const { token } = await createSession(license.user_id, 'device', { license: license.id, id: device });
  const user = await readSession(token);
  if (!user) return failure('REVOKED', 403);
  return Response.json({ token, claims: claims(user) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function deviceAction(action: string, user: SessionUser, body: Record<string, unknown>) {
  const { sub, deviceId } = user;
  if (action === 'session') return Response.json({ claims: claims(user) });
  if (action === 'installed') {
    const rows = await sql`SELECT i.plugin_id FROM kdeck.user_plugin_installs i
      JOIN kdeck.integration_plugins p ON p.id=i.plugin_id
      WHERE i.user_id=${sub} AND i.status='installed' AND i.deleted_at IS NULL
        AND (${releaseFeatures.obs} OR (p.slug<>'obs' AND p.connector_type IS DISTINCT FROM 'local-websocket'))`;
    return Response.json(rows.map((row) => row.plugin_id));
  }
  const plugin = body.pluginId;
  if (typeof plugin !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(plugin)) {
    return failure('INVALID_PLUGIN');
  }
  if (action === 'install' || action === 'uninstall') {
    const install = action === 'install';
    const result = await sql`INSERT INTO kdeck.user_plugin_installs(user_id,plugin_id,status,deleted_at)
      SELECT ${sub},id,${install ? 'installed' : 'uninstalled'},${install ? null : new Date()}
      FROM kdeck.integration_plugins WHERE id=${plugin} AND (status='published' OR NOT ${install})
        AND (NOT ${install} OR ${releaseFeatures.obs} OR (slug<>'obs' AND connector_type IS DISTINCT FROM 'local-websocket'))
      ON CONFLICT (user_id,plugin_id) DO UPDATE SET status=excluded.status,deleted_at=excluded.deleted_at,
        updated_at=now() RETURNING plugin_id`;
    return result.length ? Response.json({ success: true }) : failure('INVALID_PLUGIN');
  }
  if (action === 'connection') {
    const [row] = await sql`SELECT metadata FROM kdeck.user_device_connections
      WHERE user_id=${sub} AND device_id=${deviceId} AND plugin_id=${plugin} AND status='connected'`;
    return Response.json(row?.metadata ?? null);
  }
  if (action === 'connect' || action === 'disconnect') {
    const metadata = action === 'connect' ? body.metadata : {};
    if (
      !metadata ||
      typeof metadata !== 'object' ||
      Array.isArray(metadata) ||
      JSON.stringify(metadata).length > 32768
    )
      return failure('INVALID_METADATA');
    await sql`INSERT INTO kdeck.user_device_connections (user_id,device_id,plugin_id,status,metadata)
      VALUES (${sub},${deviceId},${plugin},${action === 'connect' ? 'connected' : 'not_configured'},${metadata})
      ON CONFLICT (user_id,device_id,plugin_id) DO UPDATE SET status=excluded.status,metadata=excluded.metadata,updated_at=now()`;
    return Response.json({ success: true });
  }
  return failure('UNKNOWN_ACTION', 404);
}
