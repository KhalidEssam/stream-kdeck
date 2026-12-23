import { PolicyLinks } from '../../components/policy-links';
import { sql } from '@/lib/db';
import { requireSession } from '@/lib/auth/session';
import { DeleteAccountButton, DisconnectService, PasswordSetupForm } from '../dashboard-actions';
import styles from '../dashboard.module.css';

export const metadata = { title: 'Your account' };

export default async function AccountPage({
  searchParams,
}: {
  searchParams?: Promise<{ password?: string }>;
}) {
  const session = await requireSession();
  const connections = session.user.scope === 'support' ? [] : await sql<{ slug: string; name: string }>`
    SELECT p.slug,p.name FROM kdeck.user_cloud_connection_tokens t
    JOIN kdeck.integration_plugins p ON p.id=t.plugin_id WHERE t.user_id=${session.user.sub}
    ORDER BY p.name`;
  const params = await searchParams;
  const passwordRequired = params?.password === 'required';

  return (
    <section className={styles.page}>
      <h1>Account</h1>
      <section className={styles.panel}>
        <h2>Sign-in details</h2>
        <dl><div><dt>Email</dt><dd>{session.user.email ?? 'Unavailable'}</dd></div></dl>
        {session.user.scope !== 'support' && (
          <details open={passwordRequired}>
            <summary>{passwordRequired || !session.user.passwordSet ? 'Create password' : 'Change password'}</summary>
            {session.user.scope === 'google'
              ? <p><a href="/login">Sign in by email</a> to set or change your password.</p>
              : <>
                <p>Use at least 8 characters. Saving signs you out of other web and mobile sessions.</p>
                <PasswordSetupForm required={passwordRequired} />
              </>}
          </details>
        )}
      </section>
      {session.user.scope !== 'support' && <>
        <section className={styles.panel}>
          <h2>Connected services</h2>
          {connections.length === 0 ? <p>No cloud services connected.</p> : <>
            <p>Disconnect a service from all your devices. You can also review access in the service’s own settings.</p>
            <div className="inline-actions">
              {connections.map(service => <DisconnectService key={service.slug} {...service} />)}
            </div>
          </>}
        </section>
        <details className={styles.deletion}>
          <summary>Delete account</summary>
          <p>Deleting your account removes your license and cancels subscriptions. Review the details before confirming by email.</p>
          <DeleteAccountButton />
        </details>
      </>}
      <PolicyLinks />
    </section>
  );
}
