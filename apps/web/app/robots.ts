import type { MetadataRoute } from 'next';
import { site } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    // Let crawlers see the noindex metadata on non-public HTML pages.
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/auth/'] },
    sitemap: new URL('/sitemap.xml', site).href,
  };
}
