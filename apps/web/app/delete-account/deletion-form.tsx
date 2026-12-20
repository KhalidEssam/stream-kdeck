'use client';

import { useEffect, useState, type FormEvent } from 'react';
import styles from './deletion.module.css';

type State = { complete: boolean; issue: 'billing' | 'connections' | 'cleanup' | null; manual: boolean };

export default function DeletionForm() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [status, setStatus] = useState<State>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(action: 'code' | 'confirm' | 'status', id = receipt) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/dashboard/account', {
        method: action === 'confirm' ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'status' ? { action, receipt: id }
          : action === 'code' ? { action, email } : { email, code, confirmed: true }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(response.status === 429 ? 'Please wait ten minutes before trying again.'
          : data.error === 'WRONG_ACCOUNT' ? 'Use the email for the account signed in here, or sign out and try again.'
          : data.error === 'INVALID_CODE' ? 'Check the eight digits or request a fresh code.'
          : action === 'status' ? 'Receipt unavailable or expired. Contact support for help.'
          : 'We could not confirm your request. Retry or contact support.');
        return;
      }
      if (action === 'status') setStatus(data);
      if (action === 'code') setSent(true);
      if (action === 'confirm') {
        setReceipt(data.receipt);
        setAccepted(true);
        setCode('');
        setEmail('');
        history.replaceState(null, '', '#' + data.receipt);
      }
    } catch { setError('Connection interrupted. Check your connection and try again.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const id = location.hash.slice(1);
    if (/^[a-f0-9-]{36}$/i.test(id)) {
      setReceipt(id);
      void submit('status',id);
    }
  }, []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(sent ? 'confirm' : 'code');
  }

  if (receipt) return <section className={styles.card} aria-live="polite">
    <h1>{status?.complete ? 'Account deleted' : status ? 'Deletion pending' : accepted ? 'Request received' : 'Deletion receipt'}</h1>
    {status?.complete ? <p>Your KDeck account and associated active records have been removed.</p> :
      <p>Save this private link and check back for confirmation of deletion. Until confirmed, subscription charges may continue.</p>}
    {status?.issue === 'billing' && <p>Paymob cancellation is unconfirmed. We’ll retry. Contact support about any charges.</p>}
    {status?.issue === 'connections' && <p>We’re retrying disconnection from a linked service.</p>}
    {status?.issue === 'cleanup' && <p>Data removal is delayed. We’ll retry automatically.</p>}
    {status?.manual && <p>Some providers need you to remove KDeck in their connected app settings.</p>}
    <a href={'#' + receipt}>Private status link · bookmark this page</a>
    <p>This receipt expires 90 days after completion.</p>
    <button className="primary" disabled={busy} onClick={() => void submit('status')}>{busy ? 'Checking…' : 'Check status'}</button>
    {error && <div className="error" role="alert">{error}</div>}
  </section>;

  return <>
    <h1>Delete your KDeck account</h1>
    <p>You can request deletion here without the app, a license or a paired computer.</p>
    <section className={styles.card}>
      <strong>What happens when you confirm</strong>
      <ul>
        <li>Sign-in and license access end immediately. Devices stop on their next check. Your deck and shortcuts on the paired desktop may be erased.</li>
        <li>We request cancellation of active and past-due subscriptions. Charges may continue until Paymob confirms. To keep your account, cancel only in dashboard billing.</li>
        <li>We remove your profile, sign-in methods, licenses, usage, history, installations and connection data after billing and linked services are resolved.</li>
        <li>Processing runs every five minutes. Provider delays may require support. Check your private receipt for completion.</li>
        <li>We keep a receipt and hashed billing references for 90 days after completion, and a device cleanup notice for 90 days after confirmation. Backups age out separately. Providers may keep their own transaction records.</li>
      </ul>
      <form onSubmit={onSubmit}>
        <label className="field"><span>Account email</span>
          <input required type="email" maxLength={320} autoComplete="email" value={email} readOnly={sent}
            onChange={e => setEmail(e.target.value)} /></label>
        {sent && <>
          <p role="status">If an account matches, look for a deletion code in your inbox. It expires in ten minutes.</p>
          <label className="field"><span>Eight-digit deletion code</span>
            <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8}
              value={code} onChange={e => setCode(e.target.value)} /></label>
          <label className={styles.confirm}><input type="checkbox" required /> I understand that deletion is permanent and want to lose access now.</label>
          <button className="link-btn" type="button" disabled={busy} onClick={() => { setSent(false); setCode(''); setError(''); }}>Change email or request another code</button>
        </>}
        {error && <div role="alert" className="error">{error}</div>}
        <button className={sent ? styles.danger : 'primary'} disabled={busy}>
          {busy ? 'Please wait…' : sent ? 'Confirm permanent deletion' : 'Email me a deletion code'}
        </button>
      </form>
    </section>
  </>;
}
