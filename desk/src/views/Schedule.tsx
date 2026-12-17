/* Schedule: the business day of every resource (doctor, technician, bay...) with bookings, busy blocks and free time.
   A business with one resource and up to 4 services shows one lane for each service (visit type).
   A click on a booking opens its details. A new booking pops in and fires confetti (lib/bookingReactions). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight, MessagesSquare, Plus, Save, Video } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { required } from '@/lib/forms';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { useI18n } from '@/i18n';
import { useLabels, useNow, useSchedCtx } from '@/hooks';
import { bookedBlocks, busyBlocks, columnName, doctorById, isFree, serviceById, workRange, type SchedCtx } from '@/lib/schedule';
import { addDays, bizNow, dateKey, DAYS, fmtMin, isToday, nowMin, parseDate, startOfDay, toMin } from '@/lib/time';
import { createBooking } from '@/store/actions';
import { fieldValue, lower, resourceField, statusLabel } from '@/lib/labels';
import { navigate } from '@/lib/router';
import { isFresh, useFresh } from '@/lib/bookingReactions';
import { CountUp, confetti } from '@/components/effects';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHead, Select, Switch } from '@/components/ui';
import type { Appointment, Resource } from '@/types';

/** Busy blocks in schedule.json (lunch, surgery...). */
const BUSY_RU: Record<string, string> = { Lunch: 'Обед', Booked: 'Занято', 'Booked job': 'Заказ', Surgery: 'Операция', Break: 'Перерыв', Reserved: 'Резерв' };

const PX = 1.45;   // pixels per minute (87 px per hour)
const MAX_LANES = 4;

function Legend() {
  const { t } = useI18n();
  const items: [string, string][] = [
    [t('sched.free'), 'bg-mint/25 ring-1 ring-mint/60'],
    [t('sched.booked'), 'bg-peach'],
    [t('sched.draft'), 'border border-dashed border-indigo bg-indigo/15'],
    [t('sched.busy'), 'vm-stripes bg-coral/10'],
    [t('sched.off'), 'bg-slate-500/40'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
      {items.map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><span className={cn('size-3 rounded-[4px]', c)} />{l}</span>)}
    </div>
  );
}

/** A schedule column: a resource, or one service lane of the only resource. */
interface Lane { key: string; doc: Resource; title: string; sub: string; service?: string }

function lanesOf(ctx: SchedCtx): Lane[] {
  const docs = ctx.schedule.doctors;
  const sub = (doc: Resource) => [doc.speciality_label, (doc.idOptCols || []).map(id => columnName(ctx, id)).join(', ')].filter(Boolean).join(' · ');
  const services = ctx.config.services;
  if (docs.length === 1 && services.length > 1 && services.length <= MAX_LANES) {
    return services.map(s => ({ key: `${docs[0].id}:${s.id}`, doc: docs[0], title: s.name, sub: docs[0].name, service: s.id }));
  }
  return docs.map(doc => ({ key: doc.id, doc, title: doc.name, sub: sub(doc) }));
}

