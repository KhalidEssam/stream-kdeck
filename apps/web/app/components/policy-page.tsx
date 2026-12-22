import type { ReactNode } from 'react';
import { PolicyLinks } from './policy-links';
import styles from './policy.module.css';

export function PolicyPage({ title, children, effectiveDate }: {
  title: string;
  children: ReactNode;
  effectiveDate?: string;
}) {
  return <main className={styles.page}>
    <header>
      <span>KDeck · Rwaq Falak</span>
      <h1>{title}</h1>
      <p>{effectiveDate
        ? <>Egypt · Effective <time dateTime={effectiveDate}>{new Date(effectiveDate).toLocaleDateString('en-GB', {
            dateStyle: 'long', timeZone: 'UTC',
          })}</time></>
        : <>Review draft · Egypt · <time dateTime="2026-12-20">20 December 2026</time></>}</p>
      <PolicyLinks deletion />
    </header>
    {children}
    <footer>
      <h2>Contact Rwaq Falak</h2>
      <p>For help with KDeck, privacy requests or a complaint, email <a href="mailto:support@kdeck.rwaq.app">support@kdeck.rwaq.app</a>.
        Keep passwords, verification codes, payment details, license keys and private receipt links out of your message.</p>
      <a href="/app/setup">Desktop setup and pairing guide</a>
    </footer>
  </main>;
}
