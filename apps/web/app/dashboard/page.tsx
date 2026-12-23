import { releaseFeatures } from '../../../../packages/shared/src/release-policy';
import Link from 'next/link';
import { requireSession } from '@/lib/auth/session';
import { getCustomerDashboard, getDesktopLicense, type CustomerDashboard } from '@/lib/dashboard-data';
import { DesktopSummary, LicenseHelp, desktopState, formatDate } from './desktop';
import { DesktopArt } from './desktop-art';
import styles from './dashboard.module.css';

export const metadata = { title: 'Your dashboard' };

export default async function DashboardPage() {
  const { user } = await requireSession();
  const dashboard = releaseFeatures.ai ? await getCustomerDashboard(user.sub, null) : null;
  const { license } = dashboard ?? await getDesktopLicense(user.sub, null);
  const state = desktopState(license);
  if (!license || (state !== 'active' && state !== 'unused')) return <LicenseHelp license={license} />;
  const active = state === 'active';

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.intro}>
          <span className={active ? styles.active : styles.ready}>
            {active ? '✓  Desktop license active' : 'Ready to activate'}
          </span>
          <h1>{active ? `${license.deviceName?.trim() || 'Your PC'} is activated` : 'Activate your PC'}</h1>
          <p>{active
            ? 'Scan the pairing code in KDeck Agent with your Android phone to control this PC.'
            : 'Install KDeck Agent on your Windows PC, then enter your license key from the tray menu.'}</p>
        </div>
        <DesktopArt active={active} />
        {active ? <PairingGuide /> : (
          <div className="inline-actions">
            <Link href="/dashboard/license" className="primary compact">Get license key →</Link>
            <Link href="/setup#download" className="secondary">Get KDeck Agent</Link>
          </div>
        )}
      </section>
      <DesktopSummary license={license} overview />
      {dashboard && <Usage dashboard={dashboard} />}
    </>
  );
}

function PairingGuide() {
  return (
    <details className={styles.pair}>
      <summary className="primary compact">
        <span>Pair a phone</span><span>Close pairing guide</span>
      </summary>
      <div className={styles.guide}>
        <ol>
          <li>Connect both devices to the same private Wi-Fi network.</li>
          <li>Open KDeck Agent near the Windows clock and choose <strong>Pair a phone</strong>.</li>
          <li>Sign in to the Android app with this account. Scan the code on your PC within two minutes.</li>
        </ol>
        <p>Android access requires a Google Play invitation. <Link href="/setup#install">Troubleshoot pairing</Link></p>
      </div>
    </details>
  );
}

function Usage({ dashboard }: { dashboard: CustomerDashboard }) {
  const percent =
    dashboard.credits.total > 0
      ? Math.min(100, Math.round((dashboard.credits.remaining / dashboard.credits.total) * 100))
      : 0;

  return (
    <section className="workspace-grid">
      <article className="panel workspace-panel">
        <h2>{dashboard.credits.label}</h2>
        <div className="stat-row">
          <span>Remaining</span>
          <strong>
            {dashboard.credits.remaining} / {dashboard.credits.total}
          </strong>
        </div>
        <div className="meter" role="meter" aria-label="AI credits remaining" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${percent}%` }} />
        </div>
      </article>

      <article className="panel workspace-panel">
        <h2>AI Pro</h2>
        <div className="stat-row">
          <span>Status</span>
          <strong>{dashboard.subscription?.status ?? 'inactive'}</strong>
        </div>
        <div className="stat-row">
          <span>Renews</span>
          <strong>{formatDate(dashboard.subscription?.currentPeriodEnd)}</strong>
        </div>
      </article>

      <article className="panel workspace-panel wide">
        <h2>Recent AI usage</h2>
        {dashboard.recentUsage.length === 0 ? (
          <p className="fine-print">Run a tool from the AI Tools tab on your phone to see usage here.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Used</th>
                <th>Provider</th>
                <th>Tokens</th>
              </tr>
            </thead>
            <tbody>
              {dashboard.recentUsage.map((usage) => (
                <tr key={usage.id}>
                  <td>{formatDate(usage.usedAt)}</td>
                  <td>{usage.provider ?? 'unknown'}</td>
                  <td>{(usage.tokensIn ?? 0) + (usage.tokensOut ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
