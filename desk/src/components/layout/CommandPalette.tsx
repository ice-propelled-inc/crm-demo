/* Command palette (Ctrl+K / Cmd+K): go to a page, start a demo scenario, change the theme, the language and the
   interface settings. cmdk (the shadcn/ui Command) gives the search, the arrow keys and Enter; Radix Dialog gives Esc. */
import { useEffect, useMemo, type ReactNode } from 'react';
import { Command } from 'cmdk';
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

interface Item { id: string; group: string; label: string; icon: ReactNode; hint?: string; run: () => void }

export function CommandPalette() {
  const { t, lang } = useI18n();
  const L = useLabels();
  const open = useUi(s => s.cmdkOpen);
  const { theme, setTheme, setLang, setPhoneOpen, autoOpenBooking, setAutoOpenBooking, fx, setFx } = useUi();
  const mode = useApp(s => s.mode);
  const role = useRole();
  const close = () => useUi.setState({ cmdkOpen: false });

  // Ctrl+K / Cmd+K anywhere on the desk.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); useUi.setState(s => ({ cmdkOpen: !s.cmdkOpen })); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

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

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of items) m.set(i.group, [...(m.get(i.group) || []), i]);
    return [...m];
  }, [items]);
  const run = (i: Item) => { close(); i.run(); };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={v => useUi.setState({ cmdkOpen: v })}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="vm-glass fixed top-[max(1rem,14vh)] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line shadow-pop outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <DialogPrimitive.Title className="sr-only">{t('cmdk.title')}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{t('cmdk.hint')}</DialogPrimitive.Description>
          <Command loop className="flex flex-col">
            <div className="flex items-center gap-2.5 border-b border-line px-4">
              <Search className="size-4 shrink-0 text-muted" />
              <Command.Input
                autoFocus
                placeholder={t('cmdk.placeholder')}
                className="h-12 min-w-0 flex-1 bg-transparent text-[14.5px] text-fg outline-none placeholder:text-muted"
              />
              <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted sm:block">Esc</kbd>
            </div>
            <Command.List className="max-h-[min(420px,60dvh)] overflow-y-auto overscroll-contain p-1.5">
              <Command.Empty className="px-3 py-6 text-center text-[13px] text-muted">{t('cmdk.empty')}</Command.Empty>
              {groups.map(([group, list]) => (
                <Command.Group key={group} heading={group}
                  className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted [&_[cmdk-group-heading]]:uppercase">
                  {list.map(i => (
                    <Command.Item
                      key={i.id}
                      value={`${i.label} ${group}`}
                      onSelect={() => run(i)}
                      className="group/item flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-fg-2 data-[selected=true]:bg-peach data-[selected=true]:text-brand-fg [&_svg]:size-4"
                    >
                      <span className="text-muted group-data-[selected=true]/item:text-brand-fg">{i.icon}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{i.label}</span>
                      {i.hint && <span className="text-xs text-muted group-data-[selected=true]/item:text-brand-fg/80">{i.hint}</span>}
                      <CornerDownLeft className="hidden opacity-70 group-data-[selected=true]/item:block" />
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
