import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLicense } from '@/lib/admin-data';
import { reasons, transferHistory } from '@/lib/license-transfer';
import { requireStaff } from '@/lib/auth/session';
import { LicenseActions } from '../../admin-actions';
import { date, label, Records, Status } from '../../records';
import styles from '../../admin.module.css';

export const metadata = { title: 'License details' };

export default async function LicenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireStaff();
  const license = await getLicense((await params).id);
  if (!license) notFound();
  const history = await transferHistory(license.id);
  const pending = history.find(t => t.status === 'pending');
  const active = license.status === 'active';
  return <>
    <Link className={styles.back} href={`/admin/users/${license.userId}`}>← {license.email}</Link>
    <div className={styles.heading}><h1>{label(license.planId)} license</h1><Status value={license.status} /></div>
    <dl className={styles.facts}>
      <div><dt>Device</dt><dd>{active ? license.deviceName?.trim() || 'Unnamed PC' : 'No active PC'}</dd></div>
      <div><dt>Activated</dt><dd>{active ? date(license.activatedAt) : '—'}</dd></div>
      <div><dt>Issued</dt><dd>{date(license.createdAt)}</dd></div>
      <div><dt>Order reference</dt><dd>{license.paymobOrderId ?? '—'}</dd></div>
      <div><dt>Credits used</dt><dd>{license.creditsUsed} / {license.monthlyAiCredits}</dd></div>
      <div><dt>License ID</dt><dd>{license.id}</dd></div>
    </dl>
    {license.status !== 'revoked' && <>
      <h2>License transfer</h2>
      {pending ? <>
        <p>Requested {date(pending.requestedAt,true)} UTC · {reasons[pending.reason]}</p>
        <p>Approval retires the current key and desktop session. The customer gets a replacement key under License. The order, credits and subscription stay with this account. Cached offline access may last up to 15 minutes.</p>
        {user.sub === license.userId
          ? <p>Another staff member must review this request.</p>
          : <LicenseActions id={license.id} requestId={pending.id} />}
      </> : <p>{active ? 'The customer can request a move in Dashboard → License → Moving to a new PC?' :
        'Ready for activation. The customer can get the current key in Dashboard → License.'}</p>}
    </>}
    {history.length > 0 && <>
      <h2>Transfer history</h2>
      <Records title="Transfer history" columns={['Requested (UTC)','Reason','Decision','Reviewed by','Resolved (UTC)']} empty=""
        rows={history.map(t => ({ id: t.id, cells: [date(t.requestedAt,true), reasons[t.reason], <Status value={t.status} />, t.reviewer ?? '—', date(t.resolvedAt,true)] }))} />
    </>}
    {license.status !== 'revoked' && <details className={styles.actions}>
      <summary>Other license actions</summary>
      <LicenseActions id={license.id} />
    </details>}
    <Link className={styles.back} href="/admin/licenses?filter=pending">Review transfer queue →</Link>
  </>;
}
