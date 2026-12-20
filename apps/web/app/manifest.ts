import type { MetadataRoute } from 'next';
import { pages } from '@/lib/seo';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KDeck',
    short_name: 'KDeck',
    description: pages['/'].description,
    start_url: '/',
    display: 'browser',
    background_color: '#0d0d13',
    theme_color: '#0d0d13',
    icons: [
      { src: '/icon.png', sizes: '192x192', type: 'image/png' },
      { src: '/kdeck-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
