import { releaseFeatures } from '../../../packages/shared/src/release-policy';
import { Suspense } from 'react';
import { PublicLayout } from './components/public-layout';
import { LandingClient } from './landing-client';
import { NoLicenseBanner } from './components/no-license-banner';
import { getCurrentSession } from '@/lib/auth/session';
import { getUserLicenseByUserId } from '@/lib/licenses';
import { getEnv, paymentsPaused } from '@/lib/env';
import { windowsStoreUrl } from '@/lib/microsoft-store';
import { getPlanConfigs, PlanConfig } from '@/lib/plans';
import { pages, publicMetadata, site } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata = publicMetadata('/');

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', name: 'KDeck', url: site.href, inLanguage: 'en' },
    {
      '@type': 'SoftwareApplication',
      name: 'KDeck',
      url: site.href,
      description: pages['/'].description,
      image: new URL(pages['/'].image, site).href,
      operatingSystem: ['Windows', 'Android'],
      downloadUrl: windowsStoreUrl,
      applicationCategory: 'UtilitiesApplication',
    },
  ],
};

export default async function HomePage() {
  const [plans, session] = await Promise.all([paymentsPaused() ? [] : getPlanConfigs(), getCurrentSession()]);
  const hasLicense = session ? !!(await getUserLicenseByUserId(session.user.sub)) : false;
  const currency = getEnv('PAYMOB_CURRENCY', 'USD');

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <PublicLayout>
        <Suspense>
          <NoLicenseBanner />
        </Suspense>
        <LandingClient
          hasLicense={hasLicense}
          plans={toPurchaseOptions(plans, currency)}
          currentUserEmail={session?.user.email ?? null}
        />
      </PublicLayout>
    </>
  );
}

function toPurchaseOptions(plans: PlanConfig[], currency: string) {
  const desktopPlan = plans.find((p) => p.id === 'desktop_license');
  return plans.filter(plan => releaseFeatures.ai || plan.id === 'desktop_license').map((plan) => {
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
