'use client';

import { useState } from 'react';

export default function ConfirmLogin() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const result = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: params.get('token'), purpose: params.get('purpose') }),
      });
      if (!result.ok) throw new Error();
      window.location.replace((await result.json()).next);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <main className="status-page">
      <section className="status-card">
        <h1>Sign in to KDeck</h1>
        {failed ? (
          <a href="/login">This link could not be verified. Request another link.</a>
        ) : (
          <button className="primary" disabled={busy} onClick={confirm}>
            {busy ? 'Verifying…' : 'Continue'}
          </button>
        )}
      </section>
    </main>
  );
}
