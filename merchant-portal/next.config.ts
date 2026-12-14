import type { NextConfig } from 'next';

/**
 * The browser talks to the backend through `/np-api/*`, proxied here, so the portal needs no CORS
 * configuration and the API origin can change per environment without a rebuild of client code.
 */
const API = process.env.NORTHPAY_API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [{ source: '/np-api/:path*', destination: `${API}/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
