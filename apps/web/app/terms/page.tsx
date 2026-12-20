import { PolicyPage } from '../components/policy-page';

export const metadata = { title: 'Terms of service' };

export default function Terms() {
  return <PolicyPage title="Terms of service">
    <p>These draft terms describe the KDeck app, desktop agent and website operated by Rwaq Falak.
      Use KDeck only if you can agree to these terms under applicable law and have permission to
      control the computer and connected accounts. If you act for an organization, you need its authority.</p>

    <h2>Free and licensed use</h2>
    <p>The practice deck simulates actions. Free local controls require a compatible desktop agent
      and a trusted network. They include selected app launches, media controls and a trackpad.
      Existing license holders can sign in to access their licensed features, including custom decks
      and workflows. A desktop license is tied to one active desktop at a time. Contact support if
      you need help changing devices.</p>
    <p>Use the software for your own authorized devices and accounts. Keep keys and pairing codes private.
      Do not resell access, share a license to bypass device limits or defeat security checks.</p>

    <h2>Control and screen sharing</h2>
    <p>Pair only phones you trust. Review shortcuts, commands and workflow steps before running them.
      They may send input immediately, change files or interact with other services. Get permission
      before showing another person’s content. Stop sharing from the desktop tray and use Forget all
      phones if a paired phone is lost or no longer trusted.</p>
    <p>If remote access is available, enabling it allows previously paired phones to control the
      desktop over the internet. Disable it in the tray when you finish.</p>
    <p>Do not use KDeck to monitor someone without permission, compromise devices, send spam, harass
      others, bypass access restrictions or violate another person’s rights. We may restrict access
      to address misuse or security risks. Contact support to dispute a restriction.</p>

    <h2>Connected services</h2>
    <p>Optional services have their own terms, permissions and availability. Review the destination
      and account before confirming an action. Disconnecting stops future access through that connection.
      You may need to revoke access or undo earlier changes directly with the provider.</p>

    <h2>Billing and cancellation</h2>
    <p>Free controls have no recurring charge. Existing desktop licenses are one-time purchases.
      A separate subscription may renew at the price and interval in your original confirmation until
      cancelled. New sales are paused. Generative tools are unavailable in this release.</p>
    <p>Use the Billing section of your web dashboard to manage an existing subscription.
      Contact support if you cannot sign in, cannot confirm cancellation, were charged unexpectedly
      or want to request a refund. Keep your billing confirmation. These terms do not limit mandatory
      consumer rights.</p>

    <h2>Ending use</h2>
    <p>You can unpair devices and uninstall KDeck at any time. Signing out or uninstalling leaves your
      account and any subscription in place. <a href="/delete-account">Deleting your account</a>
      permanently ends access to your license and starts subscription cancellation and data removal.
      Check your deletion receipt for unresolved steps. The <a href="/privacy">privacy policy</a>
      explains what remains on your devices and what we retain.</p>
  </PolicyPage>;
}
