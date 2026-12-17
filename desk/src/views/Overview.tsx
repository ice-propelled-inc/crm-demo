/* Overview: what the virtual manager did for the business — KPIs, activity, outcomes, and one-click demo actions. */
import { CountUp } from '@/components/effects';
import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight, Bot, CalendarCheck, Clock3, ListChecks, MessageSquareText, MessagesSquare, Phone, PhoneCall, PlayCircle, QrCode, Sparkles,
} from 'lucide-react';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { useI18n } from '@/i18n';
import { useLabels, useSchedCtx } from '@/hooks';
import { navigate } from '@/lib/router';
import { actorOf, isChat, statusLabel } from '@/lib/labels';
import { doctorById, serviceById } from '@/lib/schedule';
import { addDays, bizDate, bizNow, dateKey, fmtDuration, localIso, nowMin, parseDate, startOfDay } from '@/lib/time';
import { cn } from '@/lib/cn';
import { Avatar, Badge, Card, CardHeader, Empty, PageHead, type Tone } from '@/components/ui';
import { funnel } from '@/lib/funnel';
import type { Call } from '@/types';

/* Chart series colors (validated: categorical, both themes): AI-led violet, staff-led sky. */
const AI = '#8b5cf6';
const STAFF = '#0ea5e9';

export const OUTCOME_TONE: Record<string, Tone> = {
  booked: 'green', rescheduled: 'teal', cancelled: 'red', handoff: 'amber', callback: 'amber', message: 'violet',
};
export const STATUS_TONE: Record<string, Tone> = { draft: 'amber', filled: 'teal', completed: 'green', cancelled: 'red', missed: 'red' };

function Kpi({ icon, label, value, sub, tone = 'gray' }: { icon: ReactNode; label: string; value: string; sub?: ReactNode; tone?: Tone }) {
  const ring: Record<Tone, string> = {
    gray: 'bg-surface-3 text-fg-2', green: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400', amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    red: 'bg-rose-500/12 text-rose-600 dark:text-rose-400', violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
    sky: 'bg-sky-500/12 text-sky-600 dark:text-sky-400', teal: 'bg-teal-500/12 text-teal-600 dark:text-teal-400',
  };
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2.5">
        <span className={cn('grid grid-cols-1 size-8 place-items-center rounded-lg [&_svg]:size-4', ring[tone])}>{icon}</span>
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
      </div>
      <div className="mt-3 text-[28px] leading-none font-bold tracking-tight text-fg tnum">{/^\d+%?$/.test(value) ? <CountUp value={parseInt(value, 10)} suffix={value.endsWith('%') ? '%' : ''} /> : value}</div>
      {sub && <div className="mt-1.5 truncate text-xs text-muted">{sub}</div>}
    </Card>
  );
}

