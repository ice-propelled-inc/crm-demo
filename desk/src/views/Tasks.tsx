/* Tasks: callbacks, urgent callbacks and coverage checks the AI created, on a board of 3 columns
   (Pending / In progress / Done). Urgent tasks come first with a coral strip. */
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, CalendarClock, Check, Hand, MessagesSquare, RotateCcw, ShieldCheck } from 'lucide-react';
import { useApp } from '@/store/app';
import { setTaskStatus, usePending } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels, useNow, useSchedCtx } from '@/hooks';
import { navigate } from '@/lib/router';
import { statusLabel, taskStatusLabel, taskTypeLabel } from '@/lib/labels';
import { serviceById } from '@/lib/schedule';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader, PageHead, Tip, type Tone } from '@/components/ui';
import { FilterBar, SearchInput } from './common';

const TYPE_TONE: Record<string, Tone> = { urgent_callback: 'red', callback: 'amber', coverage_check: 'violet' };
const isOpen = (s: string) => s === 'pending' || s === 'acknowledged';

const COLUMNS: { id: string; tone: string; has: (s: string) => boolean }[] = [
  { id: 'pending', tone: 'bg-amber-500', has: s => s === 'pending' },
  { id: 'acknowledged', tone: 'bg-indigo', has: s => s === 'acknowledged' },
  { id: 'done', tone: 'bg-mint', has: s => s === 'resolved' || s === 'declined' },
];
const DONE_LIMIT = 30;

