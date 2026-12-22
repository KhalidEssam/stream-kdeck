import { policies } from './policy-links';
import { Brand } from './brand';
import Link from 'next/link';

const FOOTER_LINKS = [
  {
    heading: 'Product',
    links: [
      { href: '/#features', label: 'Features' },
      { href: '/#pricing',  label: 'Pricing' },
      { href: '/setup#download', label: 'Download' },
      { href: '/setup#install', label: 'Setup guide' },
    ],
  },
  {
    heading: 'Account',
    links: [
      ...policies,
      { href: '/delete-account', label: 'Delete account' },
      { href: '/dashboard',         label: 'Customer portal' },
      { href: '/dashboard/license', label: 'View license key' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-shell">
        <div className="footer-top">
          {/* Brand column */}
          <div className="footer-brand-col">
            <Brand />
            <p className="footer-tagline">
              Control your desktop from your phone.
            </p>
          </div>

          {/* Link columns */}
          {FOOTER_LINKS.map((col) => (
            <div key={col.heading} className="footer-link-col">
              <p className="footer-col-heading">{col.heading}</p>
              <ul>
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="footer-link">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="footer-bottom">
          <p>&copy; {new Date().getFullYear()} KDeck. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
