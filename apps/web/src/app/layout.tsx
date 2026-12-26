import '@fontsource-variable/inter';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { t } from '@/i18n';

export const metadata: Metadata = {
  title: { default: t('app.name'), template: `%s · ${t('app.name')}` },
  description: t('app.tagline'),
  // The application is private: keep it out of search indexes.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#172033',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Pages are rendered per request so the CSP nonce from src/proxy.ts can be applied.
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
