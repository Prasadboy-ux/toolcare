import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

// One .env at the repository root is the single source of local configuration.
loadEnvConfig(path.resolve(import.meta.dirname, '../..'));

const isProduction = process.env.NODE_ENV === 'production';
const isHttpsProduction = isProduction && (process.env.APP_URL?.startsWith('https://') ?? false);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@toolcare/domain', '@toolcare/db'],
  serverExternalPackages: ['pg', 'pino', '@node-rs/argon2', 'nodemailer'],
  outputFileTracingRoot: path.resolve(import.meta.dirname, '../..'),
  async headers() {
    // The Content-Security-Policy is set per request in src/proxy.ts because it carries a nonce.
    const headers = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'X-DNS-Prefetch-Control', value: 'off' },
      { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      },
    ];
    if (isHttpsProduction) {
      headers.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains',
      });
    }
    return [{ source: '/:path*', headers }];
  },
};

export default nextConfig;
