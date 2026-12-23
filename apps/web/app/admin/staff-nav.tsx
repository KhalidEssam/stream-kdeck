'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './admin.module.css';

const sections = [
  ['', 'Overview', 'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z'],
  ['/users', 'Customers', 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21a8 7 0 0 1 16 0M17 4a4 4 0 0 1 0 8M19 15q3 1 3 6'],
  ['/licenses', 'Licenses', 'M14 14a6 6 0 1 0-4-4l-8 8v4h4v-3h3v-3h3zM16 8h.1'],
  ['/subscriptions', 'Subscriptions', 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18M7 15h3'],
  ['/platform', 'Platform', 'M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM16 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z'],
];

export function StaffNav({ owner }: { owner: boolean }) {
  const path = usePathname();
  return <nav className={styles.nav} aria-label="Staff">
    {sections.map(([section, title, icon]) => {
      if (section === '/platform' && !owner) return null;
      const href = '/admin' + section;
      return <Link key={href} href={href} aria-current={path === href || (section && path.startsWith(href + '/')) ? 'page' : undefined}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true"><path d={icon} /></svg>
        {title}
      </Link>;
    })}
  </nav>;
}
