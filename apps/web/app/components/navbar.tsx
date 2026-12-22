'use client';

import { Brand } from './brand';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';

const NAV_LINKS = [
  { href: '/#features', label: 'Features' },
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#pricing', label: 'Pricing' },
  { href: '/#faq', label: 'FAQ' },
];

interface NavbarProps {
  isLoggedIn?: boolean;
}

export function Navbar({ isLoggedIn = false }: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const setupHref = pathname === '/setup' ? '/setup#download' : '/setup';
  const shouldReduceMotion = useReducedMotion();
  const isPublicPage = !pathname.startsWith('/dashboard') && !pathname.startsWith('/admin');

  if (!isPublicPage) return null;

  return (
    <header className="navbar" onKeyDown={(event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        event.currentTarget.querySelector<HTMLButtonElement>('.navbar-burger')?.focus();
      }
    }}>
      <div className="navbar-shell">
        <Brand />

        {/* Desktop nav */}
        <nav className="navbar-links" aria-label="Primary">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="navbar-link">
              {link.label}
            </Link>
          ))}
        </nav>

        {/* CTA */}
        <div className="navbar-actions">
          {isLoggedIn ? (
            <Link href="/dashboard" className="navbar-cta-ghost">
              Dashboard
            </Link>
          ) : (
            <Link href="/login" className="navbar-cta-ghost">
              Sign in
            </Link>
          )}
          <Link href={setupHref} className="navbar-cta">
            Get KDeck
          </Link>

          {/* Mobile hamburger */}
          <button
            className="navbar-burger"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <motion.span
              className="burger-line"
              animate={menuOpen ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
            />
            <motion.span
              className="burger-line"
              animate={menuOpen ? { opacity: 0 } : { opacity: 1 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.15 }}
            />
            <motion.span
              className="burger-line"
              animate={menuOpen ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
            />
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className="mobile-menu"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
          >
            <nav aria-label="Mobile navigation">
              {NAV_LINKS.map((link, i) => (
                <motion.div
                  key={link.href}
                  initial={shouldReduceMotion ? false : { opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: shouldReduceMotion ? 0 : i * 0.06, duration: shouldReduceMotion ? 0 : 0.2 }}
                >
                  <Link
                    href={link.href}
                    className="mobile-menu-link"
                    onClick={() => setMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                </motion.div>
              ))}
              <div className="mobile-menu-actions">
                {isLoggedIn ? (
                  <Link href="/dashboard" className="navbar-cta-ghost mobile-full" onClick={() => setMenuOpen(false)}>
                    Dashboard
                  </Link>
                ) : (
                  <Link href="/login" className="navbar-cta-ghost mobile-full" onClick={() => setMenuOpen(false)}>
                    Sign in
                  </Link>
                )}
                <Link href={setupHref} className="navbar-cta mobile-full" onClick={() => setMenuOpen(false)}>
                  Get KDeck
                </Link>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
