'use client';

import { FormEvent, useId, useState } from 'react';

type PlanId = 'desktop_license' | 'ai_pro_monthly' | 'ai_pro_yearly';
type AiCycle = 'monthly' | 'yearly';

export interface PurchasePlanOption {
  id: PlanId;
  price: string;
  /** First-payment total when this AI Pro plan is bundled with the desktop license. */
  combinedPrice?: string;
  credits: number;
}

export function PurchasePanel({
  plans,
  currentUserEmail,
}: {
  plans: PurchasePlanOption[];
  currentUserEmail?: string | null;
}) {
  const emailId = useId();
  const passwordId = useId();
  const [addAiPro, setAddAiPro] = useState(false);
  const [aiCycle, setAiCycle] = useState<AiCycle>('monthly');
  const [email, setEmail] = useState(currentUserEmail ?? '');
  const [password, setPassword] = useState('');
  const [signedInEmail, setSignedInEmail] = useState(currentUserEmail ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const desktop = plans.find((p) => p.id === 'desktop_license');
  const aiMonthly = plans.find((p) => p.id === 'ai_pro_monthly');
  const aiYearly = plans.find((p) => p.id === 'ai_pro_yearly');

  const activePlanId: PlanId = addAiPro
    ? aiCycle === 'yearly' ? 'ai_pro_yearly' : 'ai_pro_monthly'
    : 'desktop_license';

  const addonPlan = addAiPro ? (aiCycle === 'yearly' ? aiYearly : aiMonthly) : null;
  const ctaPrice = addAiPro
    ? (addonPlan?.combinedPrice ?? addonPlan?.price)
    : desktop?.price;
  const isSignedIn = signedInEmail !== null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (!isSignedIn) {
        const accountEmail = await createPurchaseSession();
        setSignedInEmail(accountEmail);
        setEmail(accountEmail);
      }

      await startCheckout();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start checkout.');
      setLoading(false);
    }
  }

  async function createPurchaseSession(): Promise<string> {
    const res = await fetch('/api/auth/purchase-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json()) as { email?: string; error?: string; message?: string };

    if (!res.ok || !data.email) {
      throw new Error(formatPurchaseAuthError(data));
    }

    return data.email;
  }

  async function startCheckout(): Promise<void> {
    const res = await fetch('/api/paymob/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: activePlanId }),
    });
    const data = (await res.json()) as { checkoutUrl?: string; error?: string; message?: string };
    if (!res.ok || !data.checkoutUrl) {
      if (data.error === 'UNAUTHENTICATED') {
        setSignedInEmail(null);
      }
      throw new Error(data.message ?? data.error ?? 'Unable to start checkout.');
    }

    window.location.assign(data.checkoutUrl);
  }

  return (
    <form className="panel checkout-v2" onSubmit={handleSubmit}>
      <div className="cv2-step">
        <div className="cv2-base-top">
          <span className="cv2-base-name">Desktop license</span>
          <span className="cv2-base-price">{desktop?.price}</span>
        </div>
        <p className="cv2-base-desc">One-time purchase for custom tiles and workflows.</p>
      </div>
      {aiMonthly && aiYearly && <div className="cv2-step">
        <button type="button" className="cv2-toggle-row" role="switch"
          aria-checked={addAiPro} onClick={() => setAddAiPro(v => !v)}>
          <span className="cv2-toggle-label">
            <strong>Add AI Pro</strong>
            <span className="cv2-toggle-sub">{(addonPlan ?? aiMonthly)?.credits} AI calls per month</span>
          </span>
          <span className="cv2-toggle" data-on={addAiPro}>
            <span className="cv2-toggle-thumb" />
          </span>
        </button>

        {addAiPro && (
          <div className="cv2-cycle-wrap">
            <button
              type="button"
              className="cv2-cycle-btn"
              aria-pressed={aiCycle === 'monthly'}
              onClick={() => setAiCycle('monthly')}
            >
              <span className="cv2-cycle-name">Monthly</span>
              <span className="cv2-cycle-price">{aiMonthly?.price ?? '-'}</span>
            </button>
            <button
              type="button"
              className="cv2-cycle-btn"
              aria-pressed={aiCycle === 'yearly'}
              onClick={() => setAiCycle('yearly')}
            >
              <span className="cv2-cycle-name">Yearly</span>
              <span className="cv2-cycle-price">{aiYearly?.price ?? '-'}</span>
            </button>
          </div>
        )}
      </div>}

      <div className="cv2-foot">
        {isSignedIn ? (
          <div className="cv2-account-note">
            <span>Purchasing as</span>
            <strong>{signedInEmail}</strong>
          </div>
        ) : (
          <div className="cv2-auth-grid">
            <div className="field">
              <label htmlFor={emailId}>Email</label>
              <input
                id={emailId}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>
            <div className="field">
              <label htmlFor={passwordId}>Password</label>
              <input
                id={passwordId}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                autoComplete="current-password"
                required
                minLength={8}
              />
            </div>
            <p className="fine-print cv2-auth-copy">
              Returning customer? <a href="/login">Sign in by email</a> to set your new password before checkout.
            </p>
          </div>
        )}

        <div aria-live="polite">
          <div className="cv2-base-top"><strong>Due today</strong><strong>{ctaPrice}</strong></div>
          <p className="fine-print">{addAiPro
            ? `AI Pro renews automatically at ${addonPlan?.price}. The desktop license is charged once.`
            : 'No recurring charges.'}</p>
        </div>
        <button className="primary" type="submit" disabled={loading}>
          {loading ? (isSignedIn ? 'Opening Paymob…' : 'Preparing checkout…') : 'Continue to payment →'}
        </button>
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    </form>
  );
}

function formatPurchaseAuthError(data: { error?: string; message?: string }): string {
  if (data.message) return data.message;

  switch (data.error) {
    case 'INVALID_EMAIL':
      return 'Enter a valid email address.';
    case 'WEAK_PASSWORD':
      return 'Password must be at least 8 characters.';
    case 'INVALID_CREDENTIALS':
      return 'Check your password or use the email sign-in link above.';
    case 'ACCOUNT_CREATE_FAILED':
      return 'Could not create an account for checkout.';
    default:
      return 'Could not prepare your account for checkout.';
  }
}
