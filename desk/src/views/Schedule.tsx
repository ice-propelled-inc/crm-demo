/* Schedule: the business day of every resource (doctor, technician, bay...) with bookings, busy blocks and free time. */
import { useState } from 'react';
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '@/store/app';
import { useI18n } from '@/i18n';
import { useLabels, useNow, useSchedCtx } from '@/hooks';
import { bookedBlocks, busyBlocks, columnName, serviceById, workRange } from '@/lib/schedule';
import { addDays, DAYS, fmtMin, isToday, nowMin, startOfDay, toMin } from '@/lib/time';
import { lower } from '@/lib/labels';
import { cn } from '@/lib/cn';
import { Button, Card, Empty, PageHead } from '@/components/ui';

/** Busy blocks in schedule.json (lunch, surgery...). */
const BUSY_RU: Record<string, string> = { Lunch: 'Обед', Booked: 'Занято', 'Booked job': 'Заказ', Surgery: 'Операция', Break: 'Перерыв', Reserved: 'Резерв' };

const PX = 1.15;   // pixels per minute

function Legend() {
  const { t } = useI18n();
  const items: [string, string][] = [
    [t('sched.free'), 'bg-surface ring-1 ring-line-strong'],
    [t('sched.booked'), 'bg-teal-500/80'],
    [t('sched.draft'), 'border border-dashed border-amber-500 bg-amber-500/15'],
    [t('sched.busy'), 'vm-stripes bg-violet-500/15'],
    [t('sched.off'), 'bg-surface-3'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
      {items.map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><span className={cn('size-3 rounded-[4px]', c)} />{l}</span>)}
    </div>
  );
}

