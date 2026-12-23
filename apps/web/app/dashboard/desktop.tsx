import Link from 'next/link';
import type { CustomerLicense } from '@/lib/dashboard-data';
import styles from './dashboard.module.css';

export function desktopState(license: CustomerLicense | null) {
  if (!license) return 'missing';
  if (license.status === 'unused') return 'unused';
  if (license.status === 'revoked') return 'revoked';
  if (license.status === 'active' && license.deviceFingerprint) return 'active';
  return 'unconfirmed';
}

export function formatDate(value: string | null | undefined) {
  if (!value || Number.isNaN(Date.parse(value))) return 'Unavailable';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

export function DesktopSummary({ license, overview = false }: {
  license: CustomerLicense;
  overview?: boolean;
}) {
  const active = desktopState(license) === 'active';
  return (
    <section className={styles.panel}>
      <div className={styles.row}>
        <h2>{active ? 'Your desktop' : 'Your license'}</h2>
        {overview && <Link href="/dashboard/license">Manage license →</Link>}
      </div>
      <dl>
        {active && !overview && <div><dt>Activated on</dt><dd>{license.deviceName?.trim() || 'Unnamed PC'}</dd></div>}
        <div>
          <dt>{active ? 'Activated' : 'License issued'}</dt>
          <dd>{formatDate(active ? license.activatedAt : license.createdAt)}</dd>
        </div>
        <div><dt>Desktop license</dt><dd>{license.planId === 'desktop_license' ? 'One-time purchase' : 'Included with AI Pro'}</dd></div>
      </dl>
      {active && <details>
        <summary>Moving to a new PC?</summary>
        <p>Your license covers one PC at a time. <a href="mailto:support@kdeck.rwaq.app?subject=Moving%20KDeck%20to%20a%20new%20PC">Ask support about moving your license</a> before activating a replacement. Include the order reference from <Link href="/dashboard/billing">Billing</Link> and keep your key private.</p>
      </details>}
      {active && !overview && <details>
        <summary>Manage paired phones</summary>
        <p>Choose <strong>Forget all phones</strong> in the KDeck Agent tray menu. Each phone will need a new pairing code. Your desktop license stays active.</p>
      </details>}
    </section>
  );
}

export function LicenseHelp({ license }: { license: CustomerLicense | null }) {
  const state = desktopState(license);
  return (
    <section className={styles.page}>
      <h1>{state === 'revoked' ? 'License revoked' : state === 'missing' ? 'No desktop license found' : 'Check your desktop activation'}</h1>
      <p>Check that you signed in with the email used for your purchase. If you need help, send support your order reference. Keep your key private.</p>
      <div className="inline-actions">
        <a className="primary compact" href="mailto:support@kdeck.rwaq.app">Contact support</a>
        <Link className="secondary" href="/setup">Set up free controls</Link>
      </div>
    </section>
  );
}
