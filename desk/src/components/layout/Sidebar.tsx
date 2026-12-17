import { DropdownMenu } from 'radix-ui';
import {
  AudioLines, CalendarDays, Check, ChevronsUpDown, Database, LayoutDashboard, ListChecks, MessagesSquare,
  MessageSquareText, PhoneCall, Plus, Sparkles, ClipboardList, UsersRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { openBusiness, saveSettings } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels, usePlatformAdmin, useRole } from '@/hooks';
import { useRoute, type View } from '@/lib/router';
import { cn } from '@/lib/cn';
import { Avatar, Segmented } from '@/components/ui';
import { BizIcon } from '@/components/BizIcon';
import { NewBusinessDialog } from '@/components/layout/NewBusiness';
import { initials } from '@/lib/labels';
import type { Availability } from '@/types';

/** Counter that bumps when its value grows. */
function Count({ n, hot }: { n: number; hot?: boolean }) {
  const prev = useRef(n);
  const [bump, setBump] = useState(0);
  useEffect(() => { if (n > prev.current) setBump(b => b + 1); prev.current = n; }, [n]);
  return (
    <span key={bump} className={cn('min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold tnum', bump > 0 && 'vm-bump',
      hot ? 'bg-coral text-white' : 'bg-surface-3 text-fg-2 ring-1 ring-line')}>{n}</span>
  );
}

/** Small equalizer beside "Live conversation" while a conversation is in progress. */
function Eq() {
  return (
    <span className="flex h-3.5 items-center gap-[2px]" aria-hidden="true">
      {[0, 0.2, 0.4, 0.1].map((d, i) => <span key={i} className="vm-bar h-full w-[2px] rounded-full bg-mint" style={{ animationDelay: `${d}s` }} />)}
    </span>
  );
}

function NavItem({ view, icon, children, count, hot, live, current, onNavigate }: {
  view: View; icon: ReactNode; children: ReactNode; count?: number; hot?: boolean; live?: boolean; current: View; onNavigate?: () => void;
}) {
  const active = current === view;
  return (
    <a
      href={`#/${view}`}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative z-0 flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors [&_svg]:size-[17px]',
        active ? 'text-brand-fg' : 'text-fg-2 hover:bg-surface-3/70 hover:text-fg',
      )}
    >
      {active && <motion.span layoutId="nav-active" className="absolute inset-0 -z-10 rounded-lg bg-peach shadow-[var(--glow-peach)]" transition={{ type: 'spring', bounce: 0.2, duration: 0.45 }} />}
      <span className={cn('transition-colors', active ? 'text-brand-fg' : 'text-muted group-hover:text-fg-2')}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {live && <Eq />}
      {!!count && <Count n={count} hot={hot} />}
    </a>
  );
}

function Group({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-4">
      <div className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{title}</div>
      <div className="grid grid-cols-1 gap-0.5">{children}</div>
    </div>
  );
}

