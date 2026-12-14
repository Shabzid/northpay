'use client';

import { ChevronsLeft, ChevronsRight, Database, LogIn, LogOut, Radio, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppIcon, Wordmark } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { backendMode, signOut, type BackendMode, type Role } from '@/lib/api';
import { cn } from '@/lib/cn';
import { presetRange, usePortal, type RangePreset } from '@/lib/portal';
import { NAV } from './nav';

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const role: Role = path.startsWith('/admin') ? 'admin' : 'merchant';
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn('sticky top-0 flex h-screen shrink-0 flex-col print:hidden border-r border-line bg-surface-sidebar transition-[width] duration-150', collapsed ? 'w-16' : 'w-60')}
        aria-label="Primary"
      >
        <div className={cn('flex h-14 items-center gap-2 border-b border-line px-4', collapsed && 'justify-center px-0')}>
          {collapsed ? (
            <AppIcon className="h-8" />
          ) : (
            <div className="leading-tight">
              <Wordmark className="h-7" />
              <div className="mt-0.5 text-[11px] text-ink-muted">{role === 'admin' ? 'Acquirer console' : 'Merchant portal'}</div>
            </div>
          )}
        </div>
        <SideNav role={role} collapsed={collapsed} />
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex h-11 items-center gap-2 border-t border-line px-4 text-xs text-ink-muted hover:text-ink"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight size={16} className="mx-auto" /> : <ChevronsLeft size={16} />}
          {!collapsed && <CollapseLabel />}
        </button>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar role={role} />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-6">{children}</main>
      </div>
      <Toasts />
    </div>
  );
}

function CollapseLabel() {
  const { t } = usePortal();
  return <span>{t('nav.collapse')}</span>;
}

function SideNav({ role, collapsed }: { role: Role; collapsed: boolean }) {
  const path = usePathname();
  const { t } = usePortal();
  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
      {NAV[role].map((item) => {
        const active = item.href === '/merchant' ? path === '/merchant' : path.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            title={collapsed ? t(item.key) : undefined}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-9 items-center gap-3 rounded-md px-3 text-sm transition-colors',
              collapsed && 'justify-center px-0',
              active ? 'bg-white font-medium text-ink shadow-sm ring-1 ring-line' : 'text-ink-muted hover:bg-white/70 hover:text-ink',
            )}
          >
            <Icon size={16} className={active ? 'text-brand' : undefined} />
            {!collapsed && <span className="truncate">{t(item.key)}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

function TopBar({ role }: { role: Role }) {
  const router = useRouter();
  const { t, lang, setLang, range, setRange, source, session } = usePortal();
  const [mode, setMode] = useState<BackendMode>('unknown');
  useEffect(() => {
    let on = true;
    void backendMode().then((m) => on && setMode(m));
    return () => {
      on = false;
    };
  }, []);
  // "Live API" only when the backend says it is not in sandbox mode; otherwise the API is labelled sandbox.
  const badge = source !== 'live' ? 'seed' : mode === 'production' ? 'live' : 'sandboxApi';
  const s = session(role);
  const [customOpen, setCustomOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-14 print:hidden items-center gap-3 border-b border-line bg-white/95 px-6 backdrop-blur">
      <GlobalSearch role={role} />
      <div className="ml-auto flex items-center gap-3">
        <div className="relative flex items-center gap-2">
          <Segmented
            label="Date range"
            size="sm"
            value={range.preset}
            onChange={(p: RangePreset) => {
              if (p === 'custom') return setCustomOpen((o) => !o);
              setCustomOpen(false);
              setRange(presetRange(p));
            }}
            options={[
              { value: 'today', label: t('range.today') },
              { value: '7d', label: t('range.7d') },
              { value: '30d', label: t('range.30d') },
              { value: 'custom', label: t('range.custom') },
            ]}
          />
          {customOpen && (
            <div className="absolute right-0 top-9 z-40 flex items-center gap-2 rounded-md border border-line bg-white p-3 shadow-lg">
              <Input type="date" aria-label="From" className="h-8 w-36" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ preset: 'custom', from: e.target.value, to: range.to })} />
              <span className="text-xs text-ink-muted">→</span>
              <Input type="date" aria-label="To" className="h-8 w-36" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ preset: 'custom', from: range.from, to: e.target.value })} />
              <Button size="sm" onClick={() => setCustomOpen(false)}>
                OK
              </Button>
            </div>
          )}
        </div>
        <Segmented label="Language" size="sm" value={lang} onChange={setLang} options={[{ value: 'en', label: 'EN' }, { value: 'bn', label: 'বাংলা' }]} />
        <Segmented
          label="Role"
          size="sm"
          value={role}
          onChange={(r: Role) => router.push(r === 'admin' ? '/admin/merchants' : '/merchant')}
          options={[
            { value: 'merchant', label: t('role.merchant') },
            { value: 'admin', label: t('role.admin') },
          ]}
        />
        <span
          className={cn(
            'hidden items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium lg:inline-flex',
            badge === 'live' ? 'bg-success/10 text-success' : badge === 'sandboxApi' ? 'bg-brand/10 text-brand' : 'bg-warning/15 text-warning-ink',
          )}
          title={
            badge === 'live'
              ? 'Data from the NorthPay production API'
              : badge === 'sandboxApi'
                ? 'Data from the NorthPay API in sandbox mode: no real money moves'
                : 'Not signed in or API unreachable: showing sandbox seed data'
          }
        >
          {source === 'live' ? <Radio size={12} /> : <Database size={12} />}
          {t(badge === 'live' ? 'source.live' : badge === 'sandboxApi' ? 'source.sandboxApi' : 'source.sandbox')}
        </span>
        {s ? (
          <div className="flex items-center gap-2">
            <div className="hidden text-right leading-tight xl:block">
              <div className="text-xs font-medium text-ink">{s.name}</div>
              <div className="text-[11px] text-ink-muted">{s.detail}</div>
            </div>
            <Button variant="ghost" size="icon" aria-label={t('action.signOut')} title={t('action.signOut')} onClick={() => signOut(role)}>
              <LogOut size={16} />
            </Button>
          </div>
        ) : (
          <Button size="sm" onClick={() => router.push(`/login?role=${role}`)}>
            <LogIn size={14} /> {t('action.signIn')}
          </Button>
        )}
      </div>
    </header>
  );
}

