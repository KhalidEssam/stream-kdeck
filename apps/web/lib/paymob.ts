import { sql } from './db';
import crypto from 'crypto';
import { getEnv, getOptionalEnv, getSiteUrl } from './env';
import { getPlanConfig, PlanId } from './plans';

export interface PaymobCheckoutSession {
  reference: string;
  clientSecret: string;
  checkoutUrl: string;
}

interface PaymobIntentionResponse {
  id?: string | number;
  client_secret?: string;
  clientSecret?: string;
  [key: string]: unknown;
}

export async function createPaymobCheckoutSession(input: {
  userId: string;
  plan: PlanId;
  email: string;
  /** Pass false when the user already owns a desktop license (upgrade flow). */
  bundleDesktopLicense?: boolean;
}): Promise<PaymobCheckoutSession> {
  const siteUrl = getSiteUrl();
  const plan = await getPlanConfig(input.plan);
  const reference = createReference(input.plan);
  const currency = getEnv('PAYMOB_CURRENCY', 'USD');
  const paymentMethods = getPaymentMethods();

  // bundleDesktopLicense is true only when the user does not yet own a license
  // (i.e. first-time purchase from the landing page). Existing users upgrading from
  // /dashboard/upgrade already paid for the desktop license and must not be charged again.
  const shouldBundle = plan.includesAiPro && (input.bundleDesktopLicense !== false);
  const desktopPlan = shouldBundle ? await getPlanConfig('desktop_license') : null;
  const totalAmount = shouldBundle
    ? (desktopPlan?.amountCents ?? 0) + plan.amountCents
    : plan.amountCents;

  const items = shouldBundle && desktopPlan
    ? [
        { name: desktopPlan.name, amount: desktopPlan.amountCents, description: desktopPlan.name, quantity: 1 },
        { name: plan.name, amount: plan.amountCents, description: plan.name, quantity: 1 },
      ]
    : [{ name: plan.name, amount: plan.amountCents, description: plan.name, quantity: 1 }];

  const payload = {
    amount: totalAmount,
    currency,
    payment_methods: paymentMethods,
    special_reference: reference,
    merchant_order_id: reference,
    notification_url: `${siteUrl}/api/paymob/webhook`,
    redirection_url: siteUrl + '/api/paymob/return',
    extras: {
      plan: input.plan,
      email: input.email,
      reference,
    },
    billing_data: {
      first_name: 'KDeck',
      last_name: 'Customer',
      email: input.email,
      phone_number: '+10000000000',
      apartment: 'NA',
      floor: 'NA',
      street: 'NA',
      building: 'NA',
      shipping_method: 'NA',
      postal_code: '00000',
      city: 'NA',
      country: 'NA',
      state: 'NA',
    },
    customer: {
      first_name: 'KDeck',
      last_name: 'Customer',
      email: input.email,
    },
    items,
  };

  const baseUrl = getEnv('PAYMOB_BASE_URL', 'https://accept.paymob.com').replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/v1/intention/`, {
    method: 'POST',
    headers: {
      Authorization: `${getEnv('PAYMOB_AUTH_SCHEME', 'Token')} ${getEnv('PAYMOB_SECRET_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const responseText = await response.text();
  const data = safeJsonParse<PaymobIntentionResponse>(responseText);
  if (!response.ok) {
    if (response.status === 404 && responseText.includes('Integration ID')) {
      throw new Error(
        'Invalid Paymob integration id. Set PAYMOB_CARD_INTEGRATION_ID in apps/web/.env.local to an enabled integration ID from Paymob Dashboard -> Developers -> Payment Integrations, using the same Paymob account/mode as PAYMOB_SECRET_KEY.',
      );
    }
    throw new Error(`Paymob intention failed (${response.status})`);
  }

  const clientSecret = data?.client_secret ?? data?.clientSecret;
  if (!clientSecret) {
    throw new Error('Paymob intention response did not include client_secret.');
  }

  const order = String(data?.intention_order_id ?? '');
  if (!/^\d+$/.test(order)) throw new Error('Paymob order unavailable');
  await sql`INSERT INTO kdeck.checkout_orders(order_id,user_id,plan,amount_cents,currency)
    VALUES (${order},${input.userId},${input.plan},${totalAmount},${currency})`;
  return {
    reference,
    clientSecret,
    checkoutUrl: buildCheckoutUrl(clientSecret),
  };
}

export function buildCheckoutUrl(clientSecret: string): string {
  const publicKey = getEnv('NEXT_PUBLIC_PAYMOB_PUBLIC_KEY');
  const template =
    getOptionalEnv('PAYMOB_CHECKOUT_URL_TEMPLATE') ??
    'https://accept.paymob.com/unifiedcheckout/?publicKey={publicKey}&clientSecret={clientSecret}';

  return template
    .replace('{publicKey}', encodeURIComponent(publicKey))
    .replace('{clientSecret}', encodeURIComponent(clientSecret));
}

function createReference(plan: PlanId): string {
  return `cs_${plan}_${crypto.randomUUID()}`;
}

function getPaymentMethods(): Array<number | string> {
  const raw = getEnv('PAYMOB_CARD_INTEGRATION_ID');
  if (raw.trim() === '123456' || raw.includes('your-paymob')) {
    throw new Error(
      'PAYMOB_CARD_INTEGRATION_ID is still a placeholder. Copy the card integration ID from Paymob Dashboard -> Developers -> Payment Integrations.',
    );
  }

  const values = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const numeric = Number.parseInt(part, 10);
      return String(numeric) === part ? numeric : part;
    });

  if (values.length === 0) {
    throw new Error('PAYMOB_CARD_INTEGRATION_ID must contain at least one Paymob integration ID.');
  }

  return values;
}

function safeJsonParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
