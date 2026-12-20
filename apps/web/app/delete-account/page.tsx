import { PolicyLinks } from '../components/policy-links';
import DeletionForm from './deletion-form';
import styles from './deletion.module.css';

export const metadata = { title: 'Delete your account' };

export default function DeleteAccount() {
  return <main className={styles.page}>
    <header><span className={styles.brand}>KDeck</span> / Account help</header>
    <DeletionForm />
    <footer>
      <strong>Need help or lost access to your email?</strong>
      <p>Contact <a href="mailto:support@kdeck.rwaq.app">support@kdeck.rwaq.app</a> for identity verification or billing help.
        Never email a password, license key or verification code.</p>
      <details>
        <summary>Remove data from offline devices</summary>
        <p>Reconnect each desktop to receive the deletion notice. On a disconnected PC, quit KDeck Agent and remove
          its KDeck user data folder after checking for shared decks. On Android, clear KDeck storage in Settings.
          Disconnect KDeck in each linked service. Files, clipboard contents and actions already sent to other services
          must be removed there.</p>
      </details>
      <PolicyLinks />
    </footer>
  </main>;
}