function BookingDetails({ appt, onClose }: { appt: Appointment | null; onClose: () => void }) {
  const { t, td, lang, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const config = useApp(s => s.config)!;
  const calls = useApp(s => s.calls);
  if (!ctx) return null;
  const a = appt;
  const own = ['name', 'phone', 'service', 'datetime', resourceField(config)];
  const rows: [string, string][] = a ? [
    [t('sched.d.service'), serviceById(ctx, a.service_id)?.name || a.service_id || '—'],
    [L('resource'), doctorById(ctx, a.doctor_id)?.name || '—'],
    [t('sched.d.when'), a.start ? `${fmt.shortDateTime(a.start)}${a.end ? `–${a.end.slice(11, 16)}` : ''}` : '—'],
    ...config.appointment_fields
      .filter(f => !own.includes(f.id) && a[f.id] != null && a[f.id] !== '')
      .map(f => [td(f.label), fieldValue(ctx, f.id, a[f.id], lang)] as [string, string]),
  ] : [];
  const hasCall = Boolean(a?.call_id && calls[a.call_id]);
  return (
    <Modal open={Boolean(a)} onOpenChange={v => { if (!v) onClose(); }} title={a?.name || L('customer')}
      description={a ? <span className="flex flex-wrap items-center gap-2">{a.phone && <span className="font-mono">{a.phone}</span>}<Badge tone={a.status === 'draft' ? 'violet' : 'teal'}>{statusLabel(config, a.status, lang)}</Badge></span> : undefined}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-fg">{v}</dd></div>)}
      </dl>
      {hasCall && (
        <div className="mt-4 flex justify-end">
          <Button size="sm" onClick={() => { useApp.setState({ activeCallId: a!.call_id! }); onClose(); navigate('live'); }}><MessagesSquare />{t('tasks.conversation')}</Button>
        </div>
      )}
    </Modal>
  );
}

/** A new booking from a free slot: a short form; the booking is made only with Save. */
function NewBooking({ slot, onClose }: { slot: { lane: Lane; day: Date; m: number } | null; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const { register, handleSubmit, reset, watch, formState } = useForm({
    resolver: zodResolver(bookingForm), mode: 'onChange', defaultValues: { name: '', phone: '', service: '' },
  });
  const svc = watch('service');
  const services = useMemo(() => (ctx && slot
    ? ctx.config.services.filter(s => (slot.lane.service ? s.id === slot.lane.service : s.speciality === slot.lane.doc.speciality))
    : []), [ctx, slot]);
  // Reset the form only when a new slot opens (the service list is a new array on each render).
  useEffect(() => { if (slot) reset({ name: '', phone: '', service: services[0]?.id || '' }); }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ctx) return null;
  const service = serviceById(ctx, svc);
  const dur = service?.duration_min || ctx.schedule.slot_step_min || 30;
  const free = slot ? isFree(ctx, slot.lane.doc, slot.day, slot.m, dur) : false;
  const save = handleSubmit(async v => {
    if (!slot || !service) return;
    const d = dateKey(slot.day);
    const ok = await createBooking({
      service_id: service.id, doctor_id: slot.lane.doc.id, name: v.name, phone: v.phone,
      start: `${d}T${fmtMin(slot.m)}:00`, end: `${d}T${fmtMin(slot.m + dur)}:00`,
    });
    if (ok) onClose();
  });
  return (
    <Modal open={Boolean(slot)} onOpenChange={v => { if (!v) onClose(); }} title={t('book.new.title', { booking: L('booking') })}
      description={slot ? `${fmt.date(slot.day)} · ${fmt.time(slot.m)}–${fmt.time(slot.m + dur)} · ${slot.lane.doc.name}` : undefined}>
      <form className="grid grid-cols-1 gap-3" onSubmit={save}>
        <Field label={t('book.new.name')}><Input autoFocus {...register('name')} /></Field>
        <Field label={t('book.new.phone')}><Input {...register('phone')} inputMode="tel" placeholder="+1 416 555 0123" className="font-mono" /></Field>
        <Field label={t('sched.d.service')}>
          <Select {...register('service')} disabled={services.length < 2}>
            {services.map(s => <option key={s.id} value={s.id}>{s.name} · {s.duration_min} {t('book.new.min')}</option>)}
          </Select>
        </Field>
        {!free && <p className="text-[12.5px] text-rose-600 dark:text-rose-300">{t('book.new.notFree')}</p>}
        <div className="mt-1 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={formState.isSubmitting || !formState.isValid || !free || !service}><Save />{t('book.new.save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

// The service is checked apart (`service` below): a disabled select gives no form value.
const bookingForm = z.object({ name: required, phone: required, service: z.string().optional() });

export function ScheduleView() {
  const { t, td, lang, fmt } = useI18n();
  const busyLabel = (s: string) => (lang === 'ru' ? BUSY_RU[s] ?? td(s) : s);
  const L = useLabels();
  const ctx = useSchedCtx();
  const config = useApp(s => s.config)!;
  const autoOpen = useUi(s => s.autoOpenBooking);
  const setAutoOpen = useUi(s => s.setAutoOpenBooking);
  const focus = useFresh(s => s.focus);
  useFresh(s => s.fresh);   // re-render when the pop-in mark of a new booking ends
  const [day, setDay] = useState(() => startOfDay(bizNow()));
  const [details, setDetails] = useState<Appointment | null>(null);
  const [ghost, setGhost] = useState<{ lane: string; m: number; dur: number } | null>(null);
  const [newSlot, setNewSlot] = useState<{ lane: Lane; day: Date; m: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  useNow(60000);
  const lanes = useMemo(() => (ctx ? lanesOf(ctx) : []), [ctx]);

  // A new booking: show its day, scroll to the card, confetti from its centre.
  useEffect(() => {
    if (!focus?.start) return;
    setDay(parseDate(focus.start));
    const id = setTimeout(() => {
      const el = grid.current?.querySelector(`[data-appt="${CSS.escape(focus.id)}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        setTimeout(() => { const r = el.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + r.height / 2); }, 450);
      }
      useFresh.setState({ focus: null });
    }, 350);
    return () => clearTimeout(id);
  }, [focus]);

  if (!ctx) return null;

  const hours = ctx.schedule.clinic_hours[DAYS[day.getDay()]];
  const step = ctx.schedule.slot_step_min || 30;

  const head = (
    <PageHead
      title={t('sched.title')}
      sub={t('sched.sub', { resource: lower(L('resource')), tz: config.clinic.timezone })}
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
            <Switch checked={autoOpen} onCheckedChange={setAutoOpen} label={t('settings.autoOpenBooking')} />
            {t('settings.autoOpenBooking')}
          </label>
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <Button size="icon-sm" onClick={() => setDay(d => addDays(d, -1))} aria-label={t('sched.prev')}><ChevronLeft /></Button>
            <div className="min-w-0 flex-1 text-center sm:min-w-[12.5rem] sm:flex-none text-[13.5px] font-semibold text-fg first-letter:uppercase">{fmt.date(day)}</div>
            <Button size="icon-sm" onClick={() => setDay(d => addDays(d, 1))} aria-label={t('sched.next')}><ChevronRight /></Button>
            <Button size="sm" variant={isToday(day) ? 'primary' : 'secondary'} onClick={() => setDay(startOfDay(bizNow()))}>{t('sched.today')}</Button>
          </div>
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
  const slots: number[] = [];
  for (let m = open; m < close; m += step) slots.push(m);
  const halves: number[] = [];
  for (let m = Math.ceil(open / 30) * 30; m <= close; m += 30) halves.push(m);
  const marks = halves.filter(m => m % 60 === 0);
  const today = isToday(day);
  const now = nowMin();
  const booked = (lane: Lane) => bookedBlocks(ctx, lane.doc.id, day).filter(b => !lane.service || b.appt.service_id === lane.service);
  const durOf = (lane: Lane) => (lane.service && serviceById(ctx, lane.service)?.duration_min) || step;

  const onMove = (lane: Lane, e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('[data-appt],[data-busy]')) { setGhost(null); return; }
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const m = open + Math.floor(y / PX / step) * step;
    const dur = durOf(lane);
    setGhost(isFree(ctx, lane.doc, day, m, dur) ? { lane: lane.key, m, dur } : null);
  };

  return (
    <div>
      {head}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-fg"><CalendarDays className="size-4 text-muted" /><span className="font-mono">{fmtMin(open)}–{fmtMin(close)}</span></div>
          <Legend />
        </div>
        <div className="overflow-x-auto border-t border-line" ref={grid}>
          <div className="min-w-fit">
            {/* Lane headers */}
            <div className="sticky top-0 z-10 flex border-b border-line bg-surface/90 backdrop-blur">
              <div className="w-16 shrink-0" />
              {lanes.map(lane => {
                const w = workRange(lane.doc, day);
                const busy = busyBlocks(lane.doc, day);
                const work = w ? w[1] - w[0] - busy.reduce((n, b) => n + Math.max(0, Math.min(b.to, w[1]) - Math.max(b.from, w[0])), 0) : 0;
                const used = booked(lane).reduce((n, b) => n + (b.to - b.from), 0);
                const load = work > 0 ? Math.min(1, used / work) : 0;
                return (
                  <div key={lane.key} className="min-w-[188px] flex-1 border-l border-line px-3 py-2.5">
                    <div className="truncate text-[13px] font-semibold text-fg">{lane.title}</div>
                    <div className="truncate text-[11.5px] text-muted">{lane.sub || ' '}</div>
                    {w ? (
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                          <div className="vm-load h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.round(load * 100)}%` }} />
                        </div>
                        <span className="text-[10.5px] text-muted tnum">{t('sched.load')} <CountUp value={Math.round(load * 100)} suffix="%" /></span>
                      </div>
                    ) : <div className="mt-1.5 text-[10.5px] font-medium text-muted">{t('sched.offShift')}</div>}
                  </div>
                );
              })}
            </div>
            {/* Day grid */}
            <div className="relative flex" style={{ height: H + 12 }}>
              <div className="relative w-16 shrink-0">
                {marks.map(m => (
                  <span key={m} className="absolute right-2 -translate-y-1/2 font-mono text-[10.5px] text-muted" style={{ top: (m - open) * PX + 6 }}>{fmt.time(m)}</span>
                ))}
              </div>
              {lanes.map(lane => {
                const w = workRange(lane.doc, day);
                const busy = busyBlocks(lane.doc, day);
                const g = ghost && ghost.lane === lane.key ? ghost : null;
                return (
                  <div key={lane.key} className="relative min-w-[188px] flex-1 border-l border-line"
                    onPointerMove={e => onMove(lane, e)} onPointerLeave={() => setGhost(null)}
                    onClick={e => { if (g && !(e.target as Element).closest('[data-appt],[data-busy]')) setNewSlot({ lane, day, m: g.m }); }}
                    style={{ marginTop: 6, height: H, cursor: g ? 'pointer' : undefined }}>
                    {/* off-hours */}
                    {!w ? <div className="absolute inset-0 bg-slate-500/15" /> : (
                      <>
                        {w[0] > open && <div className="absolute inset-x-0 top-0 bg-slate-500/15" style={{ height: (w[0] - open) * PX }} />}
                        {w[1] < close && <div className="absolute inset-x-0 bottom-0 bg-slate-500/15" style={{ height: (close - w[1]) * PX }} />}
                      </>
                    )}
                    {/* hour lines solid, half hours dashed */}
                    {halves.map(m => (
                      <div key={m} className={cn('absolute inset-x-0', m % 60 === 0 ? 'h-px bg-line' : 'border-t border-dashed border-line/60')} style={{ top: (m - open) * PX }} />
                    ))}
                    {g && (
                      <div className="pointer-events-none absolute inset-x-1.5 z-[1] flex items-start gap-1 rounded-xl border border-dashed border-mint bg-mint/10 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 [&_svg]:size-3.5"
                        style={{ top: (g.m - open) * PX + 2, height: g.dur * PX - 4 }}>
                        <Plus />{t('book.new.ghost')} · {fmt.time(g.m)}
                      </div>
                    )}
                    {busy.filter(b => b.to > open && b.from < close).map((b, i) => (
                      <div key={`b${i}`} data-busy="" title={`${busyLabel(b.label)} · ${fmtMin(b.from)}–${fmtMin(b.to)}`}
                        className="vm-stripes absolute inset-x-1.5 overflow-hidden rounded-xl bg-coral/8 px-2 py-1 text-[11px] font-medium text-rose-800 ring-1 ring-coral/25 dark:text-rose-200"
                        style={{ top: (Math.max(b.from, open) - open) * PX + 1, height: (Math.min(b.to, close) - Math.max(b.from, open)) * PX - 2 }}>
                        <span className="truncate">{busyLabel(b.label)}</span>
                      </div>
                    ))}
                    {booked(lane).map(b => {
                      const a = b.appt;
                      const draft = a.status === 'draft';
                      const h = (b.to - b.from) * PX - 3;
                      const svc = serviceById(ctx, a.service_id)?.name || '';
                      const video = /video/i.test(a.service_id || '');
                      return (
                        <button key={a.id} type="button" data-appt={a.id} onClick={() => setDetails(a)}
                          title={`${a.name || L('customer')} · ${svc} · ${fmtMin(b.from)}–${fmtMin(b.to)}`}
                          className={cn('vm-tilt absolute inset-x-1.5 flex overflow-hidden rounded-xl text-left text-[11px] leading-tight shadow-card',
                            draft ? 'border border-dashed border-indigo bg-indigo/12 text-fg' : 'border border-line bg-surface text-fg',
                            isFresh(a.id) && 'vm-new')}
                          style={{ top: (b.from - open) * PX + 1.5, height: h }}>
                          <span className={cn('w-1 shrink-0', draft ? 'bg-indigo' : 'bg-peach')} />
                          <span className="min-w-0 flex-1 px-2 py-1.5">
                            <span className="flex items-center gap-1 truncate font-mono text-[10.5px] text-muted">{fmt.time(b.from)}–{fmt.time(b.to)}{video && <Video className="size-3 shrink-0" />}</span>
                            <span className="block truncate text-[12.5px] font-semibold">{a.name || L('customer')}</span>
                            {h > 52 && !lane.service && <span className="block truncate text-muted">{svc}</span>}
                            {h > 52 && lane.service && a.phone && <span className="block truncate font-mono text-muted">{a.phone}</span>}
                          </span>
                        </button>
                      );
                    })}
                    {today && now > open && now < close && (
                      <div className="pointer-events-none absolute inset-x-0 z-[2] h-0.5 bg-coral shadow-[0_0_10px_var(--coral)]" style={{ top: (now - open) * PX }}>
                        <span className="absolute -top-[3px] -left-1 size-2 rounded-full bg-coral"><span className="vm-ping absolute inset-0 rounded-full bg-coral" /></span>
                      </div>
                    )}
                  </div>
                );
              })}
              {today && now > open && now < close && (
                <span className="pointer-events-none absolute left-1 z-[3] -translate-y-1/2 rounded-full bg-coral px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow"
                  style={{ top: (now - open) * PX + 6 }}>{fmt.time(now)}</span>
              )}
            </div>
          </div>
        </div>
      </Card>
      <BookingDetails appt={details} onClose={() => setDetails(null)} />
      <NewBooking slot={newSlot} onClose={() => setNewSlot(null)} />
    </div>
  );
}
