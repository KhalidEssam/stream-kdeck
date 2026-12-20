import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Next traces pg's Node stub. Workers resolve the workerd socket implementation.
  outputFileTracingIncludes: {
    '/*': ['../../node_modules/pg-cloudflare/dist/index.js'],
  },
};

export default nextConfig;
