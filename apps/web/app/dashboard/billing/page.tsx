import Link from 'next/link';
import { requireSession } from '@/lib/auth/session';
import { getBillingHistory } from '@/lib/dashboard-data';
import { CancelSubscriptionButton } from '../dashboard-actions';
import { formatDate } from '../desktop';
import styles from '../dashboard.module.css';

export const metadata = { title: 'Billing' };

export default async function BillingPage() {
  const { user } = await requireSession();
  const { purchases, subscriptions } = await getBillingHistory(user.sub);
  const cancellable = subscriptions.filter(s => s.status === 'active' || s.status === 'past_due');
  const canManage = user.scope === 'account' || user.scope === 'google';

  return (
    <section className={styles.page}>
      <h1>Billing</h1>
      {purchases.map(({ license, amountCents, currency }) => (
        <section className={styles.panel} key={license.id}>
          <div className={styles.row}>
            <h2>Desktop license</h2>
            {amountCents !== null && currency && /^[A-Z]{3}$/.test(currency) &&
              <strong>{new Intl.NumberFormat('en', { style: 'currency', currency }).format(amountCents / 100)}</strong>}
          </div>
          <p>{license.planId === 'desktop_license'
            ? 'One-time purchase. This license does not renew.'
            : 'Purchased with AI Pro.'}</p>
          <dl>
            {license.status === 'revoked' && <div><dt>License status</dt><dd>Revoked</dd></div>}
            <div><dt>License issued</dt><dd>{formatDate(license.createdAt)}</dd></div>
            {license.paymobOrderId && <div><dt>Order reference</dt><dd>{license.paymobOrderId}</dd></div>}
          </dl>
          {purchases.length > 1 && license.status !== 'revoked' &&
            <Link href={`/dashboard/license?license=${license.id}`}>Manage this license →</Link>}
        </section>
      ))}
      {!purchases.length && !subscriptions.length && <p>No purchases found for this account.</p>}
      {subscriptions.map(subscription => (
        <section className={styles.panel} key={subscription.id}>
          <h2>AI Pro subscription</h2>
          <dl>
            <div><dt>Status</dt><dd>{subscription.status === 'past_due' ? 'Payment overdue' :
              subscription.status === 'active' ? 'Active' : 'Cancelled'}</dd></div>
            {subscription.currentPeriodEnd && <div><dt>Period end</dt><dd>{formatDate(subscription.currentPeriodEnd)}</dd></div>}
            {subscription.paymobSubscriptionId && <div><dt>Subscription reference</dt><dd>{subscription.paymobSubscriptionId}</dd></div>}
            {subscription.paymobOrderId && <div><dt>Order reference</dt><dd>{subscription.paymobOrderId}</dd></div>}
          </dl>
        </section>
      ))}
      {canManage && cancellable.length > 0 && <CancelSubscriptionButton multiple={cancellable.length > 1} />}
      <div className={styles.row}>
        <Link href="/dashboard/license">Manage license →</Link>
        <a href="mailto:support@kdeck.rwaq.app?subject=KDeck%20receipt%20request">Request a receipt</a>
      </div>
    </section>
  );
}
