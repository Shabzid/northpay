'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { currentSource, getSession, subscribe, type Role, type Source } from './api';
import { addDays, dhakaDate, formatBDT, type Lang } from './format';
import { translate, type I18nKey } from './i18n';
import type { Session } from './types';

export type RangePreset = 'today' | '7d' | '30d' | 'custom';
export interface DateRange {
  preset: RangePreset;
  from: string;
  to: string;
}

export function presetRange(preset: Exclude<RangePreset, 'custom'>, today = dhakaDate()): DateRange {
  const days = preset === 'today' ? 0 : preset === '7d' ? 6 : 29;
  return { preset, from: addDays(today, -days), to: today };
}

interface Toast {
  id: number;
  text: string;
  tone: 'success' | 'danger';
}

interface PortalCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: I18nKey) => string;
  money: (poisha: number | null | undefined, opts?: { signed?: boolean; compact?: boolean }) => string;
  range: DateRange;
  setRange: (r: DateRange) => void;
  source: Source;
  session: (role: Role) => Session | null;
  /** Bumped on sign-in/out and after mutations, so pages re-fetch. */
  version: number;
  refresh: () => void;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
}

const Ctx = createContext<PortalCtx | null>(null);

export function PortalProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  const [range, setRange] = useState<DateRange>(() => presetRange('30d'));
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const source = useSyncExternalStore(subscribe, currentSource, () => 'sandbox' as Source);
  // Re-render on sign-in / sign-out (they notify the same listeners). The server snapshot is '' so the first
  // client render matches the server HTML (signed out); the stored session appears right after hydration.
  const sessionKey = useSyncExternalStore(subscribe, () => `${getSession('merchant')?.token ?? ''}|${getSession('admin')?.token ?? ''}`, () => '');
  const session = useCallback((r: Role) => (sessionKey ? getSession(r) : null), [sessionKey]);

  useEffect(() => {
    const saved = window.localStorage.getItem('np.lang');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore of a saved preference
    if (saved === 'bn' || saved === 'en') setLangState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    window.localStorage.setItem('np.lang', l);
  }, []);
  const toast = useCallback((text: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts, { id, text, tone }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4_000);
  }, []);

  const value = useMemo<PortalCtx>(
    () => ({
      lang,
      setLang,
      t: (k) => translate(lang, k),
      money: (p, o) => formatBDT(p, { lang, ...o }),
      range,
      setRange,
      source,
      session,
      version,
      refresh: () => setVersion((v) => v + 1),
      toasts,
      toast,
    }),
    [lang, setLang, range, source, session, version, toasts, toast],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePortal(): PortalCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePortal outside PortalProvider');
  return c;
}

/** Loads data for a page and reloads when inputs, sign-in or `refresh()` change. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean; reload: () => void } {
  const { version } = usePortal();
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag for an async fetch
    setState((s) => ({ ...s, loading: true, error: null }));
    load().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (e: unknown) => live && setState((s) => ({ ...s, error: e instanceof Error ? e.message : 'Something went wrong', loading: false })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version, tick]);
  return { ...state, reload: () => setTick((x) => x + 1) };
}
