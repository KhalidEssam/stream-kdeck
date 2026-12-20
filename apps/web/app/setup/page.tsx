import { publicMetadata } from '@/lib/seo';
import { NavbarWrapper } from '../components/navbar-wrapper';
import { Footer } from '../components/footer';
import { SetupClient } from './setup-client';

export const dynamic = 'force-dynamic';

export const metadata = publicMetadata('/setup');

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
