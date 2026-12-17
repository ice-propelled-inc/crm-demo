/* Quality scores of conversations (Live, owner): select conversations on the Conversations page and score them.
 * Rules count the repeats and the reply delays; the LLM finds unanswered questions, abuse, hacking and requests
 * for a person (backend function "quality"). The table shows the stored scores of the selected conversations,
 * or the newest scores when nothing is selected. */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Gauge, ListChecks, Sparkles, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { callFn } from '@/live/api';
import { useApp } from '@/store/app';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader } from '@/components/ui';
import type { Call } from '@/types';

export const MAX_SCORE = 30;

/** AI summaries of conversations (owner, on demand; backend function "quality", actions summarize / summaries). */
interface Summary { call_id: string; summary: string; created_at: string }
type SummaryMap = Record<string, Summary>;
const summariesKey = (business: string) => ['summaries', business];
/** The stored summaries of the business, by conversation id (loaded when `enabled`). */
export function useSummaries(business: string, enabled: boolean): SummaryMap {
  const q = useQuery({
    queryKey: summariesKey(business),
    queryFn: async () => Object.fromEntries((await callFn<{ summaries: Summary[] }>('quality', { action: 'summaries', business })).summaries.map(s => [s.call_id, s])) as SummaryMap,
    enabled,
  });
  useErrorToast(q.error);
  return q.data || {};
}

/** A load error shows once as a toast (the panel has no place for it). */
function useErrorToast(e: Error | null) {
  useEffect(() => { if (e) toast.error(e.message, { id: e.message }); }, [e]);
}

interface Score {
  call_id: string; channel: string; scored_at: string;
  ai_repeats: number; confirm_repeats: number; customer_repeats: number;
  unanswered: number; abuse: number; hacking: number; human_requests: number;
  latency_turns: number | null; latency_avg_ms: number | null; latency_std_ms: number | null;
  latency_p90_ms: number | null; latency_max_ms: number | null; latency_over: number | null; expected_ms: number | null;
  details: Record<string, { text?: string; times?: number; question?: string; quote?: string; type?: string }[]>;
}

const COUNTS = ['ai_repeats', 'confirm_repeats', 'customer_repeats', 'unanswered', 'abuse', 'hacking', 'human_requests'] as const;
const BAD: Partial<Record<typeof COUNTS[number], 'amber' | 'red'>> = {
  ai_repeats: 'amber', customer_repeats: 'amber', unanswered: 'amber', abuse: 'red', hacking: 'red', human_requests: 'amber',
};

// Pooled average and standard deviation of all measured turns of the shown calls.
function pooled(rows: Score[]) {
  const m = rows.filter(r => r.latency_turns && r.latency_avg_ms != null);
  const n = m.reduce((a, r) => a + r.latency_turns!, 0);
  if (!n) return null;
  const avg = m.reduce((a, r) => a + r.latency_turns! * r.latency_avg_ms!, 0) / n;
  const sq = m.reduce((a, r) => a + r.latency_turns! * ((r.latency_std_ms || 0) ** 2 + r.latency_avg_ms! ** 2), 0) / n;
  const over = m.reduce((a, r) => a + (r.latency_over || 0), 0);
  return { n, avg: Math.round(avg), std: Math.round(Math.sqrt(Math.max(0, sq - avg * avg))), over, expected: m[0].expected_ms };
}

const signed = (v: number) => `${v > 0 ? '+' : ''}${v}`;

