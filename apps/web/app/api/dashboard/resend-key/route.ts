import { apiAuthErrorResponse, requireApiSession } from '@/lib/auth/guards';
import { getDesktopLicense } from '@/lib/dashboard-data';
import { sendLicenseEmail } from '@/lib/mail';
import { getPlanConfig } from '@/lib/plans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const session = await requireApiSession();
    const { sub, email } = session.user;
    const { license, licenseKey } = await getDesktopLicense(sub, email);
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
