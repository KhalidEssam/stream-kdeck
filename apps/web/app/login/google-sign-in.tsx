'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

type Config = { clientId: string; nonce: string };
type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(element: HTMLElement, options: Record<string, string | number>): void;
};

export function GoogleSignIn() {
  const button = useRef<HTMLDivElement>(null);
  const [config, setConfig] = useState<Config>();
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/google', { signal: controller.signal, cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.clientId && data.nonce && !controller.signal.aborted) setConfig(data);
      })
      .catch(() => {
        /* Email login remains available. */
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const target = button.current;
    const google = (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google;
    if (!loaded || !config || !target || !google) return;
    google.accounts.id.initialize({
      client_id: config.clientId,
      nonce: config.nonce,
      async callback({ credential }) {
        setMessage('Signing in with Google…');
        try {
          const response = await fetch('/api/auth/google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential }),
          });
          if (response.ok) {
            window.location.assign('/dashboard');
            return;
          }
          setMessage(
            response.status === 403
              ? 'Choose the Google account with your KDeck email or sign in by email.'
              : 'Google sign-in failed. Reload the page to try again or sign in by email.',
          );
        } catch {
          setMessage('Could not reach KDeck. Check your connection and try again.');
        }
      },
    });
    google.accounts.id.renderButton(target, {
      theme: 'outline',
      type: 'standard',
      size: 'large',
      text: 'continue_with',
      width: Math.min(400, target.clientWidth),
    });
    return () => target.replaceChildren();
  }, [config, loaded]);

  if (!config) return null;
  return (
    <div className="google-sign-in">
      <Script
        src="https://accounts.google.com/gsi/client"
        onReady={() => setLoaded(true)}
        onError={() => setMessage('Google is unavailable. Sign in by email below.')}
      />
      <div ref={button} />
      {message && <p role="status">{message}</p>}
      {loaded && <div className="login-divider">or</div>}
    </div>
  );
}
