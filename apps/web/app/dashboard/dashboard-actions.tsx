'use client';

import { FormEvent, useState } from 'react';

async function postAction(path: string, fallback: string, body?: object): Promise<string | null> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const result = await response.json();
    if (response.ok && result.ok === true) return null;
    if (response.status === 401) return 'Please sign in again and retry.';
    if (response.status === 429) return 'Too many attempts. Wait a few minutes and retry.';
    if (result.error === 'WEAK_PASSWORD') return 'Use a password of 8 or more characters, up to 72 bytes.';
    return result.message || fallback;
  } catch {
    return fallback;
  }
}

export function RevealLicenseKey({ licenseKey }: { licenseKey: string }) {
  const [revealed, setRevealed] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy() {
    setCopyState('idle');
    try {
      await navigator.clipboard.writeText(licenseKey);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <div className="dashboard-action-stack">
      <code className="license-key">{revealed ? licenseKey : maskLicenseKey(licenseKey)}</code>
      <div className="inline-actions">
        <button className="secondary" type="button" aria-pressed={revealed} onClick={() => setRevealed((value) => !value)}>
          {revealed ? 'Hide key' : 'Reveal key'}
        </button>
        <button className="primary compact" type="button" onClick={copy}>
          {copyState === 'copied' ? '✓ Copied' : 'Copy key'}
        </button>
      </div>
      {copyState === 'copied' && <p className="fine-print" role="status">Copied to clipboard.</p>}
      {copyState === 'failed' && <p className="error" role="alert">Could not copy. Reveal the key and copy it manually.</p>}
    </div>
  );
}

export function TransferRequest({ licenseId, pending, reasons }: {
  licenseId: string;
  pending?: string;
  reasons: Record<string, string>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm(pending ? 'Cancel this transfer request?' :
      'Request a move? Once staff approve, the old key will stop working. Return here for your replacement key.')) return;
    const reason = new FormData(event.currentTarget).get('reason');
    setLoading(true);
    const problem = await postAction('/api/dashboard/transfer', 'Unable to confirm. Refresh and check the request before trying again.',
      { licenseId, action: pending ? 'cancel' : 'request', requestId: pending, reason });
    if (problem) {
      setError(problem);
      setLoading(false);
      return;
    }
    window.location.reload();
  }

  return <form className="dashboard-action-stack" onSubmit={submit}>
    {pending ? <p>Transfer requested. Your current key works until staff approve the move. Refresh this page to check for your replacement key.</p> : <>
      <p>Approval retires your current key and desktop session. Your replacement key will appear here. Your purchase and credits stay with your account.</p>
      <label className="field">
        <span>Reason for moving</span>
        <select name="reason" className="secondary" required defaultValue="">
          <option value="" disabled>Choose a reason</option>
          {Object.entries(reasons).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </>}
    <button className="secondary" type="submit" disabled={loading}>
      {loading ? 'Saving…' : pending ? 'Cancel request' : 'Request transfer'}
    </button>
    {error && <p role="alert" className="error">{error}</p>}
  </form>;
}

export function ResendKeyButton({ licenseId }: { licenseId: string }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    setStatus('loading');
    setError(null);
    const problem = await postAction('/api/dashboard/resend-key?license=' + encodeURIComponent(licenseId), 'Could not send the key. Check your connection and retry.');
    setError(problem);
    setStatus(problem ? 'idle' : 'sent');
  }

  return (
    <div>
      <button className="secondary compact" type="button" onClick={resend} disabled={status === 'loading'}>
        {status === 'loading' ? 'Sending...' : 'Email my key'}
      </button>
      {status === 'sent' && <p className="fine-print" role="status">Key sent to your account email.</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

export function StartCheckoutButton({
  plan,
  label,
}: {
  plan: 'ai_pro_monthly' | 'ai_pro_yearly';
  label: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout() {
    setLoading(true);
    setError(null);
    const response = await fetch('/api/paymob/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    });
    const data = (await response.json()) as { checkoutUrl?: string; error?: string };
    if (!response.ok || !data.checkoutUrl) {
      setError(data.error ?? 'Could not start checkout.');
      setLoading(false);
      return;
    }
    window.location.assign(data.checkoutUrl);
  }

  return (
    <div>
      <button className="primary compact" type="button" onClick={startCheckout} disabled={loading}>
        {loading ? 'Opening Paymob...' : label}
      </button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

export function DisconnectService({ slug, name }: { slug: string; name: string }) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'done' | 'error'>('idle');
  async function disconnect() {
    if (!window.confirm('Disconnect ' + name + ' for this KDeck account on all devices?')) return;
    setStatus('pending');
    try {
      const response = await fetch('/api/integrations/' + encodeURIComponent(slug) + '/disconnect', { method: 'POST' });
      if (!response.ok || !(await response.json()).ok) throw new Error();
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }
  return <div>
    {status === 'done' ? <p role="status">Disconnected from {name}. Check access in its account settings.</p> :
      <button className="secondary" type="button" disabled={status === 'pending'} onClick={disconnect}>
        Disconnect {name}
      </button>}
    {status === 'error' && <p role="alert">Unable to confirm disconnection. Check provider access and contact support.</p>}
  </div>;
}

export function CancelSubscriptionButton({ multiple }: { multiple: boolean }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (!window.confirm(multiple ? 'Cancel all AI Pro subscriptions for this account?' : 'Cancel AI Pro for this account?')) return;
    setStatus('loading');
    setError(null);
    const problem = await postAction('/api/dashboard/cancel-subscription',
      'Cancellation unconfirmed. Charges may continue. Retry or contact support.');
    if (problem) {
      setError(problem);
      setStatus('idle');
      return;
    }
    setStatus('done');
    window.location.reload();
  }

  return (
    <div>
      <button className="secondary danger" type="button" onClick={cancel} disabled={status !== 'idle'}>
        {status === 'loading' ? 'Cancelling...' : multiple ? 'Cancel all AI Pro subscriptions' : 'Cancel subscription'}
      </button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

export function DeleteAccountButton() {
  return <a className="secondary danger" href="/delete-account">Delete account</a>;
}

export function PasswordSetupForm({ required }: { required?: boolean }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setStatus('saving');
    const problem = await postAction('/api/auth/set-password', 'Could not confirm the change. Check your connection and retry.', { password });
    if (problem) {
      setError(problem);
      setStatus('idle');
      return;
    }

    setPassword('');
    setConfirmPassword('');
    setStatus('saved');
  }

  return (
    <form className="dashboard-action-stack" onSubmit={save} onChange={() => {
      if (status === 'saved') setStatus('idle');
      if (error) setError(null);
    }}>
      {required && (
        <p className="notice-banner">
          Choose a new password for your existing KDeck account.
        </p>
      )}
      <label className="field">
        <span>New password</span>
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          minLength={8}
        />
      </label>
      <label className="field">
        <span>Confirm password</span>
        <input
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          required
          minLength={8}
        />
      </label>
      <button className="primary compact" type="submit" disabled={status === 'saving'}>
        {status === 'saving' ? 'Saving...' : 'Save password'}
      </button>
      {status === 'saved' && <p className="fine-print" role="status">Password saved. {required && <a href="/dashboard">Open dashboard</a>}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function logout() {
    setPending(true);
    const problem = await postAction('/api/auth/logout', 'Sign out failed. Please retry.');
    if (problem) {
      setError(problem);
      setPending(false);
      return;
    }
    window.location.assign('/login');
  }

  return (
    <div>
      <button className="secondary compact" type="button" onClick={logout} disabled={pending}>
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

function maskLicenseKey(key: string): string {
  return `${key.slice(0, 7)}-****-****-****-${key.slice(-4)}`;
}