/** "/" focuses search. Matches pages by name; anything else searches transactions (RRN, last 4, auth code). */
function GlobalSearch({ role }: { role: Role }) {
  const router = useRouter();
  const { t } = usePortal();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const pages = useMemo(() => [...NAV.merchant, ...NAV.admin].filter((n) => q && t(n.key).toLowerCase().includes(q.toLowerCase())), [q, t]);
  const go = (href: string) => {
    setQ('');
    setOpen(false);
    ref.current?.blur();
    router.push(href);
  };
  const searchTxns = () => go(`/merchant/transactions?q=${encodeURIComponent(q.trim())}`);

  return (
    <div className="relative w-full max-w-sm">
      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
      <Input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && q.trim()) {
            if (pages[0]) go(pages[0].href);
            else searchTxns();
          }
          if (e.key === 'Escape') ref.current?.blur();
        }}
        placeholder={t('search.placeholder')}
        aria-label="Search"
        className="h-8 bg-surface-muted pl-8 pr-8"
      />
      <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line bg-white px-1.5 text-[10px] text-ink-muted">/</kbd>
      {open && q.trim() && (
        <div className="absolute left-0 top-10 z-40 w-full overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {pages.map((p) => (
            <button key={p.href} type="button" onMouseDown={() => go(p.href)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-muted">
              <p.icon size={14} className="text-ink-muted" /> {t(p.key)}
            </button>
          ))}
          {role === 'merchant' && (
            <button type="button" onMouseDown={searchTxns} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-muted">
              <Search size={14} className="text-ink-muted" /> Transactions matching “{q.trim()}”
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Toasts() {
  const { toasts } = usePortal();
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className={cn('rounded-md px-4 py-2.5 text-sm text-white shadow-lg', x.tone === 'success' ? 'bg-ink' : 'bg-danger')}>
          {x.text}
        </div>
      ))}
    </div>
  );
}
