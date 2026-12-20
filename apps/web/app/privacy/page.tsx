import { PolicyPage } from '../components/policy-page';

export const metadata = { title: 'Privacy policy' };

export default function Privacy() {
  return <PolicyPage title="Privacy policy">
    <p>Rwaq Falak operates KDeck, a phone app, desktop agent and website. You can try the practice deck
      or pair for free local controls without an account. Account features, screen sharing and connected
      services involve additional data.</p>

    <h2>Pairing and controlling a desktop</h2>
    <p>With permission, the phone camera reads a short-lived QR code on your desktop. The scan is processed
      on the phone. Local discovery uses nearby network addresses and desktop names. Each device stores
      pairing credentials so trusted phones can reconnect. The phone uses protected device storage for its keys.</p>
    <p>Paired devices exchange encrypted commands and responses. Free controls cover selected app launches,
      media and pointer input. A licensed deck can also exchange app names, icons, file paths, window titles,
      shortcuts, workflow settings and text that you choose to send. Commands can change files or paste
      text into the active window. The desktop keeps your deck and settings locally.</p>

    <h2>Live screen sharing</h2>
    <p>After desktop approval, Live sends the selected screen to the paired phone over WebRTC. The phone can
      see notifications, documents and other people’s information and can control the pointer. Close sensitive
      windows first. Choose Stop sharing screen in the desktop tray to end Live. Choose Forget all phones
      to revoke pairing. You can withdraw camera or screen capture permissions in device settings.</p>

    <p>If remote access is available and you turn it on in the tray, previously paired phones on your
      account can control the computer over the internet. Cloudflare can relay encrypted commands and,
      when needed, screen video. Routing uses account and device identifiers and temporary credentials.
      Network services can see IP addresses, session timing and traffic sizes. Turn off remote access
      in the tray to end it immediately. Signing out on the phone alone may leave an open connection.</p>

    <h2>Accounts, billing and support</h2>
    <p>For sign-in we use your email, account ID, authentication method, verification records and session
      identifiers. We store a password hash if you set a password. Google processes Google sign-in when
      you choose it. We use license records, desktop names and device fingerprints to verify access and
      enforce activation limits. The phone keeps its sign-in session in protected storage.</p>
    <p>Cloudflare handles web traffic and Neon stores account data. Resend delivers sign-in and deletion emails.
      Paymob handles payments and subscription cancellation. We use order references, amounts, currency and
      payment status to reconcile billing. If you contact support, we receive your address, message and
      anything you attach to investigate your request.</p>

    <h2>Connections and updates</h2>
    <p>Spotify playback controls let KDeck read player state and change playback, volume or shuffle
      on your Spotify devices. When you connect an optional service, its authorization page shows the permissions requested.
      KDeck stores the account identifier, display name, permissions and encrypted access and refresh
      tokens. A cloud action sends its parameters through KDeck to that service. We keep the action type,
      time, outcome and limited result details. Disconnect in your dashboard under Account and review access in the provider’s
      settings. Actions already taken there can remain visible.</p>
    <p>Even before sign-in, the app can check Expo for updates using an installation identifier, platform,
      runtime and update version. The desktop can also check for updates. Network providers receive IP
      addresses and request details to deliver services, identify errors and limit abuse. Providers may
      process data outside Egypt. KDeck uses HTTPS for its web API and protects local control messages
      separately on the paired connection.</p>

    <h2>Keeping and deleting data</h2>
    <p>We keep account and license records while you use the account.
      To request access or correction, contact us below. To <a href="/delete-account">delete your account</a>,
      verify your email and confirm deletion. This disables access and revokes sessions. We retain records
      needed to resolve billing or provider failures until cleanup finishes. Use your private receipt to
      check progress. We remove account, license, integration and usage records on completion.</p>
    <p>Deletion codes expire after ten minutes. Deletion receipts and hashed billing references for
      reconciliation expire 90 days after completion. A revoked desktop session digest is kept for 90 days
      from confirmation to notify reconnecting desktops. Checkout records expire after 90 days or earlier
      on account removal. A scheduled cleanup removes expired records.</p>
    <p>Backup and log retention periods and the time to complete deletion are still under provider and
      legal review. Support correspondence and records kept independently by other services can outlast
      your account. Contact us about any unresolved request.</p>
    <p>Uninstalling the app does not delete your account. Clear phone storage and remove local desktop data
      separately, especially on offline devices. Check for shared decks first. Files and clipboard contents
      on your computer remain under your control.</p>
  </PolicyPage>;
}
