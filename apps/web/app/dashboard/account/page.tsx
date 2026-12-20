import { PolicyLinks } from '../../components/policy-links';
import { sql } from '@/lib/db';
import { requireSession } from '@/lib/auth/session';
import { DeleteAccountButton, DisconnectService, PasswordSetupForm } from '../dashboard-actions';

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
    <section className="panel workspace-panel">
      <h2>Account</h2>
      <div className="detail-list">
        <div>
          <span>Email</span>
          <strong>{session.user.email ?? 'not available'}</strong>
        </div>
      </div>
      <p className="fine-print">
        Email changes require a fresh verification and are planned for a later pass.
      </p>
      <div className="danger-zone">
        <h3>{passwordRequired ? 'Create password' : 'Password'}</h3>
        {session.user.scope === 'google' ? (
          <p><a href="/login">Sign in by email</a> to set or change your password.</p>
        ) : <>
        <p>
          {passwordRequired
            ? 'Your account was signed in by email link. Create a password to use the default sign-in method next time.'
            : 'Create or update the password used for email and password sign-in.'}
        </p>
        <PasswordSetupForm required={passwordRequired} />
        </>}
      </div>
      {connections.length > 0 && <div className="danger-zone">
        <h3>Connected services</h3>
        <p>You can remove access even if a plugin is unavailable. Review permissions in each service too.</p>
        {connections.map(service => <DisconnectService key={service.slug} {...service} />)}
      </div>}
      <div className="danger-zone">
        <h3>Danger zone</h3>
        <p>Review data removal, license loss and subscription cancellation before confirming by email.</p>
        <DeleteAccountButton />
      </div>
      <PolicyLinks />
    </section>
  );
}
