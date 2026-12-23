import Link from 'next/link';
import { WorkspaceTabs } from '../components/workspace-tabs';
import { Brand } from '../components/brand';
import { requireLicensed } from '@/lib/auth/session';
import { LogoutButton } from './dashboard-actions';
import styles from './dashboard.module.css';

const navItems = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/license', label: 'License' },
  { href: '/dashboard/billing', label: 'Billing' },
  { href: '/dashboard/account', label: 'Account' },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireLicensed();

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <Brand />
        <span>{session.user.email}</span>
        {session.user.showAdminLink && (
          <Link className="nav-link" href="/admin" prefetch={false} aria-label="Admin dashboard">
            Admin<span className={styles.adminLabel}>&nbsp;dashboard</span>
          </Link>
        )}
        <LogoutButton />
      </header>
      <WorkspaceTabs label="Dashboard" items={navItems} />
      {session.user.scope === 'support' && <p className="notice-banner">Read-only support view</p>}
      {children}
      <footer className={styles.footer}>
        <a href="/setup#download">Get KDeck</a>
        <a href="/setup#install">Setup guide</a>
        <a href="mailto:support@kdeck.rwaq.app">Contact support</a>
      </footer>
    </main>
  );
}