export function BusinessSwitcher() {
  const { lang, t } = useI18n();
  const business = useApp(s => s.business);
  const businesses = useApp(s => s.businesses);
  const config = useApp(s => s.config);
  const platform = usePlatformAdmin();
  const [adding, setAdding] = useState(false);
  if (!business || !config) return null;
  const name = (b: typeof business) => (lang === 'ru' && b.label_ru) || b.label;
  return (
    <>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        {business.mascot ? (
          // Business card on cream with the mascot looking over its top edge.
          <button className="relative mt-6 flex w-full items-center gap-2.5 rounded-2xl bg-cream px-3 pt-3 pb-2.5 text-left text-cream-ink shadow-card ring-1 ring-black/5 transition hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50" aria-label={t('business.switch')}>
            <img src={business.mascot} alt="" className="pointer-events-none absolute -top-7 right-9 size-14 rounded-full object-cover object-top shadow-md ring-[3px] ring-cream" />
            <span className="min-w-0 flex-1 pr-14">
              <span className="block truncate text-[14px] leading-tight font-semibold">{config.clinic.name}</span>
              <span className="block truncate text-xs opacity-70">{name(business)}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 opacity-60" />
          </button>
        ) : (
          <button className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-surface-3/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50" aria-label={t('business.switch')}>
            <BizIcon id={business.id} icon={business.icon} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] leading-tight font-semibold text-fg">{config.clinic.name}</span>
              <span className="block truncate text-xs text-muted">{name(business)}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted" />
          </button>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className="z-50 w-[268px] rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{t('business.switch')}</div>
          {businesses.map(b => (
            <DropdownMenu.Item
              key={b.id}
              onSelect={() => { if (b.id !== business.id) openBusiness(b.id); }}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-[13px] outline-none data-[highlighted]:bg-surface-3"
            >
              <BizIcon id={b.id} icon={b.icon} image={b.app_icon} size={28} className="rounded-lg" />
              <span className="min-w-0 flex-1 truncate font-medium text-fg">{name(b)}</span>
              {b.id === business.id && <Check className="size-4 text-teal-600 dark:text-teal-400" />}
            </DropdownMenu.Item>
          ))}
          {platform && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
              <DropdownMenu.Item
                onSelect={() => setAdding(true)}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-[13px] font-medium text-teal-700 outline-none data-[highlighted]:bg-surface-3 dark:text-teal-300"
              >
                <span className="grid grid-cols-1 size-7 place-items-center rounded-lg ring-1 ring-line"><Plus className="size-4" /></span>
                {t('biz.add')}
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
    <NewBusinessDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const L = useLabels();
  const { view } = useRoute();
  const calls = useApp(s => s.calls);
  const tasks = useApp(s => s.tasks);
  const settings = useApp(s => s.settings);
  const mode = useApp(s => s.mode);
  const setPhoneOpen = useUi(s => s.setPhoneOpen);
  const setPhoneTab = useUi(s => s.setPhoneTab);
  const role = useRole();

  const live = Object.values(calls).filter(c => c.status !== 'ended').length;
  const open = Object.values(tasks).filter(tk => tk.status === 'pending' || tk.status === 'acknowledged');
  const urgent = open.some(tk => tk.type === 'urgent_callback');
  const adminName = L('admin');

  const openPhone = (tab: 'call' | 'chat') => { setPhoneTab(mode === 'demo' ? 'demo' : tab); setPhoneOpen(true); onNavigate?.(); };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-2">
        <span className="vm-logo grid grid-cols-1 size-8 place-items-center rounded-[10px] vm-gradient text-white shadow-sm"><AudioLines className="size-[18px]" /></span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[14px] font-semibold tracking-tight text-fg">{t('app.name')}</div>
          <div className="truncate text-[11px] text-muted">{t('app.tagline')}</div>
        </div>
      </div>
      <div className="px-3 pt-1 pb-2"><BusinessSwitcher /></div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pt-2">
        <Group title={t('nav.group.ops')}>
          <NavItem view="overview" icon={<LayoutDashboard />} current={view} onNavigate={onNavigate}>{t('nav.overview')}</NavItem>
          <NavItem view="live" icon={<AudioLines />} count={live} live={live > 0} current={view} onNavigate={onNavigate}>{t('nav.live')}</NavItem>
          <NavItem view="conversations" icon={<MessagesSquare />} current={view} onNavigate={onNavigate}>{t('nav.conversations')}</NavItem>
          <NavItem view="tasks" icon={<ListChecks />} count={open.length} hot={urgent} current={view} onNavigate={onNavigate}>{t('nav.tasks')}</NavItem>
        </Group>
        <Group title={L('business')}>
          <NavItem view="appointments" icon={<ClipboardList />} current={view} onNavigate={onNavigate}>{L('bookings')}</NavItem>
          <NavItem view="schedule" icon={<CalendarDays />} current={view} onNavigate={onNavigate}>{t('nav.schedule')}</NavItem>
        </Group>
        <Group title={t('nav.group.config')}>
          <NavItem view="assistant" icon={<Sparkles />} current={view} onNavigate={onNavigate}>{t('nav.assistant')}</NavItem>
          <NavItem view="data" icon={<Database />} current={view} onNavigate={onNavigate}>{t('nav.data', { business: L('business') })}</NavItem>
          {mode === 'live' && role === 'owner' && <NavItem view="users" icon={<UsersRound />} current={view} onNavigate={onNavigate}>{t('nav.users')}</NavItem>}
        </Group>
        <Group title={t('nav.group.sim')}>
          <button onClick={() => openPhone('call')} className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] font-medium text-fg-2 transition-colors hover:bg-surface-3/70 hover:text-fg [&_svg]:size-[17px]">
            <PhoneCall className="text-emerald-600 dark:text-emerald-400" />{t('nav.callAsCustomer')}
          </button>
          <button onClick={() => openPhone('chat')} className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] font-medium text-fg-2 transition-colors hover:bg-surface-3/70 hover:text-fg [&_svg]:size-[17px]">
            <MessageSquareText className="text-violet-600 dark:text-violet-400" />{t('nav.webChat')}
          </button>
        </Group>
      </nav>
      {settings && (
        <div className="m-3 rounded-xl border border-line bg-surface p-2.5 shadow-card">
          <div className="mb-2 flex items-center gap-2.5">
            <Avatar text={initials(adminName)} seed={adminName} size={30} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-fg">{adminName}</div>
              <div className="truncate text-[11.5px] text-muted">{t(`opmode.${settings.operation_mode}` as 'opmode.copilot')}</div>
            </div>
          </div>
          <Segmented<Availability>
            size="sm"
            className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
            value={settings.admin_availability}
            onChange={v => saveSettings({ admin_availability: v })}
            options={(['available', 'busy', 'offline'] as Availability[]).map(v => ({ value: v, label: t(`avail.${v}` as 'avail.busy') }))}
          />
        </div>
      )}
    </div>
  );
}
