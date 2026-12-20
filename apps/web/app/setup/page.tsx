import type { Metadata } from 'next';
import { NavbarWrapper } from '../components/navbar-wrapper';
import { Footer } from '../components/footer';
import { SetupClient } from './setup-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Download & Setup',
  description: 'Check KDeck availability, activate your license and pair your phone.',
};

export default function SetupPage() {
  return (
    <>
      <NavbarWrapper />
      <div className="public-layout-body">
        <SetupClient />
        <Footer />
      </div>
    </>
  );
}
