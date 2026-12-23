import Link from 'next/link';
import { getAdminStats } from '@/lib/admin-data';
import { requireStaff } from '@/lib/auth/session';
import { Licenses, Lookup } from './records';
import styles from './admin.module.css';

export const metadata = { title: 'Staff console' };

export default async function AdminPage() {
  await requireStaff();
  const stats = await getAdminStats();
  const metrics = [
    ['Customers', stats.totalCustomers, '/admin/users?filter=customer'],
    ['Licenses issued', stats.totalLicenses, '/admin/licenses'],
    ['Active licenses', stats.activeLicenses, '/admin/licenses?filter=active'],
    ['Active subscriptions', stats.activeSubscriptions, '/admin/subscriptions?filter=active'],
  ] as const;
  const states = [
    ['active', 'Active', stats.activeLicenses],
    ['unused', 'Awaiting activation', stats.unusedLicenses],
    ['revoked', 'Revoked', stats.revokedLicenses],
  ] as const;
  return <>
    <h1>Overview</h1>
    <Lookup />
    <div className={styles.metrics}>{metrics.map(([title,count,href]) =>
      <Link href={href} key={title}><span>{title}<i aria-hidden="true"> ↗</i></span><strong>{count.toLocaleString('en')}</strong></Link>
    )}</div>
    <div className={styles.summary}>
      <section>
        <h2>License status</h2>
        <div className={styles.bar} aria-hidden="true">{states.map(([key,,count]) =>
          <span key={key} data-state={key} style={{ flexGrow: count }} />)}</div>
        <div className={styles.legend}>{states.map(([key,title,count]) =>
          <Link key={key} href={`/admin/licenses?filter=${key}`} data-state={key}>{title} <b>{count}</b></Link>)}</div>
      </section>
      <section>
        <h2>Needs review</h2>
        <Link href="/admin/licenses?filter=pending">License transfers <b>{stats.pendingTransfers} →</b></Link>
        <Link href="/admin/subscriptions?filter=past_due">Overdue payments <b>{stats.overdueSubscriptions} →</b></Link>
      </section>
    </div>
    <div className={styles.heading}><h2>Recent licenses</h2><Link href="/admin/licenses">All licenses →</Link></div>
    <Licenses rows={stats.recentLicenses} />
  </>;
}
