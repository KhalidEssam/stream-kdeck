'use client';

import { FormEvent, useState } from 'react';
import { PlatformConfigRow } from '@/lib/platform-config';

const prompts = {
  approve: 'Approve this transfer? The old key and desktop session will stop working. The new key will appear in the customer dashboard.',
  decline: 'Decline this transfer and keep the current PC active?',
  revoke: 'Revoke this license and disable desktop access? This also closes any pending transfer.',
  reset_credits: 'Reset the AI credits for this license?',
};
type Action = keyof typeof prompts;

export function LicenseActions({ id, requestId }: { id: string; requestId?: string }) {
  const [loading, setLoading] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: Action) {
    if (!window.confirm(prompts[action])) return;
    setLoading(action);
    setError(null);
    try {
      const response = await fetch(`/api/admin/licenses/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, requestId }),
      });
      if (response.status === 409) {
        setError('This license or request has changed. Refresh before trying again.');
      } else if (response.ok && (await response.json()).ok) {
        window.location.reload();
        return;
      } else {
        setError('Action failed. Check your staff sign-in and try again.');
      }
    } catch {
      setError('Could not confirm this change. Refresh and check the license before retrying.');
    }
    setLoading(null);
  }

  function actionButton(action: Action, label: string, style: string) {
    return <button className={style} type="button" onClick={() => run(action)} disabled={loading !== null}>
      {loading === action ? 'Saving…' : label}
    </button>;
  }
  return (
    <div className="inline-actions">
      {requestId ? <>
        {actionButton('approve', 'Approve transfer', 'primary compact')}
        {actionButton('decline', 'Decline', 'secondary')}
      </> : <>
        {actionButton('reset_credits', 'Reset credits', 'secondary')}
        {actionButton('revoke', 'Revoke license', 'secondary danger')}
      </>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

export function PlatformConfigForm({ rows }: { rows: PlatformConfigRow[] }) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('saving');
    setError(null);
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(rows.map((row) => [row.key, String(form.get(row.key) ?? '')]));
    try {
      const response = await fetch('/api/admin/platform', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { message?: string };
        setError(data.message ?? 'Could not save settings. Check the values and try again.');
        setStatus('idle');
        return;
      }
      setStatus('saved');
    } catch {
      setError('Could not confirm the change. Refresh to check the saved values.');
      setStatus('idle');
    }
  }

  return (
    <form className="config-form" onSubmit={submit}>
      {rows.map((row) => (
        <label key={row.key} className="field">
          <span>{row.label}</span>
          <input name={row.key} defaultValue={row.value} inputMode="numeric" pattern="[0-9]+" />
          <small>{row.description}</small>
        </label>
      ))}
      {error && <p role="alert" className="error">{error}</p>}
      {status === 'saved' && <p className="fine-print" role="status">Saved.</p>}
      <button className="primary compact" type="submit" disabled={status === 'saving'}>
        {status === 'saving' ? 'Saving...' : 'Save config'}
      </button>
    </form>
  );
}
