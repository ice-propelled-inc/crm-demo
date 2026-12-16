/* Command palette (Ctrl+K / Cmd+K): go to a page, start a demo scenario, change the theme, the language and the
   interface settings. Arrow keys move, Enter runs, Esc closes. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import {
  AudioLines, CalendarDays, CalendarCheck, ClipboardList, CornerDownLeft, Database, Languages, LayoutDashboard, ListChecks,
  MessagesSquare, Moon, PlayCircle, Search, Smartphone, Sparkles, Sun, UsersRound,
} from 'lucide-react';
import { useApp } from '@/store/app';
import { FX, useUi } from '@/store/ui';
import { startScenario } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels, useRole } from '@/hooks';
import { navigate, type View } from '@/lib/router';
import { Replay, scenarioLabel } from '@/demo/replay';
import { cn } from '@/lib/cn';

interface Item { id: string; group: string; label: string; icon: ReactNode; hint?: string; run: () => void }

export function CommandPalette() {
  const { t, lang } = useI18n();
  const L = useLabels();
  const open = useUi(s => s.cmdkOpen);
  const { theme, setTheme, setLang, setPhoneOpen, autoOpenBooking, setAutoOpenBooking, fx, setFx } = useUi();
  const mode = useApp(s => s.mode);
  const role = useRole();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const close = () => useUi.setState({ cmdkOpen: false });

  // Ctrl+K / Cmd+K anywhere on the desk.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); useUi.setState(s => ({ cmdkOpen: !s.cmdkOpen })); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => { if (open) { setQ(''); setSel(0); } }, [open]);

  const items = useMemo<Item[]>(() => {
    const go = (v: View) => () => navigate(v);
    const pages: [View, string, ReactNode][] = [
      ['overview', t('nav.overview'), <LayoutDashboard />],
      ['live', t('nav.live'), <AudioLines />],
      ['conversations', t('nav.conversations'), <MessagesSquare />],
      ['tasks', t('nav.tasks'), <ListChecks />],
      ['appointments', L('bookings'), <ClipboardList />],
      ['schedule', t('nav.schedule'), <CalendarDays />],
      ['assistant', t('nav.assistant'), <Sparkles />],
      ['data', t('nav.data', { business: L('business') }), <Database />],
    ];
    if (mode === 'live' && role === 'owner') pages.push(['users', t('nav.users'), <UsersRound />]);
    const out: Item[] = pages.map(([v, label, icon]) => ({ id: `go-${v}`, group: t('cmdk.pages'), label, icon, run: go(v) }));
    if (mode === 'demo') {
      for (const sc of Replay.scenarios()) {
        out.push({ id: `sc-${sc.id}`, group: t('cmdk.scenarios'), label: scenarioLabel(sc, lang), icon: <PlayCircle />, run: () => startScenario(sc.id) });
      }
    }
    out.push(
      { id: 'phone', group: t('cmdk.actions'), label: t('nav.expand'), icon: <Smartphone />, run: () => setPhoneOpen(true) },
      { id: 'theme', group: t('cmdk.actions'), label: t('theme.toggle'), icon: theme === 'dark' ? <Sun /> : <Moon />,
        hint: theme === 'dark' ? t('cmdk.dark') : t('cmdk.light'), run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
      { id: 'lang', group: t('cmdk.actions'), label: t('lang.toggle'), icon: <Languages />, hint: lang.toUpperCase(), run: () => setLang(lang === 'ru' ? 'en' : 'ru') },
      { id: 'autoopen', group: t('cmdk.settings'), label: t('settings.autoOpenBooking'), icon: <CalendarCheck />,
        hint: autoOpenBooking ? t('cmdk.on') : t('cmdk.off'), run: () => setAutoOpenBooking(!autoOpenBooking) },
      ...FX.map(k => ({ id: `fx-${k}`, group: t('cmdk.settings'), label: t(`settings.fx.${k}`), icon: <Sparkles />,
        hint: fx[k] ? t('cmdk.on') : t('cmdk.off'), run: () => setFx(k, !fx[k]) })),
    );
    return out;
  }, [t, L, lang, mode, role, theme, autoOpenBooking, fx, setTheme, setLang, setPhoneOpen, setAutoOpenBooking, setFx]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? items.filter(i => `${i.label} ${i.group}`.toLowerCase().includes(s)) : items;
  }, [items, q]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const run = (i: Item | undefined) => { if (!i) return; close(); i.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(v => Math.min(shown.length - 1, v + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(v => Math.max(0, v - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(shown[sel]); }
  };

  let lastGroup = '';
  return (
    <DialogPrimitive.Root open={open} onOpenChange={v => useUi.setState({ cmdkOpen: v })}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/40 backdrop-blur-sm" />
        <DialogPrimitive.Content
          onKeyDown={onKey}
          className="vm-glass fixed top-[14vh] left-1/2 z-[81] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line shadow-pop outline-none"
        >
          <DialogPrimitive.Title className="sr-only">{t('cmdk.title')}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{t('cmdk.hint')}</DialogPrimitive.Description>
          <div className="flex items-center gap-2.5 border-b border-line px-4">
            <Search className="size-4 shrink-0 text-muted" />
            <input
              autoFocus
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder={t('cmdk.placeholder')}
              role="combobox"
              aria-expanded="true"
              aria-controls="cmdk-list"
              aria-activedescendant={shown[sel] ? `cmdk-${shown[sel].id}` : undefined}
              className="h-12 min-w-0 flex-1 bg-transparent text-[14.5px] text-fg outline-none placeholder:text-muted"
            />
            <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted">Esc</kbd>
          </div>
          <div ref={list} id="cmdk-list" role="listbox" className="max-h-[min(420px,60vh)] overflow-y-auto p-1.5">
            {shown.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-muted">{t('cmdk.empty')}</div>}
            {shown.map((i, n) => {
              const head = i.group !== lastGroup ? (lastGroup = i.group) : null;
              return (
                <div key={i.id}>
                  {head && <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">{head}</div>}
                  <div
                    id={`cmdk-${i.id}`}
                    data-i={n}
                    role="option"
                    aria-selected={n === sel}
                    onMouseMove={() => setSel(n)}
                    onClick={() => run(i)}
                    className={cn('flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] [&_svg]:size-4',
                      n === sel ? 'bg-peach text-brand-fg' : 'text-fg-2')}
                  >
                    <span className={n === sel ? 'text-brand-fg' : 'text-muted'}>{i.icon}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{i.label}</span>
                    {i.hint && <span className={cn('text-xs', n === sel ? 'text-brand-fg/80' : 'text-muted')}>{i.hint}</span>}
                    {n === sel && <CornerDownLeft className="opacity-70" />}
                  </div>
                </div>
              );
            })}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
