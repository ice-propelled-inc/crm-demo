/* Pieces shared by the list views: search box, filter row, list rows. */
import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/cn';

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <label className={cn('relative block w-full max-w-xs', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-fg shadow-card outline-none transition placeholder:text-muted/80 focus:border-teal-500/60 focus:ring-3 focus:ring-teal-500/15"
      />
    </label>
  );
}

/** One row of filters above the list they scope. */
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2.5">{children}</div>;
}

export function FilterLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </span>
  );
}

/*
 * Table-like lists. On wide containers the header and every row share the columns of one grid (CSS subgrid), so
 * content-sized (`auto`) columns line up from the header down. On narrow ones a row stacks: the main cell and the
 * action share the first line, the other cells (in a `rowMeta` wrapper, which dissolves into the row when wide)
 * wrap below.
 *
 *   <ListGrid cols={COLS}>                 COLS = '@3xl:grid-cols-[…]'
 *     <ListHead>…</ListHead>
 *     <ul className={listBody}>
 *       <li className={listRow}>main · <div className={rowMeta}>…</div> · <div className={rowAction}>…</div></li>
 */
export function ListGrid({ cols, children }: { cols: string; children: ReactNode }) {
  return <div className={cn('@3xl:grid @3xl:gap-x-4', cols)}>{children}</div>;
}

/** Column header row (wide containers only). */
export function ListHead({ children }: { children: ReactNode }) {
  return (
    <div className="hidden border-b border-line px-4 py-2 text-[11px] font-semibold tracking-wide text-muted uppercase @3xl:col-span-full @3xl:grid @3xl:grid-cols-subgrid">
      {children}
    </div>
  );
}

export const listBody = 'divide-y divide-line @3xl:col-span-full @3xl:grid @3xl:grid-cols-subgrid';
export const listRow = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 @3xl:col-span-full @3xl:grid-cols-subgrid';
export const rowMeta = 'col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 @3xl:contents';
export const rowAction = 'col-start-2 row-start-1 @3xl:col-start-auto @3xl:row-start-auto';
/** Spans the whole row on wide containers: an expanded detail row, the empty state. */
export const rowFull = '@3xl:col-span-full';
