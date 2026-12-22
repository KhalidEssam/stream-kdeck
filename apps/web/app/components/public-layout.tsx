import type { ReactNode } from 'react';
import { NavbarWrapper } from './navbar-wrapper';
import { Footer } from './footer';

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <NavbarWrapper />
      {children}
      <Footer />
    </>
  );
}