export function ScheduleView() {
  const { t, td, lang, fmt } = useI18n();
  const busyLabel = (s: string) => (lang === 'ru' ? BUSY_RU[s] ?? td(s) : s);
  const L = useLabels();
  const ctx = useSchedCtx();
  const config = useApp(s => s.config)!;
  const [day, setDay] = useState(() => startOfDay(new Date()));
  useNow(60000);
  if (!ctx) return null;

  const hours = ctx.schedule.clinic_hours[DAYS[day.getDay()]];
  const docs = ctx.schedule.doctors;
  const step = ctx.schedule.slot_step_min || 30;

  const head = (
    <PageHead
      title={t('sched.title')}
      sub={t('sched.sub', { resource: lower(L('resource')), tz: config.clinic.timezone })}
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="icon-sm" onClick={() => setDay(d => addDays(d, -1))} aria-label={t('sched.prev')}><ChevronLeft /></Button>
          <div className="min-w-[12.5rem] text-center text-[13.5px] font-semibold text-fg first-letter:uppercase">{fmt.date(day)}</div>
          <Button size="icon-sm" onClick={() => setDay(d => addDays(d, 1))} aria-label={t('sched.next')}><ChevronRight /></Button>
          <Button size="sm" variant={isToday(day) ? 'soft' : 'secondary'} onClick={() => setDay(startOfDay(new Date()))}>{t('sched.today')}</Button>
        </div>
      }
    />
  );

  if (!hours) {
    return (
      <div>
        {head}
        <Card><Empty icon={<CalendarOff />} title={t('sched.closed')}>{L('closed')}</Empty></Card>
      </div>
    );
  }

  const [open, close] = hours.map(toMin);
  const H = (close - open) * PX;
  const marks: number[] = [];
  for (let m = Math.ceil(open / 60) * 60; m <= close; m += 60) marks.push(m);
  const slots: number[] = [];
  for (let m = open; m < close; m += step) slots.push(m);
  const today = isToday(day);
  const now = nowMin();

  return (
    <div>
      {head}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-fg"><CalendarDays className="size-4 text-muted" />{fmtMin(open)}–{fmtMin(close)}</div>
          <Legend />
        </div>
        <div className="overflow-x-auto border-t border-line">
          <div className="min-w-fit">
            {/* Resource headers */}
            <div className="sticky top-0 z-10 flex border-b border-line bg-surface">
              <div className="w-14 shrink-0" />
              {docs.map(doc => {
                const w = workRange(doc, day);
                const busy = busyBlocks(doc, day);
                const booked = bookedBlocks(ctx, doc.id, day);
                const work = w ? w[1] - w[0] - busy.reduce((n, b) => n + Math.max(0, Math.min(b.to, w[1]) - Math.max(b.from, w[0])), 0) : 0;
                const used = booked.reduce((n, b) => n + (b.to - b.from), 0);
                const load = work > 0 ? Math.min(1, used / work) : 0;
                const sub = [doc.speciality_label, (doc.idOptCols || []).map(id => columnName(ctx, id)).join(', ')].filter(Boolean).join(' · ');
                return (
                  <div key={doc.id} className="min-w-[168px] flex-1 border-l border-line px-3 py-2.5">
                    <div className="truncate text-[13px] font-semibold text-fg">{doc.name}</div>
                    <div className="truncate text-[11.5px] text-muted">{sub || ' '}</div>
                    {w ? (
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.round(load * 100)}%` }} />
                        </div>
                        <span className="text-[10.5px] text-muted tnum">{t('sched.load')} {Math.round(load * 100)}%</span>
                      </div>
                    ) : <div className="mt-1.5 text-[10.5px] font-medium text-muted">{t('sched.offShift')}</div>}
                  </div>
                );
              })}
            </div>
            {/* Day grid */}
            <div className="relative flex" style={{ height: H + 12 }}>
              <div className="relative w-14 shrink-0">
                {marks.map(m => (
                  <span key={m} className="absolute right-2 -translate-y-1/2 text-[10.5px] text-muted tnum" style={{ top: (m - open) * PX + 6 }}>{fmt.time(m)}</span>
                ))}
              </div>
              {docs.map(doc => {
                const w = workRange(doc, day);
                const busy = busyBlocks(doc, day);
                const booked = bookedBlocks(ctx, doc.id, day);
                return (
                  <div key={doc.id} className="relative min-w-[168px] flex-1 border-l border-line" style={{ marginTop: 6, height: H }}>
                    {/* off-hours */}
                    {!w ? <div className="absolute inset-0 bg-surface-3/70" /> : (
                      <>
                        {w[0] > open && <div className="absolute inset-x-0 top-0 bg-surface-3/70" style={{ height: (w[0] - open) * PX }} />}
                        {w[1] < close && <div className="absolute inset-x-0 bottom-0 bg-surface-3/70" style={{ height: (close - w[1]) * PX }} />}
                      </>
                    )}
                    {/* slot lines */}
                    {slots.map(m => (
                      <div key={m} className={cn('absolute inset-x-0 h-px', m % 60 === 0 ? 'bg-line' : 'bg-line/40')} style={{ top: (m - open) * PX }} />
                    ))}
                    {busy.filter(b => b.to > open && b.from < close).map((b, i) => (
                      <div key={`b${i}`} title={`${busyLabel(b.label)} · ${fmtMin(b.from)}–${fmtMin(b.to)}`}
                        className="vm-stripes absolute inset-x-1 overflow-hidden rounded-md bg-violet-500/10 px-2 py-1 text-[11px] font-medium text-violet-800 ring-1 ring-violet-500/20 dark:text-violet-200"
                        style={{ top: (Math.max(b.from, open) - open) * PX + 1, height: (Math.min(b.to, close) - Math.max(b.from, open)) * PX - 2 }}>
                        <span className="truncate">{busyLabel(b.label)}</span>
                      </div>
                    ))}
                    {booked.map(b => {
                      const a = b.appt;
                      const draft = a.status === 'draft';
                      const h = (b.to - b.from) * PX - 2;
                      const svc = serviceById(ctx, a.service_id)?.name || '';
                      return (
                        <div key={a.id} title={`${a.name || L('customer')} · ${svc} · ${fmtMin(b.from)}–${fmtMin(b.to)}`}
                          className={cn('absolute inset-x-1 overflow-hidden rounded-md px-2 py-1 text-[11px] leading-tight shadow-sm',
                            draft ? 'border border-dashed border-amber-500 bg-amber-500/15 text-amber-900 dark:text-amber-100' : 'bg-teal-600 text-white dark:bg-teal-500/85')}
                          style={{ top: (b.from - open) * PX + 1, height: h }}>
                          <div className="truncate font-semibold">{a.name || L('customer')}</div>
                          {h > 30 && <div className="truncate opacity-85">{svc}</div>}
                          {h > 46 && <div className="truncate opacity-75 tnum">{fmt.time(b.from)}–{fmt.time(b.to)}</div>}
                        </div>
                      );
                    })}
                    {today && now > open && now < close && (
                      <div className="pointer-events-none absolute inset-x-0 z-[1] h-0.5 bg-rose-500" style={{ top: (now - open) * PX }}>
                        <span className="absolute -top-[3px] -left-1 size-2 rounded-full bg-rose-500" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
