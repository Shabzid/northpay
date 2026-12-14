import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PortalProvider } from '@/lib/portal';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'NorthPay Portal', template: '%s · NorthPay' },
  description: 'NorthPay merchant dashboard and acquirer console: Tap to Pay and Bangla QR acceptance in Bangladesh.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <PortalProvider>{children}</PortalProvider>
      </body>
    </html>
  );
}