export function QualityPanel({ calls, selected, visible, onSelect }: {
  calls: Record<string, Call>; selected: Set<string>; visible: string[]; onSelect: (ids: Set<string>) => void;
}) {
  const { t, fmt } = useI18n();
  const business = useApp(s => s.business)!.id;
  const states = useApp(s => s.states);
  const [open, setOpen] = useState<string | null>(null);
  const client = useQueryClient();

  useSummaries(business, true);
  const summing = useMutation({
    mutationFn: () => callFn<{ summaries: Summary[]; failed: { call_id: string; error: string }[] }>('quality', { action: 'summarize', business, call_ids: [...selected] }),
    onSuccess: r => {
      client.setQueryData<SummaryMap>(summariesKey(business), m => ({ ...m, ...Object.fromEntries(r.summaries.map(x => [x.call_id, x])) }));
      if (r.failed.length) toast.error(t('sum.failed', { n: r.failed.length, e: r.failed[0].error }));
      else toast.success(t('sum.done', { n: r.summaries.length }));
    },
    onError: e => toast.error(e.message),
  });
  const summarize = () => summing.mutate();

  const scoresKey = ['quality-scores', business];
  const scoresQ = useQuery({
    queryKey: scoresKey,
    queryFn: async () => Object.fromEntries((await callFn<{ scores: Score[] }>('quality', { action: 'list', business })).scores.map(s => [s.call_id, s])) as Record<string, Score>,
  });
  useErrorToast(scoresQ.error);
  const scores = useMemo(() => scoresQ.data || {}, [scoresQ.data]);

  const scoring = useMutation({
    mutationFn: () => callFn<{ scored: Score[]; failed: { call_id: string; error: string }[] }>('quality', { action: 'score', business, call_ids: [...selected] }),
    onSuccess: r => {
      client.setQueryData<Record<string, Score>>(scoresKey, s => ({ ...s, ...Object.fromEntries(r.scored.map(x => [x.call_id, x])) }));
      if (r.failed.length) toast.error(t('q.failed', { n: r.failed.length, e: r.failed[0].error }));
      else toast.success(t('q.done', { n: r.scored.length }));
    },
    onError: e => toast.error(e.message),
  });
  const score = () => scoring.mutate();
  const busy = scoring.isPending;

  const rows = useMemo(() => {
    const all = Object.values(scores).sort((a, b) => b.scored_at.localeCompare(a.scored_at));
    return selected.size ? all.filter(s => selected.has(s.call_id)) : all.slice(0, 50);
  }, [scores, selected]);
  const total = (k: typeof COUNTS[number]) => rows.reduce((a, r) => a + (r[k] || 0), 0);
  const lat = pooled(rows);
  const name = (id: string) => {
    const c = calls[id];
    return states[id]?.fields?.name || c?.phone || t('live.chatVisitor');
  };

  return (
    <Card className="mb-5 overflow-hidden">
      <CardHeader icon={<Gauge />} title={t('q.title')} sub={t('q.sub', { max: MAX_SCORE })} right={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => onSelect(new Set(visible.slice(0, MAX_SCORE)))}><ListChecks />{t('q.selectShown')}</Button>
          {selected.size > 0 && <Button variant="ghost" size="sm" onClick={() => onSelect(new Set())}><X />{t('q.clear')}</Button>}
          <Button size="sm" onClick={summarize} disabled={summing.isPending || !selected.size || selected.size > MAX_SCORE}>
            <Sparkles />{summing.isPending ? t('sum.running') : t('sum.run', { n: selected.size })}
          </Button>
          <Button size="sm" onClick={score} disabled={busy || !selected.size || selected.size > MAX_SCORE}>
            <Gauge />{busy ? t('q.scoring') : t('q.score', { n: selected.size })}
          </Button>
        </div>
      } />
      <div className="grid grid-cols-1 gap-3 border-t border-line p-4">
        <p className="text-xs text-muted">{selected.size ? t('q.showSelected', { n: rows.length, sel: selected.size }) : t('q.showNewest', { n: rows.length })}</p>
        {rows.length > 0 && (
          <div className="flex flex-wrap gap-2 text-[12.5px]">
            {COUNTS.map(k => <Badge key={k} tone={total(k) && BAD[k] ? BAD[k] : 'gray'}>{t(`q.m.${k}`)}: {total(k)}</Badge>)}
            {lat && (
              <Badge tone={lat.expected && lat.avg > lat.expected ? 'amber' : 'green'}>
                {t('q.latSummary', { avg: lat.avg, std: lat.std, exp: lat.expected ?? '—', d: lat.expected ? signed(lat.avg - lat.expected) : '—', over: lat.over, n: lat.n })}
              </Badge>
            )}
          </div>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[12.5px]">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1.5 pr-2 font-medium">{t('q.col.conv')}</th>
                  {COUNTS.map(k => <th key={k} className="px-1 py-1.5 text-right font-medium">{t(`q.s.${k}`)}</th>)}
                  <th className="px-1 py-1.5 text-right font-medium">{t('q.col.lat')}</th>
                  <th className="px-1 py-1.5 text-right font-medium">{t('q.col.dExp')}</th>
                  <th className="px-1 py-1.5 text-right font-medium">{t('q.col.dAvg')}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="tnum">
                {rows.map(r => {
                  const isOpen = open === r.call_id;
                  const items = Object.entries(r.details || {}).filter(([k, v]) => k !== 'latency' && Array.isArray(v) && v.length);
                  return (
                    <Fragment key={r.call_id}>
                      <tr className="border-t border-line">
                        <td className="py-1.5 pr-2">
                          <div className="font-medium text-fg">{name(r.call_id)}</div>
                          <div className="text-xs text-muted">{calls[r.call_id] ? fmt.stamp(calls[r.call_id].started_at) : r.call_id.slice(0, 8)}</div>
                        </td>
                        {COUNTS.map(k => <td key={k} className={cn('px-1 text-right', r[k] && BAD[k] === 'red' && 'font-semibold text-rose-600', !r[k] && 'text-muted')}>{r[k]}</td>)}
                        <td className="px-1 text-right">{r.latency_avg_ms != null ? `${r.latency_avg_ms} ± ${r.latency_std_ms} (p90 ${r.latency_p90_ms})` : '—'}</td>
                        <td className={cn('px-1 text-right', r.latency_avg_ms != null && r.expected_ms != null && r.latency_avg_ms > r.expected_ms && 'text-amber-600')}>
                          {r.latency_avg_ms != null && r.expected_ms != null ? signed(r.latency_avg_ms - r.expected_ms) : '—'}
                        </td>
                        <td className="px-1 text-right">{r.latency_avg_ms != null && lat ? signed(r.latency_avg_ms - lat.avg) : '—'}</td>
                        <td className="pl-1 text-right">
                          {items.length > 0 && (
                            <Button variant="ghost" size="icon-sm" onClick={() => setOpen(isOpen ? null : r.call_id)} aria-expanded={isOpen} aria-label={t('q.details')}>
                              <ChevronDown className={cn('transition', isOpen && 'rotate-180')} />
                            </Button>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr><td colSpan={COUNTS.length + 5} className="pb-3">
                          <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-2 p-3 text-[12.5px]">
                            {items.map(([k, v]) => (
                              <div key={k}>
                                <div className="text-xs font-medium text-muted">{t(`q.m.${k}` as 'q.m.abuse')}</div>
                                <ul className="list-disc pl-5">
                                  {v.map((x, i) => (
                                    <li key={i}>{x.type ? `[${x.type}] ` : ''}{x.question || x.text || x.quote}{x.times ? ` ×${x.times}` : ''}
                                      {x.question && x.quote && x.quote !== x.question ? <span className="text-muted"> — “{x.quote}”</span> : null}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!rows.length && <p className="text-[13px] text-muted">{t('q.empty')}</p>}
      </div>
    </Card>
  );
}
