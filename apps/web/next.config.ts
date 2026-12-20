import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      { source: '/privacy-policy', destination: '/privacy', permanent: true },
      { source: '/terms-of-service', destination: '/terms', permanent: true },
      { source: '/account-deletion', destination: '/delete-account', permanent: true },
    ];
  },
  async headers() {
    // Google Identity Services needs the referrer for HTTP localhost testing.
    return [{
      source: '/login',
      headers: [
        { key: 'Referrer-Policy', value: process.env.NODE_ENV === 'development'
          ? 'no-referrer-when-downgrade' : 'strict-origin-when-cross-origin' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
      ],
    }];
  },
  // Next traces pg's Node stub. Workers resolve the workerd socket implementation.
  outputFileTracingIncludes: {
    '/*': ['../../node_modules/pg-cloudflare/dist/index.js'],
  },
};

export default nextConfig;
