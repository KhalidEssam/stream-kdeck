import styles from './policy.module.css';

export const policies = [
  { href: '/privacy', label: 'Privacy policy' },
  { href: '/terms', label: 'Terms of service' },
];

export function PolicyLinks({ deletion = false }: { deletion?: boolean }) {
  return <nav className={styles.links} aria-label="KDeck policies">
    {policies.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
    {deletion && <a href="/delete-account">Delete account</a>}
  </nav>;
}
