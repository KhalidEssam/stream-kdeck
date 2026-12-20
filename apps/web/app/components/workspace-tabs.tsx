'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function WorkspaceTabs({label, items}: {label: string; items: {href: string; label: string}[]}) {
  const path = usePathname();
  return (
    <nav className="workspace-tabs" aria-label={label}>
      {items.map(({href, label}, index) => (
        <Link key={href} href={href}
          aria-current={path === href || (index > 0 && path.startsWith(href + '/')) ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
