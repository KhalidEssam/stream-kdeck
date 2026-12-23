import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getUser } from '@/lib/admin-data';
import { requireStaff } from '@/lib/auth/session';
import { date, label, Licenses, Subscriptions } from '../../records';
import styles from '../../admin.module.css';

export const metadata = { title: 'Customer details' };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const user = await getUser((await params).id);
  if (!user) notFound();
  return <>
    <Link className={styles.back} href="/admin/users">← Customers</Link>
    <h1>{user.email}</h1>
    <dl className={`${styles.facts} ${styles.profile}`}>
      <div><dt>Role</dt><dd>{label(user.role ?? 'customer')}</dd></div>
      <div><dt>Joined</dt><dd>{date(user.createdAt)}</dd></div>
      <div><dt>Last sign-in (UTC)</dt><dd>{date(user.lastSignInAt,true)}</dd></div>
      <div><dt>Account ID</dt><dd>{user.id}</dd></div>
    </dl>
    <h2>Licenses · {user.licenses.length}</h2>
    <Licenses rows={user.licenses} profile />
    <h2>Subscriptions · {user.subscriptions.length}</h2>
    <Subscriptions rows={user.subscriptions} profile />
  </>;
}
