/* Bookings (appointments, orders, jobs): booked by the AI assistant or the administrator. */
import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { CalendarDays, ClipboardList } from 'lucide-react';
import { useApp } from '@/store/app';
import { setAppointmentStatus, usePending } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels, useSchedCtx } from '@/hooks';
import { fieldValue, lower, resourceField, statusLabel } from '@/lib/labels';
import { doctorById, serviceById } from '@/lib/schedule';
import { bizNow, dateKey, parseDate } from '@/lib/time';
import { cn } from '@/lib/cn';
import { Badge, Card, CardHeader, Empty, PageHead, Select } from '@/components/ui';
import { STATUS_TONE } from './Overview';
import { FilterBar, ListGrid, ListHead, SearchInput, listBody, listRow, rowAction, rowFull, rowMeta } from './common';
import type { Appointment } from '@/types';

const COLS = '@3xl:grid-cols-[auto_minmax(6rem,1fr)_minmax(7rem,1.2fr)_minmax(7rem,1.3fr)_auto]';
const DOT: Record<string, string> = { amber: 'bg-amber-500', teal: 'bg-teal-500', green: 'bg-emerald-500', red: 'bg-rose-500', gray: 'bg-zinc-400' };

export function Appointments() {
  const { t, td, lang, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const config = useApp(s => s.config)!;
  const appointments = useApp(s => s.appointments);
  const pending = usePending();
  const [q, setQ] = useState('');
  const [show, setShow] = useState('upcoming');

  const list = useMemo(() => {
    const today = dateKey(bizNow());
    const needle = q.trim().toLowerCase();
    return Object.values(appointments)
      .filter(a => (show === 'upcoming' ? !a.start || a.start.slice(0, 10) >= today : show === 'all' || a.status === show))
      .filter(a => !needle || [a.name, a.phone].some(v => String(v || '').toLowerCase().includes(needle)))
      .sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'));
  }, [appointments, q, show]);

  const chips = useMemo(() => {
    const today = dateKey(bizNow());
    const all = Object.values(appointments);
    return [
      { id: 'upcoming', label: t('book.upcoming'), n: all.filter(a => !a.start || a.start.slice(0, 10) >= today).length },
      { id: 'all', label: t('book.all'), n: all.length },
      ...config.appointment_statuses.map(s => ({ id: s.id, label: statusLabel(config, s.id, lang), n: all.filter(a => a.status === s.id).length })),
    ];
  }, [appointments, config, lang, t]);

  // Booking fields without their own column (complaint, insurance, address, order items...).
  const own = ['name', 'phone', 'service', 'datetime', resourceField(config)];
  const details = (a: Appointment) => config.appointment_fields
    .filter(f => !own.includes(f.id) && a[f.id] != null && a[f.id] !== '')
    .map(f => ({ label: td(f.label), value: ctx ? fieldValue(ctx, f.id, a[f.id], lang) : String(a[f.id]) }));

  return (
    <div>
      <PageHead title={L('bookings')} sub={t('book.sub', { admin: lower(L('admin')), tz: config.clinic.timezone })} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder={t('book.search')} />
        <div role="radiogroup" aria-label={t('book.show')} className="flex flex-wrap items-center gap-1.5">
          {chips.map(c => {
            const on = show === c.id;
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setShow(c.id)}
                className={cn('relative z-0 inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors',
                  on ? 'border-transparent text-brand-fg' : 'border-line bg-surface/60 text-fg-2 hover:text-fg')}
              >
                {on && <motion.span layoutId="book-chip" className="absolute inset-0 -z-10 rounded-full bg-peach shadow-[var(--glow-peach)]" transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }} />}
                {c.label}
                <span className={cn('min-w-5 rounded-full px-1.5 text-center text-[11px] leading-[18px] font-semibold tnum', on ? 'bg-black/10' : 'bg-surface-3')}>{c.n}</span>
              </button>
            );
          })}
        </div>
      </FilterBar>

      <Card className="overflow-hidden">
        <CardHeader icon={<ClipboardList />} title={L('bookings')} right={<Badge>{list.length}</Badge>} />
        <ListGrid cols={COLS}>
          <ListHead>
            <span>{t('book.col.datetime')}</span><span>{L('customer')}</span><span>{t('book.col.service')} · {L('resource')}</span>
            <span>{t('book.col.details')}</span><span>{t('book.col.status')}</span>
          </ListHead>
          {list.length === 0 && <Empty className={rowFull} icon={<CalendarDays />} title={t('book.empty')} />}
          <ul className={listBody}>
            {list.map(a => {
              const svc = ctx && serviceById(ctx, a.service_id);
              const doc = ctx && doctorById(ctx, a.doctor_id);
              const d = a.start ? parseDate(a.start) : null;
              const det = details(a);
              return (
                <li key={a.id} className={listRow}>
                  <div className="flex items-center gap-3">
                    {d ? (
                      <span className="grid grid-cols-1 w-11 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 py-1 text-center leading-tight">
                        <span className="text-[9.5px] font-semibold text-rose-600 uppercase dark:text-rose-400">{fmt.weekdayShort(d)}</span>
                        <span className="text-[15px] font-semibold text-fg tnum">{d.getDate()}</span>
                      </span>
                    ) : <span className="grid grid-cols-1 size-11 place-items-center rounded-lg border border-dashed border-line-strong text-muted">—</span>}
                    <div className="min-w-0 text-[12.5px]">
                      <div className="whitespace-nowrap font-medium text-fg">{d ? fmt.dayMonth(d) : '—'}</div>
                      <div className="whitespace-nowrap text-muted tnum">{a.start ? fmt.time(Number(a.start.slice(11, 13)) * 60 + Number(a.start.slice(14, 16))) : ''}{a.end ? `–${fmt.time(Number(a.end.slice(11, 13)) * 60 + Number(a.end.slice(14, 16)))}` : ''}</div>
                    </div>
                  </div>
                  <div className={rowMeta}>
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-medium text-fg">{a.name || '—'}</div>
                      <div className="truncate font-mono text-xs text-muted">{a.phone || ''}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] text-fg-2">{svc?.name || a.service_id || '—'}</div>
                      <div className="truncate text-xs text-muted">{doc?.name || (a.doctor_id ? a.doctor_id : <span className="italic">{t('book.assignedLater')}</span>)}</div>
                    </div>
                    <div className="min-w-0 text-[12px] leading-relaxed">
                      {det.length ? det.map(x => (
                        <div key={x.label} className="truncate" title={`${x.label}: ${x.value}`}><span className="text-muted">{x.label}:</span> <span className="text-fg-2">{x.value}</span></div>
                      )) : <span className="text-muted">—</span>}
                    </div>
                  </div>
                  <div className={cn('flex items-center gap-2', rowAction)}>
                    <span className={cn('size-2 shrink-0 rounded-full', DOT[STATUS_TONE[a.status] || 'gray'] || DOT.gray)} />
                    <Select value={String(pending[`appt:${a.id}`] ?? a.status)} disabled={`appt:${a.id}` in pending} onChange={e => setAppointmentStatus(a.id, e.target.value)} className="h-8 w-auto min-w-32 text-[12.5px] font-medium" aria-label={t('book.col.status')}>
                      {config.appointment_statuses.map(s => <option key={s.id} value={s.id}>{statusLabel(config, s.id, lang)}</option>)}
                    </Select>
                  </div>
                </li>
              );
            })}
          </ul>
        </ListGrid>
      </Card>
    </div>
  );
}
