import { Suspense } from 'react';
import { NavbarWrapper } from './components/navbar-wrapper';
import { Footer } from './components/footer';
import { LandingClient } from './landing-client';
import { NoLicenseBanner } from './components/no-license-banner';
import { getCurrentSession } from '@/lib/auth/session';
import { getUserLicenseByUserId } from '@/lib/licenses';
import { getEnv } from '@/lib/env';
import { getPlanConfigs, PlanConfig } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [plans, session] = await Promise.all([getPlanConfigs(), getCurrentSession()]);
  const hasLicense = session ? !!(await getUserLicenseByUserId(session.user.sub)) : false;
  const currency = getEnv('PAYMOB_CURRENCY', 'USD');

  return (
    <>
      <NavbarWrapper />
      <div className="public-layout-body">
        <Suspense>
          <NoLicenseBanner />
        </Suspense>
        <LandingClient
          hasLicense={hasLicense}
          plans={toPurchaseOptions(plans, currency)}
          currentUserEmail={session?.user.email ?? null}
        />
        <Footer />
      </div>
    </>
  );
}

function toPurchaseOptions(plans: PlanConfig[], currency: string) {
  const desktopPlan = plans.find((p) => p.id === 'desktop_license');
  return plans.map((plan) => {
    const suffix = plan.id === 'ai_pro_monthly' ? '/mo' : plan.id === 'ai_pro_yearly' ? '/yr' : '';
    const combinedAmountCents = plan.includesAiPro && desktopPlan
      ? desktopPlan.amountCents + plan.amountCents
      : undefined;
    return {
      id: plan.id,
      price:         formatPrice(plan.amountCents, currency) + suffix,
      combinedPrice: combinedAmountCents !== undefined
                       ? formatPrice(combinedAmountCents, currency)
                       : undefined,
      credits: plan.monthlyAiCredits,
    };
  });
}

function formatPrice(amountCents: number, currency: string): string {
  return new Intl.NumberFormat('en', {
    style:               'currency',
    currency,
    maximumFractionDigits: amountCents % 100 === 0 ? 0 : 2,
  }).format(amountCents / 100);
}
