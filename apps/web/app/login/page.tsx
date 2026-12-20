'use client';

import { PolicyLinks } from '../components/policy-links';
import { Brand } from '../components/brand';
import { GoogleSignIn } from './google-sign-in';
import Link from 'next/link';
import { FormEvent, useState } from 'react';

type AuthMode = 'password' | 'magic';
type Status = 'idle' | 'loading' | 'sent';

export default function LoginPage() {
  const [mode, setMode] = useState<AuthMode>('magic');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await (mode === 'magic' ? submitMagicLink() : submitPassword());
    } catch {
      setError('Sign-in failed. Check your connection and try again.');
      setStatus('idle');
    }
  }

  async function submitPassword() {
    setError(null);
    setStatus('loading');

    const response = await fetch('/api/auth/password-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = (await response.json()) as { error?: string };

    if (!response.ok) {
      setError(
        data.error === 'NO_ACCOUNT'
          ? 'NO_ACCOUNT'
          : 'Invalid email or password. If you have not created a password yet, use a sign-in link.',
      );
      setStatus('idle');
      return;
    }

    window.location.assign('/dashboard');
  }

  async function submitMagicLink() {
    setError(null);
    setStatus('loading');

    const response = await fetch('/api/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = (await response.json()) as { error?: string };

    if (!response.ok) {
      setError(data.error === 'NO_ACCOUNT' ? 'NO_ACCOUNT' : (data.error ?? 'Could not send sign-in link.'));
      setStatus('idle');
      return;
    }

    setStatus('sent');
  }

  return (
    <main className="status-page">
      <form className="status-card" onSubmit={submit}>
        <Brand />
        <h1>Open your dashboard</h1>
        <GoogleSignIn />
        <p>
          {status === 'loading'
            ? 'Finishing secure sign-in...'
            : mode === 'password'
              ? 'Enter your KDeck email and password.'
              : 'We’ll email you a sign-in link. You can set a password after signing in.'}
        </p>
        <label className="field">
          <span>Email</span>
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            autoComplete="email"
            required
          />
        </label>
        {mode === 'password' && (
          <label className="field">
            <span>Password</span>
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
        )}
        {error && error !== 'NO_ACCOUNT' && <div className="error" role="alert">{error}</div>}
        {error === 'NO_ACCOUNT' && (
          <div className="error" role="alert">
            No account found for that email.{' '}
            <Link href="/#pricing" className="error-link">Get a license</Link>{' '}
            or check the email on your purchase confirmation.
          </div>
        )}
        {status === 'sent' && (
          <div className="fine-print" role="status">Check your inbox - the sign-in link expires in 10 minutes.</div>
        )}
        <button className="primary" type="submit" disabled={status === 'loading'}>
          {status === 'loading'
            ? mode === 'password' ? 'Signing in...' : 'Sending...'
            : mode === 'password' ? 'Sign in' : 'Send sign-in link'}
        </button>
        <button
          className="link-btn" disabled={status === 'loading'}
          type="button"
          onClick={() => {
            setMode((current) => current === 'password' ? 'magic' : 'password');
            setError(null);
            setStatus('idle');
          }}
        >
          {mode === 'password' ? 'Send me a sign-in link' : 'Sign in with a password'}
        </button>
        <PolicyLinks deletion />
      </form>
    </main>
  );
}