export function Tasks() {
  const { t, lang, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const tasks = useApp(s => s.tasks);
  const calls = useApp(s => s.calls);
  const pending = usePending();
  const busy = (id: string) => `task:${id}` in pending;
  const config = useApp(s => s.config)!;
  const now = useNow(30000);
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return Object.values(tasks)
      .sort((a, b) => (a.type === 'urgent_callback' ? 0 : 1) - (b.type === 'urgent_callback' ? 0 : 1)
        || String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .filter(tk => !needle || [tk.name, tk.phone, tk.reason].some(v => String(v || '').toLowerCase().includes(needle)));
  }, [tasks, q]);

  const coverage = config.appointment_fields.some(f => f.id === 'insurance_type');
  const colTitle = (id: string) => (id === 'done' ? t('tasks.col.done') : taskStatusLabel(config, id, lang));

  return (
    <div>
      <PageHead title={t('tasks.title')} sub={coverage ? t('tasks.sub') : t('tasks.subShort')} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder={t('tasks.search')} />
      </FilterBar>

      <div className="mb-5 grid grid-cols-1 items-start gap-4 @4xl:grid-cols-3">
        {COLUMNS.map(col => {
          const all = list.filter(tk => col.has(tk.status));
          const items = col.id === 'done' ? all.slice(0, DONE_LIMIT) : all;
          return (
            <Card key={col.id} className="flex min-h-40 flex-col">
              <CardHeader
                icon={<span className={cn('size-2.5 rounded-full', col.tone)} />}
                title={colTitle(col.id)}
                right={<Badge>{all.length}</Badge>}
              />
              <ul className="grid grid-cols-1 gap-2.5 px-3 pb-3">
                {items.length === 0 && <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[12.5px] text-muted">{t('tasks.empty')}</li>}
                <AnimatePresence initial={false}>
                  {items.map(tk => {
                    const appt = tk.appointment_id && ctx ? ctx.appointments[tk.appointment_id] : undefined;
                    const due = tk.due_at ? new Date(tk.due_at) : null;
                    const open = isOpen(tk.status);
                    const late = Boolean(due && due.getTime() < now && open);
                    const hasCall = Boolean(tk.call_id && calls[tk.call_id]);
                    const urgent = tk.type === 'urgent_callback' && open;
                    return (
                      <motion.li
                        key={tk.id}
                        layoutId={`task-${tk.id}`}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, x: 40, scale: 0.9 }}
                        transition={{ type: 'spring', bounce: 0.2, duration: 0.45 }}
                        className={cn('relative overflow-hidden rounded-xl border border-line bg-surface-2/80 p-3 pl-3.5', !open && 'opacity-75')}
                      >
                        {urgent && <span className="absolute inset-y-0 left-0 w-1 bg-coral" />}
                        <div className="flex items-start justify-between gap-2">
                          <Badge tone={TYPE_TONE[tk.type] || 'gray'} dot={urgent} pulse>{taskTypeLabel(config, tk.type, lang)}</Badge>
                          {tk.status === 'declined' && <Badge>{taskStatusLabel(config, 'declined', lang)}</Badge>}
                          {late && <Badge tone="red">{t('tasks.overdue')}</Badge>}
                        </div>
                        <div className="mt-2 truncate text-[13.5px] font-semibold text-fg">{tk.name || '—'}</div>
                        {tk.phone && <div className="truncate font-mono text-xs text-muted">{tk.phone}</div>}
                        {tk.reason && <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-2">{tk.reason}</p>}
                        {(appt || due) && (
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                            {appt && <span className="truncate">{L('booking')}: {(ctx && serviceById(ctx, appt.service_id)?.name) || appt.service_id || ''}{appt.start ? ` · ${fmt.shortDateTime(appt.start)}` : ` · ${statusLabel(config, appt.status, lang)}`}</span>}
                            {due && <span className="flex items-center gap-1 tnum"><CalendarClock className="size-3.5" />{fmt.stamp(tk.due_at)}</span>}
                          </div>
                        )}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {tk.status === 'pending' && <Button disabled={busy(tk.id)} size="xs" variant="soft" onClick={() => setTaskStatus(tk.id, 'acknowledged')}><Hand />{t('tasks.take')}</Button>}
                          {open && <Button disabled={busy(tk.id)} size="xs" variant="primary" onClick={() => setTaskStatus(tk.id, 'resolved')}><Check />{t('tasks.done')}</Button>}
                          {open && <Button disabled={busy(tk.id)} size="xs" variant="ghost" onClick={() => setTaskStatus(tk.id, 'declined')}>{t('tasks.decline')}</Button>}
                          {!open && <Button disabled={busy(tk.id)} size="xs" variant="ghost" onClick={() => setTaskStatus(tk.id, 'pending')}><RotateCcw />{t('tasks.reopen')}</Button>}
                          <span className="flex-1" />
                          <Tip content={hasCall ? t('tasks.conversation') : t('tasks.notLoaded')}>
                            <span>
                              <Button variant="ghost" size="icon-sm" disabled={!hasCall} aria-label={t('tasks.conversation')}
                                onClick={() => { useApp.setState({ activeCallId: tk.call_id! }); navigate('live'); }}>
                                <MessagesSquare />
                              </Button>
                            </span>
                          </Tip>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </Card>
          );
        })}
      </div>

      {coverage && (
        <Card>
          <CardHeader icon={<ShieldCheck />} title={t('tasks.coverage')} right={<Badge tone="violet">{t('tasks.canada')}</Badge>} />
          <div className="grid grid-cols-1 gap-3 px-4 pb-4 @3xl:grid-cols-2">
            <div className="flex gap-3 rounded-xl bg-surface-2 p-3.5 ring-1 ring-line">
              <BookOpen className="mt-0.5 size-4 shrink-0 text-violet-500" />
              <p className="text-[13px] leading-relaxed text-fg-2"><b className="text-fg">CDCP</b> · {t('tasks.cdcp')}</p>
            </div>
            <div className="flex gap-3 rounded-xl bg-surface-2 p-3.5 ring-1 ring-line">
              <BookOpen className="mt-0.5 size-4 shrink-0 text-violet-500" />
              <p className="text-[13px] leading-relaxed text-fg-2"><b className="text-fg">{t('tasks.privateTitle')}</b> · {t('tasks.private')}</p>
            </div>
          </div>
          <p className="px-4 pb-4 text-xs text-muted">{t('tasks.noInsurer')}</p>
        </Card>
      )}
    </div>
  );
}
