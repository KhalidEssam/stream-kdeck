import { apiAuthErrorResponse, requireApiSession } from '@/lib/auth/guards';
import { isId } from '@/lib/id';
import { getDesktopLicense } from '@/lib/dashboard-data';
import { sendLicenseEmail } from '@/lib/mail';
import { getPlanConfig } from '@/lib/plans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await requireApiSession();
    const { sub, email } = session.user;
    const id = new URL(request.url).searchParams.get('license');
    if (id !== null && !isId(id)) return Response.json({ error: 'INVALID_ID' }, { status: 400 });
    const { license, licenseKey } = await getDesktopLicense(sub, email, id);
    if (!licenseKey || !email || !license) {
      return Response.json({ message: 'Key unavailable. Contact support for help.' }, { status: 404 });
    }
    const plan = await getPlanConfig(license.planId);
    await sendLicenseEmail({ to: email, licenseKey, planName: plan.name });
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof Error) console.error('[web] Resend license key failed');
    return apiAuthErrorResponse(err);
  }
}
