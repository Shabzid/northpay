import { ArrowLeftRight, Banknote, LayoutDashboard, Landmark, Package, Scale, ShieldCheck, Smartphone, TabletSmartphone, UserCog } from 'lucide-react';
import type { Role } from '@/lib/api';
import type { I18nKey } from '@/lib/i18n';

export interface NavItem {
  href: string;
  key: I18nKey;
  icon: typeof LayoutDashboard;
}

export const NAV: Record<Role, NavItem[]> = {
  merchant: [
    { href: '/merchant', key: 'nav.overview', icon: LayoutDashboard },
    { href: '/merchant/transactions', key: 'nav.transactions', icon: ArrowLeftRight },
    { href: '/merchant/settlements', key: 'nav.settlements', icon: Banknote },
    { href: '/merchant/items', key: 'nav.items', icon: Package },
    { href: '/merchant/terminals', key: 'nav.terminals', icon: Smartphone },
  ],
  admin: [
    { href: '/admin/merchants', key: 'nav.merchants', icon: ShieldCheck },
    { href: '/admin/terminals', key: 'nav.fleet', icon: TabletSmartphone },
    { href: '/admin/clearing', key: 'nav.clearing', icon: Landmark },
    { href: '/admin/disputes', key: 'nav.disputes', icon: Scale },
    { href: '/admin/users', key: 'nav.users', icon: UserCog },
  ],
};
