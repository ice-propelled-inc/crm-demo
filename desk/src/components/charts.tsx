/* Charts on Recharts (the shadcn/ui Charts approach): theme colors from CSS variables, tooltips in desk style. */
import type { ReactNode } from 'react';
import {
  Bar, BarChart, CartesianGrid, LabelList, PolarAngleAxis, RadialBar, RadialBarChart, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useI18n } from '@/i18n';
import { bizNow, dateKey } from '@/lib/time';
import type { Tone } from '@/components/ui';

/* Chart series colors (validated: categorical, both themes): AI-led violet, staff-led sky. */
const AI = '#8b5cf6';
const STAFF = '#0ea5e9';
const TONE: Record<Tone, string> = { gray: '#a1a1aa', green: '#10b981', amber: '#f59e0b', red: '#f43f5e', violet: '#8b5cf6', sky: '#0ea5e9', teal: '#14b8a6' };
const tick = { fill: 'var(--muted)', fontSize: 10.5 };

type Day = { d: Date; ai: number; staff: number };
type Row = Day & { key: string; total: number | null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BarShapeProps = any;
const TOP: [number, number, number, number] = [4, 4, 0, 0];
const TOTAL = { fontSize: 11, fontWeight: 600, fill: 'var(--fg-2)' };
const R = 999;

/** Stacked columns: conversations per day, AI-led (bottom) and staff-led (top). */
export function ActivityChart({ days }: { days: Day[] }) {
  const { t, fmt } = useI18n();
  const today = dateKey(bizNow());
  const data: Row[] = days.map(x => ({ ...x, key: dateKey(x.d), total: x.ai + x.staff || null }));
  const label = (key: string) => {
    const x = days.find(d => dateKey(d.d) === key);
    return x ? `${fmt.weekdayShort(x.d)} ${x.d.getDate()}` : key;
  };

  return (
    <div>
      <div className="mb-3 flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: AI }} />{t('ov.legend.ai')}</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: STAFF }} />{t('ov.legend.staff')}</span>
      </div>
      <div className="h-[192px] w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 18, right: 0, bottom: 0, left: -18 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="key" tickLine={false} axisLine={{ stroke: 'var(--line-strong)' }} interval={0}
              tick={({ x, y, payload }) => (
                <text x={x} y={Number(y) + 12} textAnchor="middle" fontSize={10.5} fill={payload.value === today ? 'var(--fg)' : 'var(--muted)'} fontWeight={payload.value === today ? 600 : 400}>
                  {label(payload.value)}
                </text>
              )}
            />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={tick} width={42} />
            <Tooltip
              cursor={{ fill: 'var(--surface-3)', opacity: 0.6, radius: 6 }}
              content={({ active, payload }) => {
                const x = active && payload?.[0]?.payload as (Day & { key: string }) | undefined;
                if (!x) return null;
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-pop">
                    <div className="mb-1 font-medium text-muted">{fmt.shortDate(x.d)}</div>
                    <div className="flex items-center gap-2"><span className="h-0.5 w-3 rounded" style={{ background: AI }} /><b className="text-fg tnum">{x.ai}</b><span className="text-muted">{t('ov.legend.ai')}</span></div>
                    <div className="flex items-center gap-2"><span className="h-0.5 w-3 rounded" style={{ background: STAFF }} /><b className="text-fg tnum">{x.staff}</b><span className="text-muted">{t('ov.legend.staff')}</span></div>
                  </div>
                );
              }}
            />
            {/* The top segment of a column has round corners and the column total above it. */}
            <Bar dataKey="ai" stackId="a" fill={AI} maxBarSize={24}
              shape={(p: BarShapeProps) => <Rectangle {...p} radius={p.payload.staff ? 0 : TOP} />}>
              <LabelList valueAccessor={(e: { payload: Row }) => (e.payload.staff ? null : e.payload.total)} position="top" {...TOTAL} />
            </Bar>
            <Bar dataKey="staff" stackId="a" fill={STAFF} maxBarSize={24} radius={TOP}>
              <LabelList valueAccessor={(e: { payload: Row }) => (e.payload.staff ? e.payload.total : null)} position="top" {...TOTAL} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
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

const cut = (s: string, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Horizontal bars: how many conversations reached each script stage. */
export function FunnelChart({ rows, total }: { rows: { id: string; label: string; n: number }[]; total: number }) {
  const { t } = useI18n();
  const data = rows.map(x => ({ ...x, rest: Math.max(0, total - x.n) }));
  return (
    <div>
      <div style={{ height: rows.length * 30 + 8 }} className="w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 0, bottom: 4, left: 0 }} barCategoryGap={9}>
            <XAxis type="number" hide domain={[0, Math.max(1, total)]} />
            <YAxis type="category" dataKey="label" width="auto" tickLine={false} axisLine={false} tickFormatter={v => cut(String(v))} tick={{ fill: 'var(--fg-2)', fontSize: 13 }} />
            {/* The count of each stage on the right (also 0). */}
            <YAxis yAxisId="n" orientation="right" type="category" dataKey="n" width={36} tickLine={false} axisLine={false} tick={{ fill: 'var(--fg)', fontSize: 13, fontWeight: 600 }} />
            {/* Reached part and the rest of the track, round at the outer ends. */}
            <Bar dataKey="n" stackId="f" fill="var(--brand)" animationDuration={500}
              shape={(p: BarShapeProps) => <Rectangle {...p} radius={p.payload.rest ? [R, 0, 0, R] : R} />} />
            <Bar dataKey="rest" stackId="f" fill="var(--surface-3)" isAnimationActive={false}
              shape={(p: BarShapeProps) => <Rectangle {...p} radius={p.payload.n ? [0, R, R, 0] : R} />} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{t('ov.funnel')}</caption>
        <tbody>{rows.map(x => <tr key={x.id}><td>{x.label}</td><td>{x.n}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

/** Progress ring (0…1) with a centre label. */
export function ProgressRing({ value, size = 40, stroke = 4, tone = 'teal', children }: { value: number; size?: number; stroke?: number; tone?: Tone; children?: ReactNode }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <RadialBarChart
        width={size} height={size} data={[{ v }]} startAngle={90} endAngle={-270}
        innerRadius={size / 2 - stroke} outerRadius={size / 2} barSize={stroke} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
      >
        <PolarAngleAxis type="number" domain={[0, 1]} tick={false} axisLine={false} />
        <RadialBar dataKey="v" fill={TONE[tone]} cornerRadius={stroke} background={{ fill: 'var(--surface-3)' }} animationDuration={800} />
      </RadialBarChart>
      <span className="absolute inset-0 grid grid-cols-1 place-items-center text-[11px] font-semibold text-fg tnum">{children}</span>
    </span>
  );
}
