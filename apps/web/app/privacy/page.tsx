import { PolicyPage } from '../components/policy-page';

export const metadata = { title: 'Privacy policy' };

export default function Privacy() {
  return <PolicyPage title="Privacy policy" effectiveDate="2026-12-21">
    <p>Rwaq Falak in Egypt operates the KDeck mobile app, desktop agent and website. We are responsible
      for the personal information we use to run these services. You can try the practice deck or use
      free local controls without an account. Update checks can still take place.</p>
    <p>Only pair a phone you trust. On a licensed desktop, pairing lets that phone view your screen
      and control your computer. You can revoke access from the desktop tray.</p>

    <h2>Pairing and controlling a desktop</h2>
    <p>With permission, the phone camera reads a short-lived QR code on your desktop. The scan is processed
      on the phone. We do not upload camera images for pairing. Local discovery uses nearby network
      addresses and desktop names. Each device stores pairing credentials so trusted phones can reconnect.
      The phone uses protected device storage for its keys.</p>
    <p>Paired devices exchange encrypted commands and responses. Free controls cover selected app launches,
      media and pointer input. A licensed deck can also exchange app names, icons, file paths, window titles,
      shortcuts, workflow settings and text that you choose to send. Commands can change files or paste
      text into the active window. The desktop keeps your deck and settings locally.</p>

    <h2>Live screen sharing and remote access</h2>
    <p>A phone paired for licensed controls can start Live without a new prompt on the computer each time.
      Live sends video of the selected display to the phone over WebRTC. The phone can switch displays,
      move the pointer and see notifications, documents or other people’s information. Close sensitive
      windows before sharing. Choose <strong>Stop sharing screen</strong> in the desktop tray to end the
      current session. Choose <strong>Forget all phones</strong> to revoke pairing. You can also withdraw
      camera or screen capture permissions where your device provides these settings.</p>

    <p>If you turn on remote access in the tray, previously paired phones on your
      account can control the computer over the internet. Cloudflare can relay encrypted commands and,
      when needed, screen video. Routing uses account and device identifiers and temporary credentials.
      Network services can see IP addresses, session timing and traffic sizes. Turn off remote access
      in the tray to end it immediately. Signing out on the phone alone may leave an open connection.</p>

    <h2>Accounts, billing and support</h2>
    <p>We use your email, account ID, verification records and session identifiers to sign you in,
      prevent abuse and protect your account. We store a password hash if you set a password.
      If you choose Google sign-in, Google verifies your identity and we use your Google account
      identifier and verified email to match your KDeck account. We use license records, desktop names
      and device fingerprints derived from computer and network hardware details to verify access and
      enforce activation limits.</p>
    <p>We use a session cookie on the website to keep you signed in. A regular account session lasts
      up to 30 days. A separate security cookie protects Google sign-in and expires after ten minutes.
      You can sign out or clear the cookies in your browser. The phone stores its
      sign-in session in protected storage.</p>
    <p>Cloudflare handles web traffic and Neon stores account data. Resend delivers sign-in and deletion emails.
      Paymob processes payments and subscription cancellations. We use order references, amounts, currency and
      payment status to reconcile billing. If you contact support, we receive your address, message and
      anything you attach to investigate your request.</p>

    <h2>Connections and updates</h2>
    <p>Spotify playback controls let KDeck read player state and change playback, volume or shuffle
      on your Spotify devices. When you connect an optional service, its authorization page shows the permissions requested.
      KDeck stores the account identifier, display name, permissions and encrypted access and refresh
      tokens. A cloud action sends its parameters through KDeck to that service. We keep the action type,
      time, outcome and limited result details. Disconnect in your dashboard under Account and review access in the provider’s
      settings. Actions already taken there can remain visible.</p>
    <p>Even before sign-in, the mobile app can check Expo for updates using an installation identifier,
      platform, runtime and update version. Microsoft Store handles downloads and updates for the
      Windows Store edition under the <a href="https://privacy.microsoft.com/en-us/privacystatement">Microsoft
      Privacy Statement</a>. Other desktop editions may check for updates directly.</p>

    <h2>Who receives your information</h2>
    <p>We use service providers for hosting, authentication, email, billing and delivery of the features
      described above. Services you choose to connect receive the information needed to carry out your
      requests. We do not sell personal information or share it for targeted advertising.</p>
    <p>Network providers receive IP addresses and request details to deliver services, identify errors
      and limit abuse. Providers may process or store information outside Egypt. KDeck uses HTTPS for
      its web API and protects control messages separately on the paired connection.</p>

    <h2>Keeping and deleting data</h2>
    <p>We keep account and license records while your account remains active.
      To <a href="/delete-account">delete your account</a>,
      verify your email and confirm deletion. This disables access and revokes sessions. We retain records
      needed to resolve billing or provider failures until cleanup finishes. Use your private receipt to
      check progress. On completion, we remove account, license, integration and usage records from
      our active database.</p>
    <p>Deletion codes expire after ten minutes. Deletion receipts and hashed billing references for
      reconciliation expire 90 days after completion. A revoked desktop session digest is kept for 90 days
      from confirmation to notify reconnecting desktops. Checkout records expire after 90 days or earlier
      on account removal. A scheduled cleanup removes expired records.</p>
    <p>The 90-day periods above do not apply to every copy. Security logs and backups can remain until
      the relevant provider rotates or expires them. Copies held in our former Supabase environment
      are separate from the active Neon database. Contact us to check on removal of older records.
      Support messages may be retained to address your request, resolve a dispute or meet legal
      obligations. Payment providers and connected services manage their own records separately.</p>
    <p>Uninstalling the app does not delete your account. Clear phone storage and remove local desktop data
      separately, especially on offline devices. Check for shared decks first. Files and clipboard contents
      on your computer remain under your control.</p>
    <h2>Your choices and rights</h2>
    <p>You can ask us for access to your information, a copy, a correction or deletion. You can also
      object to a use of your information, ask us to restrict it or withdraw consent for future use.
      Contact us below and tell us which request you want to make. We may need to verify your identity
      before acting. If you have a complaint, you can also contact your local data protection authority.</p>
    <p>We publish updates to this policy here and show the effective date at the top of the page.</p>
  </PolicyPage>;
}