function TryTile({ icon, title, text, onClick, accent }: { icon: ReactNode; title: string; text: string; onClick: () => void; accent: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-start gap-3 rounded-xl border border-line bg-surface/80 p-3.5 text-left shadow-card backdrop-blur transition hover:-translate-y-px hover:border-line-strong hover:shadow-pop focus-visible:ring-2 focus-visible:ring-teal-500/40 focus-visible:outline-none"
    >
      <span className={cn('grid grid-cols-1 size-10 shrink-0 place-items-center rounded-xl text-white shadow-sm [&_svg]:size-5', accent)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[13.5px] font-semibold text-fg">
          {title}<ArrowRight className="size-3.5 -translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{text}</span>
      </span>
    </button>
  );
}

/** Stacked columns: conversations per day, AI-led (bottom) and staff-led (top). */
function ActivityChart({ days }: { days: { d: Date; ai: number; staff: number }[] }) {
  const { t, fmt } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map(x => x.ai + x.staff));
  const step = max <= 4 ? 1 : max <= 10 ? 2 : max <= 20 ? 5 : Math.ceil(max / 4 / 5) * 5;
  const top = Math.ceil((max + 0.5) / step) * step;   // headroom above the tallest column for its label
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const H = 168;

  return (
    <div>
      <div className="mb-3 flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: AI }} />{t('ov.legend.ai')}</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: STAFF }} />{t('ov.legend.staff')}</span>
      </div>
      <div className="relative flex gap-2" style={{ height: H + 24 }}>
        {/* y axis */}
        <div className="relative w-6 shrink-0 text-right text-[10.5px] text-muted tnum" style={{ height: H }}>
          {ticks.map(v => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: H - (v / top) * H }}>{v}</span>)}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* gridlines */}
          <div className="absolute inset-x-0 top-0" style={{ height: H }} aria-hidden>
            {ticks.map(v => (
              <span key={v} className={cn('absolute inset-x-0 h-px', v === 0 ? 'bg-line-strong' : 'bg-line/70')} style={{ top: H - (v / top) * H }} />
            ))}
          </div>
          <div className="relative flex h-full">
            {days.map((x, i) => {
              const total = x.ai + x.staff;
              const hAi = (x.ai / top) * H;
              const hSt = (x.staff / top) * H;
              const gap = x.ai && x.staff ? 2 : 0;
              return (
                <div
                  key={i}
                  tabIndex={0}
                  role="img"
                  aria-label={`${fmt.shortDate(x.d)}: ${t('ov.legend.ai')} ${x.ai}, ${t('ov.legend.staff')} ${x.staff}`}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="group relative flex flex-1 flex-col items-center outline-none"
                >
                  <div className={cn('absolute inset-x-1 top-0 rounded-md transition-colors', hover === i && 'bg-surface-3/60')} style={{ height: H }} />
                  <div className="relative flex w-full flex-col items-center justify-end" style={{ height: H }}>
                    {total > 0 && <span className="mb-1 text-[11px] font-semibold text-fg-2 tnum">{total}</span>}
                    <div className="flex w-[min(24px,60%)] flex-col">
                      {x.staff > 0 && <span className="rounded-t-[4px]" style={{ height: Math.max(2, hSt - gap), background: STAFF, marginBottom: gap }} />}
                      {x.ai > 0 && <span className={cn(!x.staff && 'rounded-t-[4px]')} style={{ height: Math.max(2, hAi), background: AI }} />}
                    </div>
                  </div>
                  <span className={cn('mt-1.5 text-[10.5px] whitespace-nowrap tnum', dateKey(x.d) === dateKey(bizNow()) ? 'font-semibold text-fg' : 'text-muted')}>
                    {fmt.weekdayShort(x.d)} {x.d.getDate()}
                  </span>
                  {hover === i && (
                    <div className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-pop" style={{ top: Math.max(0, H - hAi - hSt - 22) }}>
                      <div className="mb-1 font-medium text-muted">{fmt.shortDate(x.d)}</div>
                      <div className="flex items-center gap-2"><span className="h-0.5 w-3 rounded" style={{ background: AI }} /><b className="text-fg tnum">{x.ai}</b><span className="text-muted">{t('ov.legend.ai')}</span></div>
                      <div className="flex items-center gap-2"><span className="h-0.5 w-3 rounded" style={{ background: STAFF }} /><b className="text-fg tnum">{x.staff}</b><span className="text-muted">{t('ov.legend.staff')}</span></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {/* Table view for screen readers */}
      <table className="sr-only">
        <caption>{t('ov.activity')}</caption>
        <thead><tr><th>{t('ov.day')}</th><th>{t('ov.legend.ai')}</th><th>{t('ov.legend.staff')}</th></tr></thead>
        <tbody>{days.map((x, i) => <tr key={i}><td>{fmt.shortDate(x.d)}</td><td>{x.ai}</td><td>{x.staff}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function Overview() {
  const { t, tk, td, lang, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const config = useApp(s => s.config)!;
  const mode = useApp(s => s.mode);
  const calls = useApp(s => s.calls);
  const messages = useApp(s => s.messages);
  const states = useApp(s => s.states);
  const appointments = useApp(s => s.appointments);
  const tasks = useApp(s => s.tasks);
  const { setPhoneOpen, setPhoneTab, setQrOpen } = useUi();

  const s = useMemo(() => {
    const list = Object.values(calls).sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
    const actor = (c: Call) => actorOf(messages[c.id]);
    const chats = list.filter(isChat).length;
    const ai = list.filter(c => actor(c) === 'ai').length;
    const ended = list.filter(c => c.status === 'ended' && c.ended_at);
    const avg = ended.length ? ended.reduce((n, c) => n + (new Date(c.ended_at!).getTime() - new Date(c.started_at).getTime()), 0) / ended.length : 0;
    const appts = Object.values(appointments);
    const booked = appts.filter(a => a.status !== 'draft' && a.status !== 'cancelled');
    const bookedByAi = booked.filter(a => a.call_id && calls[a.call_id] && actor(calls[a.call_id]) === 'ai').length;
    const open = Object.values(tasks).filter(tk => tk.status === 'pending' || tk.status === 'acknowledged');
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(bizNow(), i - 6);
      const k = dateKey(d);
      const dayCalls = list.filter(c => c.started_at && dateKey(bizDate(c.started_at)) === k);
      return { d, ai: dayCalls.filter(c => actor(c) === 'ai').length, staff: dayCalls.filter(c => actor(c) === 'staff').length };
    });
    const outcomes = new Map<string, number>();
    for (const c of list) outcomes.set(c.outcome || '', (outcomes.get(c.outcome || '') || 0) + 1);
    const nowIso = localIso(startOfDay(bizNow()), nowMin());
    const upcoming = appts.filter(a => a.start && a.start >= nowIso && a.status !== 'cancelled').sort((a, b) => String(a.start).localeCompare(String(b.start))).slice(0, 5);
    // Funnel: how many conversations reached each script stage (done or current; handoff left out).
    const stages = config.funnel_stages.filter(x => x.id !== 'handoff');
    const reached = stages.map(() => 0);
    for (const c of list) {
      const st = states[c.id] || { call_id: c.id, fields: {}, visitedStages: [], visitedSteps: [], suggestions: {} };
      const isBooked = booked.some(a => a.call_id === c.id);
      // Every conversation starts with the first stage (the greeting), also when the AI saved no stage.
      funnel(config, st, isBooked).forEach((x, i) => { if (i === 0 || x.state !== 'todo') reached[i]++; });
    }
    const todayKey = dateKey(bizNow());
    const today = appts.filter(a => a.start && a.start.slice(0, 10) === todayKey && a.status !== 'cancelled' && a.status !== 'draft')
      .sort((a, b) => String(a.start).localeCompare(String(b.start)));
    return {
      funnel: stages.map((x, i) => ({ ...x, n: reached[i] })), today,
      list, chats, ai, avg, booked: booked.length, bookedByAi, open: open.length,
      urgent: open.filter(tk => tk.type === 'urgent_callback').length,
      active: list.filter(c => c.status !== 'ended').length, days,
      outcomes: [...outcomes.entries()].sort((a, b) => b[1] - a[1]), upcoming,
    };
  }, [calls, messages, states, appointments, tasks, config]);

  const openPhone = (tab: 'call' | 'chat' | 'demo') => {
    setPhoneTab(tab);
    setPhoneOpen(true);
  };
  const total = s.list.length;
  const maxOutcome = Math.max(1, ...s.outcomes.map(o => o[1]));
  const outcomeName = (o: string) => (o ? tk(`outcome.${o}`, o) : t('ov.outcome.none'));

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHead
        title={t('ov.title')}
        sub={t('ov.sub', { name: config.clinic.name })}
        actions={mode === 'demo' ? <Badge tone="violet" dot pulse={false}>{t('status.demo')}</Badge> : undefined}
      />

      {/* Demo launcher */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full vm-gradient opacity-[0.13] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-10 size-60 rounded-full bg-teal-400 opacity-[0.10] blur-3xl" />
        <div className="relative mb-3.5 flex items-center gap-2">
          <Sparkles className="size-4 text-violet-500" />
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">{t('ov.try')}</h2>
        </div>
        <div className="relative grid grid-cols-1 gap-2.5 @2xl:grid-cols-2 @5xl:grid-cols-4">
          <TryTile icon={<PhoneCall />} accent="bg-gradient-to-br from-emerald-400 to-teal-600" title={t('ov.try.call')} text={t('ov.try.callText')} onClick={() => openPhone('call')} />
          <TryTile icon={<MessageSquareText />} accent="bg-gradient-to-br from-violet-400 to-indigo-600" title={t('ov.try.chat')} text={t('ov.try.chatText')} onClick={() => openPhone('chat')} />
          {mode === 'demo' && <TryTile icon={<PlayCircle />} accent="bg-gradient-to-br from-amber-400 to-orange-500" title={t('ov.try.scenario')} text={t('ov.try.scenarioText')} onClick={() => openPhone('demo')} />}
          <TryTile icon={<QrCode />} accent="bg-gradient-to-br from-sky-400 to-blue-600" title={t('ov.try.qr')} text={t('ov.try.qrText')} onClick={() => setQrOpen(true)} />
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <Kpi icon={<MessagesSquare />} tone="teal" label={t('ov.kpi.conversations')} value={String(total)}
          sub={s.active ? t('ov.kpi.active', { n: s.active }) : t('ov.kpi.calls', { calls: total - s.chats, chats: s.chats })} />
        <Kpi icon={<Bot />} tone="violet" label={t('ov.kpi.aiShare')} value={total ? `${Math.round((s.ai / total) * 100)}%` : '—'}
          sub={t('ov.kpi.byAi', { n: s.ai })} />
        <Kpi icon={<CalendarCheck />} tone="green" label={t('ov.kpi.bookings')} value={String(s.booked)} sub={t('ov.kpi.byAi', { n: s.bookedByAi })} />
        <Kpi icon={<ListChecks />} tone={s.urgent ? 'red' : 'amber'} label={t('ov.kpi.tasks')} value={String(s.open)}
          sub={s.urgent ? t('ov.kpi.urgent', { n: s.urgent }) : s.open ? undefined : t('ov.kpi.none')} />
      </div>

      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={t('ov.activity')} right={s.avg ? <Badge><Clock3 />{t('ov.kpi.avg')}: {fmtDuration(s.avg)}</Badge> : undefined} />
          <div className="px-4 pb-4">
            {total ? <ActivityChart days={s.days} /> : <Empty className="py-10" icon={<MessagesSquare />} title={t('conv.empty')}>{t('ov.noData')}</Empty>}
          </div>
        </Card>
        <Card>
          <CardHeader title={t('ov.outcomes')} />
          <div className="grid grid-cols-1 gap-3 px-4 pb-4">
            {s.outcomes.length ? s.outcomes.map(([o, n]) => (
              <div key={o || 'none'} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                <span className="truncate text-[13px] text-fg-2">{outcomeName(o)}</span>
                <span className="text-[13px] font-semibold text-fg tnum">{n}</span>
                <div className="col-span-2 h-2 rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(n / maxOutcome) * 100}%` }} />
                </div>
              </div>
            )) : <div className="py-6 text-center text-[13px] text-muted">{t('ov.noData')}</div>}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={t('ov.funnel')} />
          <div className="grid grid-cols-1 gap-2.5 px-4 pb-4">
            {total ? s.funnel.map(x => (
              <div key={x.id} className="grid grid-cols-[minmax(84px,30%)_minmax(0,1fr)_2.5rem] items-center gap-3">
                <span className="truncate text-[13px] text-fg-2">{td(x.label)}</span>
                <div className="h-3 rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(x.n / total) * 100}%` }} />
                </div>
                <span className="text-right text-[13px] font-semibold text-fg tnum">{x.n}</span>
              </div>
            )) : <div className="py-6 text-center text-[13px] text-muted">{t('ov.noData')}</div>}
          </div>
        </Card>
        <Card>
          <CardHeader title={t('ov.today', { bookings: L('bookings') })} right={s.today.length ? <Badge tone="teal">{s.today.length}</Badge> : undefined} />
          <ul className="px-2 pb-2">
            {s.today.map(a => {
              const svc = ctx && a.service_id ? serviceById(ctx, a.service_id) : undefined;
              const doc = ctx && a.doctor_id ? doctorById(ctx, a.doctor_id) : undefined;
              const min = Number(a.start!.slice(11, 13)) * 60 + Number(a.start!.slice(14, 16));
              return (
                <li key={a.id} className={cn('flex items-center gap-3 rounded-xl px-2 py-2', min < nowMin() && 'opacity-60')}>
                  <span className="w-12 shrink-0 text-[13px] font-semibold text-fg tnum">{fmt.time(min)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-fg">{a.name || L('customer')}</span>
                    <span className="block truncate text-xs text-muted">{svc?.name || a.service_id}{doc ? ` · ${doc.name}` : ''}</span>
                  </span>
                  <Badge tone={STATUS_TONE[a.status] || 'gray'}>{statusLabel(config, a.status, lang)}</Badge>
                </li>
              );
            })}
            {!s.today.length && <li className="px-2 py-6 text-center text-[13px] text-muted">{t('ov.noToday')}</li>}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
        <Card>
          <CardHeader title={t('ov.recent')} right={total ? <a href="#/conversations" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">{t('ov.viewAll')}</a> : undefined} />
          <ul className="px-2 pb-2">
            {s.list.slice(0, 6).map(c => {
              const name = states[c.id]?.fields?.name;
              const actor = actorOf(messages[c.id]);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => { useApp.setState({ activeCallId: c.id }); navigate('live'); }}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-surface-2"
                  >
                    <Avatar text="" size={34} seed={c.id} icon={isChat(c) ? <MessageSquareText /> : <Phone />}
                      className={isChat(c) ? 'from-violet-400 to-indigo-500' : 'from-teal-400 to-emerald-500'} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-fg">{name || c.phone || t('live.chatVisitor')}</span>
                      <span className="block truncate text-xs text-muted">
                        {actor === 'ai' ? t('ov.legend.ai') : t('ov.legend.staff')} · {fmt.relative(c.started_at)}
                      </span>
                    </span>
                    {c.status !== 'ended'
                      ? <Badge tone="green" dot>{t('conv.active')}</Badge>
                      : c.outcome ? <Badge tone={OUTCOME_TONE[c.outcome] || 'gray'}>{outcomeName(c.outcome)}</Badge> : null}
                  </button>
                </li>
              );
            })}
            {!total && <li className="px-2 py-6 text-center text-[13px] text-muted">{t('ov.noData')}</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader title={t('ov.upcoming', { bookings: L('bookings').toLowerCase() })} right={<a href="#/appointments" className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">{t('ov.viewAll')}</a>} />
          <ul className="px-2 pb-2">
            {s.upcoming.map(a => {
              const svc = ctx && a.service_id ? serviceById(ctx, a.service_id) : undefined;
              const doc = ctx && a.doctor_id ? doctorById(ctx, a.doctor_id) : undefined;
              return (
                <li key={a.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
                  <span className="grid grid-cols-1 w-12 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 py-1 text-center leading-tight">
                    <span className="text-[10px] font-semibold text-rose-600 uppercase dark:text-rose-400">{fmt.weekdayShort(parseDate(a.start!))}</span>
                    <span className="text-[15px] font-semibold text-fg tnum">{Number(a.start!.slice(8, 10))}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-fg">{a.name || L('customer')}</span>
                    <span className="block truncate text-xs text-muted">
                      {fmt.time(Number(a.start!.slice(11, 13)) * 60 + Number(a.start!.slice(14, 16)))} · {svc?.name || a.service_id}{doc ? ` · ${doc.name}` : ''}
                    </span>
                  </span>
                  <Badge tone={STATUS_TONE[a.status] || 'gray'}>{statusLabel(config, a.status, lang)}</Badge>
                </li>
              );
            })}
            {!s.upcoming.length && <li className="px-2 py-6 text-center text-[13px] text-muted">{t('ov.noUpcoming')}</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
