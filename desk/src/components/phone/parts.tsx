/* Phone mockup and the small pieces shared by the call, chat and scenario screens. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BatteryFull, SignalHigh, Wifi } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/i18n';
import { translateSystem } from '@/i18n/system';
import { useNow } from '@/hooks';
import { fmtDuration } from '@/lib/time';
import type { Message } from '@/types';

/** A phone device frame. `bare` renders only the screen (the standalone phone page on a real phone). */
export function PhoneFrame({ children, bare, className }: { children: ReactNode; bare?: boolean; className?: string }) {
  if (bare) return <div className={cn('relative flex h-full min-h-0 flex-col overflow-hidden bg-surface', className)}>{children}</div>;
  return (
    <div className={cn('relative mx-auto flex h-full max-h-[760px] w-full max-w-[352px] flex-col rounded-[2.75rem] bg-zinc-900 p-[10px] shadow-[0_30px_60px_-20px_rgb(15_23_42/0.45)] ring-1 ring-black/20 dark:bg-zinc-800 dark:ring-white/10', className)}>
      {/* side buttons */}
      <span className="absolute top-28 -left-[3px] h-10 w-[3px] rounded-l bg-zinc-700" />
      <span className="absolute top-44 -left-[3px] h-14 w-[3px] rounded-l bg-zinc-700" />
      <span className="absolute top-36 -right-[3px] h-16 w-[3px] rounded-r bg-zinc-700" />
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2.2rem] bg-surface">
        <StatusBar />
        {children}
      </div>
    </div>
  );
}

function StatusBar() {
  const { fmt } = useI18n();
  const now = useNow(15000);
  return (
    <div className="relative flex h-10 shrink-0 items-center justify-between px-6 pt-1 text-[12.5px] font-semibold text-fg tnum">
      <span>{fmt.clock(new Date(now).toISOString())}</span>
      <span className="absolute top-2 left-1/2 h-[22px] w-[86px] -translate-x-1/2 rounded-full bg-zinc-900 dark:bg-black" />
      <span className="flex items-center gap-1 [&_svg]:size-[15px]"><SignalHigh /><Wifi /><BatteryFull /></span>
    </div>
  );
}

/** Running timer "02:15" from a start time (ISO string or ms) to the end (or now). */
export function Timer({ start, end, className }: { start?: string | number | null; end?: string | number | null; className?: string }) {
  const live = Boolean(start && !end);
  const now = useNow(1000, live);
  if (!start) return null;
  const s = typeof start === 'number' ? start : new Date(start).getTime();
  const e = end ? (typeof end === 'number' ? end : new Date(end).getTime()) : now;
  return <span className={cn('tnum', className)}>{fmtDuration(e - s)}</span>;
}

/** Voice level bars (the AI assistant speaking). */
export function VoiceBars({ volume, active, className, bars = 5 }: { volume: number; active: boolean; className?: string; bars?: number }) {
  const shape = [0.55, 0.85, 1, 0.8, 0.5, 0.7, 0.9];
  return (
    <span className={cn('flex h-10 items-center gap-1', className)} aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const v = active ? Math.max(0.18, Math.min(1, volume * 2.2)) : 0.12;
        return (
          <span
            key={i}
            className="w-1.5 rounded-full bg-current transition-[height] duration-100 ease-out"
            style={{ height: `${Math.round(8 + v * 32 * shape[i % shape.length])}px`, opacity: active ? 1 : 0.5 }}
          />
        );
      })}
    </span>
  );
}

/** Three animated dots (someone is typing / listening). */
export function Dots({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)} aria-hidden>
      {[0, 1, 2].map(i => <span key={i} className="vm-dot size-1.5 rounded-full bg-current" style={{ animationDelay: `${i * 0.15}s` }} />)}
    </span>
  );
}

/**
 * Keep a transcript scrolled to the newest message while the reader is at the bottom; leave it alone once they
 * scroll up to read. Returns a callback ref for the scrolling element.
 */
export function useAutoScroll<T extends HTMLElement>(dep: unknown) {
  const [el, setEl] = useState<T | null>(null);
  const stick = useRef(true);
  useEffect(() => {
    if (!el) return;
    stick.current = true;
    const onScroll = () => { stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [el]);
  useLayoutEffect(() => {
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [el, dep]);
  return setEl;
}

/** Messenger-style bubble. `mine` = the customer side (right). */
export function Bubble({ m, mine, who }: { m: Message; mine: boolean; who?: string }) {
  const { lang } = useI18n();
  if (m.speaker === 'system') {
    return <div className="mx-auto my-1 max-w-[90%] rounded-full bg-surface-3 px-3 py-1 text-center text-[11px] leading-snug text-muted">{translateSystem(lang, m.text)}</div>;
  }
  return (
    <div className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
      {who && <span className={cn('mb-0.5 px-1 text-[10.5px] font-medium', m.speaker === 'admin' ? 'text-sky-600 dark:text-sky-400' : 'text-violet-600 dark:text-violet-400')}>{who}</span>}
      <div
        className={cn(
          'max-w-[84%] rounded-2xl px-3 py-2 text-[13px] leading-snug break-words whitespace-pre-wrap',
          mine ? 'rounded-br-md bg-teal-600 text-white' : m.speaker === 'admin' ? 'rounded-bl-md bg-sky-500/12 text-fg' : 'rounded-bl-md bg-surface-3 text-fg',
        )}
      >
        {m.text}
      </div>
    </div>
  );
}
