import { publicMetadata } from '@/lib/seo';
import { SetupClient } from './setup-client';

export const dynamic = 'force-dynamic';
export const metadata = publicMetadata('/setup');

export default function SetupPage() {
  return <SetupClient />;
}
