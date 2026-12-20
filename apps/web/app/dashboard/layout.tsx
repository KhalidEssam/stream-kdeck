import { WorkspaceTabs } from '../components/workspace-tabs';
import { Brand } from '../components/brand';
import { requireLicensed } from '@/lib/auth/session';
import { LogoutButton } from './dashboard-actions';

const navItems = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/license', label: 'License' },
  { href: '/dashboard/upgrade', label: 'Upgrade' },
  { href: '/dashboard/billing', label: 'Billing' },
  { href: '/dashboard/account', label: 'Account' },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireLicensed();

  return (
    <main className="workspace-page">
      <div className="workspace-shell">
        <header className="workspace-header">
          <div>
            <Brand />
            <h1>Your dashboard</h1>
            <p>{session.user.email}</p>
          </div>
          <LogoutButton />
        </header>
        <WorkspaceTabs label="Dashboard" items={navItems} />
        {children}
      </div>
    </main>
  );
}
