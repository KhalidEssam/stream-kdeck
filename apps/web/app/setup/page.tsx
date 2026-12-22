import { publicMetadata } from '@/lib/seo';
import { PublicLayout } from '../components/public-layout';
import { SetupGuide } from './setup-client';

export const dynamic = 'force-dynamic';
export const metadata = publicMetadata('/setup');

export default function SetupPage() {
  return (
    <PublicLayout>
      <SetupGuide />
    </PublicLayout>
  );
}
