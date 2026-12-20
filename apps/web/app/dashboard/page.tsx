import { releaseFeatures } from '../../../../packages/shared/src/release-policy';
import Link from 'next/link';
import { requireSession } from '@/lib/auth/session';
import { getCustomerDashboard } from '@/lib/dashboard-data';

export default async function DashboardPage() {
  const session = await requireSession();
  const dashboard = await getCustomerDashboard(session.user.sub, session.user.email);
  const percent =
    dashboard.credits.total > 0
      ? Math.min(100, Math.round((dashboard.credits.remaining / dashboard.credits.total) * 100))
      : 0;

  return (
    <section className="workspace-grid">
      <div className="workspace-intro">
        <div>
          <h2>{dashboard.license?.deviceName ? 'Desktop linked' : 'Connect your first desktop'}</h2>
          <p>{dashboard.license?.deviceName
            ? `Your license is linked to ${dashboard.license.deviceName}.`
            : 'Copy your license key, then open KDeck Agent to activate it.'}</p>
        </div>
        <div className="inline-actions">
          <Link href="/dashboard/license" className="primary compact">View license key</Link>
          <Link href="/setup" className="secondary">Pairing guide</Link>
        </div>
      </div>
      <article className="panel workspace-panel">
        <h2>License</h2>
        <div className="stat-row">
          <span>Status</span>
          <strong>{dashboard.license?.status ?? 'none'}</strong>
        </div>
        <div className="stat-row">
          <span>Plan</span>
          <strong>{dashboard.license?.planId?.replaceAll('_', ' ') ?? 'None'}</strong>
        </div>
        <div className="stat-row">
          <span>Device</span>
          <strong>{dashboard.license?.deviceName ?? 'not activated'}</strong>
        </div>
      </article>

      {releaseFeatures.ai && <>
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
      </>}
    </section>
  );
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'not set';
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(value));
}
