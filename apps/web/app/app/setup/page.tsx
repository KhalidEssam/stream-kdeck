import { SetupGuide } from '../../setup/setup-client';

// Android help and policy links share this standalone, non-commercial guide.
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Desktop setup and pairing',
  robots: { index: false, follow: false },
};

export default function AppSetupPage() {
  return <SetupGuide standalone />;
}
