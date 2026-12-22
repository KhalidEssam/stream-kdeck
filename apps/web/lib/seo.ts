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
    description: 'Control your Windows PC from Android with KDeck. Try a wireless trackpad, preview Live screen viewing and explore custom shortcuts. Android is invite-only.',
    image: '/kdeck-social.png',
    alt: 'KDeck shortcut grid on an Android phone beside a Windows PC',
  },
  '/setup': {
    title: 'KDeck Setup Guide – Downloads and Phone Pairing',
    description: 'Pair your phone with KDeck Agent over Wi-Fi, try local controls, manage permissions and stop screen sharing.',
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
