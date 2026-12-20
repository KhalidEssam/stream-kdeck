import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, Figtree } from 'next/font/google';
import { site } from '@/lib/seo';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const figtree = Figtree({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: site,
  applicationName: 'KDeck',
  title: { default: 'KDeck', template: '%s · KDeck' },
  // Only public pages opt into indexing and supply canonical and sharing URLs.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#0d0d13', colorScheme: 'dark' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${barlowCondensed.variable} ${figtree.variable}`}>
      <body>{children}</body>
    </html>
  );
}
