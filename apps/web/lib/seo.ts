import type { Metadata } from 'next';
import { getSiteUrl } from './env';

// Keep development callback URLs separate from the public URLs shared by crawlers.
const configured = new URL(getSiteUrl());
export const site = new URL(
  configured.protocol === 'https:' ? configured.origin : 'https://kdeck.rwaq.app',
);

export const pages = {
  '/': {
    title: 'KDeck – Control Your Desktop From Your Phone',
    description: 'Turn your phone into a custom control deck for Windows or macOS. Launch apps, run keyboard shortcuts, automate workflows and mix audio over Wi-Fi.',
    image: '/kdeck-social.png',
    alt: 'KDeck mobile control deck with shortcuts for streaming, recording and audio mixing',
  },
  '/setup': {
    title: 'KDeck Setup Guide – Downloads and Phone Pairing',
    description: 'Check KDeck downloads for Windows, macOS, iPhone and Android. Activate the desktop agent, pair your phone over Wi-Fi and add your first shortcut.',
    image: '/kdeck-setup.png',
    alt: 'KDeck setup guide with a connected phone showing an editing control deck',
  },
};

export function publicMetadata(path: keyof typeof pages): Metadata {
  const { title, description, image, alt } = pages[path];
  const url = new URL(path, site);
  const preview = { url: new URL(image, site), width: 1200, height: 630, type: 'image/png', alt };
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, 'max-image-preview': 'large' },
    openGraph: {
      type: 'website', siteName: 'KDeck', locale: 'en_US',
      url, title, description, images: [preview],
    },
    twitter: { card: 'summary_large_image', title, description, images: [preview] },
  };
}
