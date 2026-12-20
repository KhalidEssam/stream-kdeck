import { WorkspaceTabs } from '../components/workspace-tabs';
import { Brand } from '../components/brand';
import { requireStaff } from '@/lib/auth/session';
import { LogoutButton } from '../dashboard/dashboard-actions';

const navItems = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/licenses', label: 'Licenses' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/subscriptions', label: 'Subscriptions' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireStaff();

  return (
    <main className="workspace-page">
      <div className="workspace-shell">
        <header className="workspace-header">
          <div>
            <Brand />
            <h1>Staff console</h1>
            <p>{session.user.email}</p>
          </div>
          <LogoutButton />
        </header>
        <WorkspaceTabs label="Admin" items={session.user.role === 'owner' ? [...navItems, { href: '/admin/platform', label: 'Platform' }] : navItems} />
        {children}
      </div>
    </main>
  );
}
