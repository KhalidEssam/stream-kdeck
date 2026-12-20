import { PolicyLinks } from '../components/policy-links';
import { requireSession } from '@/lib/auth/session';
import { PasswordSetupForm } from '../dashboard/dashboard-actions';

export default async function SetupPassword() {
  const session = await requireSession();
  return (
    <main className="status-page">
      <section className="status-card">
        <h1>Set your password</h1>
        <p>{session.user.email}</p>
        {session.user.scope === 'google'
          ? <a href="/login">Sign in by email to set your password</a>
          : <PasswordSetupForm required />}
        <PolicyLinks deletion />
      </section>
    </main>
  );
}
