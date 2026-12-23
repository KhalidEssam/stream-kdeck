import Link from 'next/link';
import { requireSession } from '@/lib/auth/session';
import { getDesktopLicense } from '@/lib/dashboard-data';
import { ResendKeyButton, RevealLicenseKey } from '../dashboard-actions';
import { DesktopSummary, desktopState, LicenseHelp } from '../desktop';
import styles from '../dashboard.module.css';

export const metadata = { title: 'Your desktop license' };

export default async function LicensePage() {
  const { user } = await requireSession();
  const support = user.scope === 'support';
  const { license, licenseKey } = await getDesktopLicense(user.sub, support ? null : user.email);
  const state = desktopState(license);
  if (!license || (state !== 'active' && state !== 'unused')) return <LicenseHelp license={license} />;

  return (
    <section className={styles.page}>
      <h1>Desktop license</h1>
      {!support && <section className={styles.panel}>
        <h2>License key</h2>
        {licenseKey ? <>
          <p>Keep this key private. It activates one PC at a time.</p>
          <RevealLicenseKey licenseKey={licenseKey} />
        </> : <p>Key unavailable. <a href="mailto:support@kdeck.rwaq.app">Contact support</a> to recover your license.</p>}
      </section>}
      {state === 'unused' && <section className={styles.panel}>
        <h2>Activate your PC</h2>
        <ol>
          <li><Link href="/setup#download">Install KDeck Agent</Link> and open it on your Windows PC.</li>
          <li>Click its icon near the clock and choose <strong>Activate License</strong>.</li>
          <li>Paste your key, confirm activation, then return here to pair your phone.</li>
        </ol>
        <a className="secondary" href="/dashboard">Check activation →</a>
      </section>}
      <DesktopSummary license={license} />
      <div className={styles.row}>
        <Link href="/dashboard/billing">View purchase details →</Link>
        {licenseKey && <ResendKeyButton />}
      </div>
    </section>
  );
}
