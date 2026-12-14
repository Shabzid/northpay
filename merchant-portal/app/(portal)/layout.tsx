import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';

// Render per request: the default date range (last 30 days, Asia/Dhaka) must not be frozen at build time.
export const dynamic = 'force-dynamic';

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
