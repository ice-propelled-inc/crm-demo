/* Tasks: callbacks, urgent callbacks and coverage checks the AI created. */
import { useMemo, useState } from 'react';
import { BookOpen, CalendarClock, Check, ListChecks, MessagesSquare, ShieldCheck } from 'lucide-react';
import { useApp } from '@/store/app';
import { setTaskStatus } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels, useNow, useSchedCtx } from '@/hooks';
import { navigate } from '@/lib/router';
import { statusLabel, taskStatusLabel, taskStatuses, taskTypeLabel } from '@/lib/labels';
import { serviceById } from '@/lib/schedule';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader, Empty, PageHead, Select, Tip, type Tone } from '@/components/ui';
import { FilterBar, FilterLabel, ListGrid, ListHead, SearchInput, listBody, listRow, rowAction, rowFull, rowMeta } from './common';

const TYPE_TONE: Record<string, Tone> = { urgent_callback: 'red', callback: 'amber', coverage_check: 'violet' };
const STATUS_TONE: Record<string, Tone> = { pending: 'amber', acknowledged: 'violet', resolved: 'green', declined: 'gray' };
const COLS = '@3xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_auto_auto]';
const isOpen = (s: string) => s === 'pending' || s === 'acknowledged';

export function Tasks() {
  const { t, lang, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const tasks = useApp(s => s.tasks);
  const calls = useApp(s => s.calls);
  const config = useApp(s => s.config)!;
  const now = useNow(30000);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('open');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rank = (tk: { status: string; type: string }) => (isOpen(tk.status) ? 0 : 2) + (tk.type === 'urgent_callback' ? 0 : 1);
    return Object.values(tasks)
      .sort((a, b) => rank(a) - rank(b) || String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .filter(tk => (status === 'open' ? isOpen(tk.status) : status === 'all' || tk.status === status))
      .filter(tk => !needle || [tk.name, tk.phone, tk.reason].some(v => String(v || '').toLowerCase().includes(needle)));
  }, [tasks, q, status]);

  const coverage = config.appointment_fields.some(f => f.id === 'insurance_type');
  const statuses = taskStatuses(config);

  return (
    <div>
      <PageHead title={t('tasks.title')} sub={coverage ? t('tasks.sub') : t('tasks.subShort')} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder={t('tasks.search')} />
        <FilterLabel label={t('tasks.status')}>
          <Select value={status} onChange={e => setStatus(e.target.value)} className="h-9 w-auto min-w-36">
            <option value="open">{t('tasks.open')}</option>
            <option value="all">{t('tasks.all')}</option>
            {statuses.map(s => <option key={s.id} value={s.id}>{taskStatusLabel(config, s.id, lang)}</option>)}
          </Select>
        </FilterLabel>
      </FilterBar>

      <Card className="mb-5 overflow-hidden">
        <CardHeader icon={<ListChecks />} title={t('tasks.queue')} right={<Badge>{list.length}</Badge>} />
        <ListGrid cols={COLS}>
          <ListHead>
            <span>{t('tasks.col.task')}</span><span>{L('customer')}</span><span>{L('booking')}</span>
            <span>{t('tasks.col.due')}</span><span>{t('tasks.col.status')}</span><span className="w-8" />
          </ListHead>
          {list.length === 0 && <Empty className={rowFull} icon={<Check />} title={t('tasks.empty')} />}
          <ul className={listBody}>
            {list.map(tk => {
              const appt = tk.appointment_id && ctx ? ctx.appointments[tk.appointment_id] : undefined;
              const due = tk.due_at ? new Date(tk.due_at) : null;
              const late = Boolean(due && due.getTime() < now && isOpen(tk.status));
              const hasCall = Boolean(tk.call_id && calls[tk.call_id]);
              return (
                <li key={tk.id} className={cn(listRow, !isOpen(tk.status) && 'opacity-70')}>
                  <div className="min-w-0">
                    <Badge tone={TYPE_TONE[tk.type] || 'gray'} dot={tk.type === 'urgent_callback' && isOpen(tk.status)} pulse>{taskTypeLabel(config, tk.type, lang)}</Badge>
                    {tk.reason && <p className="mt-1 text-[12.5px] leading-relaxed text-fg-2">{tk.reason}</p>}
                  </div>
                  <div className={rowMeta}>
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-medium text-fg">{tk.name || '—'}</div>
                      <div className="truncate text-xs text-muted tnum">{tk.phone || ''}</div>
                    </div>
                    <div className="min-w-0 text-[12.5px]">
                      {appt ? (
                        <>
                          <div className="truncate text-fg-2">{(ctx && serviceById(ctx, appt.service_id)?.name) || appt.service_id || ''}</div>
                          <div className="truncate text-xs text-muted">{appt.start ? fmt.shortDateTime(appt.start) : statusLabel(config, appt.status, lang)}</div>
                        </>
                      ) : <span className="text-muted">—</span>}
                    </div>
                    <div className="text-[12.5px] text-fg-2 tnum">
                      {due ? (
                        <span className="flex flex-wrap items-center gap-1.5">
                          {late && <Badge tone="red">{t('tasks.overdue')}</Badge>}
                          <span className="flex items-center gap-1"><CalendarClock className="size-3.5 text-muted" />{fmt.stamp(tk.due_at)}</span>
                        </span>
                      ) : <span className="text-muted">—</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn('size-2 shrink-0 rounded-full', {
                        amber: 'bg-amber-500', violet: 'bg-violet-500', green: 'bg-emerald-500', gray: 'bg-zinc-400',
                      }[STATUS_TONE[tk.status] as 'amber' | 'violet' | 'green' | 'gray'] || 'bg-zinc-400')} />
                      <Select
                        value={tk.status}
                        onChange={e => setTaskStatus(tk.id, e.target.value)}
                        className="h-8 w-auto min-w-28 text-[12.5px] font-medium"
                        aria-label={t('tasks.col.status')}
                      >
                        {statuses.map(s => <option key={s.id} value={s.id}>{taskStatusLabel(config, s.id, lang)}</option>)}
                      </Select>
                    </div>
                  </div>
                  <div className={cn('@3xl:text-right', rowAction)}>
                    <Tip content={hasCall ? t('tasks.conversation') : t('tasks.notLoaded')}>
                      <span>
                        <Button variant="ghost" size="icon-sm" disabled={!hasCall} aria-label={t('tasks.conversation')}
                          onClick={() => { useApp.setState({ activeCallId: tk.call_id! }); navigate('live'); }}>
                          <MessagesSquare />
                        </Button>
                      </span>
                    </Tip>
                  </div>
                </li>
              );
            })}
          </ul>
        </ListGrid>
      </Card>

      {coverage && (
        <Card>
          <CardHeader icon={<ShieldCheck />} title={t('tasks.coverage')} right={<Badge tone="violet">{t('tasks.canada')}</Badge>} />
          <div className="grid gap-3 px-4 pb-4 @3xl:grid-cols-2">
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
