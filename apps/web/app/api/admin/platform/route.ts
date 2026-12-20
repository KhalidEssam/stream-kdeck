import { NextRequest } from 'next/server';
import { apiAuthErrorResponse, requireApiOwner } from '@/lib/auth/guards';
import {
  getPlatformConfigRows,
  isPlatformConfigKey,
  parseConfigInt,
  PlatformConfigKey,
} from '@/lib/platform-config';
import { sql } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireApiOwner();
    return Response.json({ rows: await getPlatformConfigRows() });
  } catch (err) {
    return apiAuthErrorResponse(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireApiOwner();
    const body = (await request.json()) as { values?: unknown };
    if (!isRecord(body.values)) {
      return Response.json({ error: 'INVALID_VALUES' }, { status: 400 });
    }

    const rows: Array<{ key: PlatformConfigKey; value: string }> = [];
    for (const [key, value] of Object.entries(body.values)) {
      if (!isPlatformConfigKey(key)) {
        return Response.json({ error: 'INVALID_CONFIG_KEY', key }, { status: 400 });
      }
      const stringValue = typeof value === 'string' ? value.trim() : String(value ?? '');
      parseConfigInt(key, stringValue, { allowZero: key === 'free_tier_credits' });
      rows.push({ key, value: stringValue });
    }

    if (rows.length) {
      await sql`INSERT INTO kdeck.platform_config(key,value)
        SELECT key,value FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS x(key text,value text)
        ON CONFLICT (key) DO UPDATE SET value=excluded.value`;
    }

    return Response.json({ rows: await getPlatformConfigRows() });
  } catch (err) {
    return apiAuthErrorResponse(err);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
