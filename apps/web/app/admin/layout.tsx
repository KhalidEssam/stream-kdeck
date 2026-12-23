import { Brand } from '../components/brand';
import { requireStaff } from '@/lib/auth/session';
import { LogoutButton } from '../dashboard/dashboard-actions';
import { StaffNav } from './staff-nav';
import styles from './admin.module.css';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireStaff();
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Brand />
        <strong>Staff console</strong>
        <div className={styles.identity}><span>{user.email}</span><b>{user.role}</b></div>
        <LogoutButton />
      </header>
      <div className={styles.body}>
        <StaffNav owner={user.role === 'owner'} />
        <main>{children}</main>
      </div>
    </div>
  );
}
