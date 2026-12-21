import { publicMetadata } from '@/lib/seo';
import { windowsStoreAvailable } from '@/lib/microsoft-store';
import { SetupClient } from './setup-client';

export const dynamic = 'force-dynamic';
export const metadata = publicMetadata('/setup');

export default async function SetupPage() {
  return <SetupClient storeAvailable={await windowsStoreAvailable()} />;
}
