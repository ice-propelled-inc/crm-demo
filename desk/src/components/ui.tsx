/* Small design-system components (buttons, badges, cards, inputs, dialogs, tooltips). */
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Dialog as DialogPrimitive, Switch as SwitchPrimitive, ToggleGroup as ToggleGroupPrimitive, Tooltip as TooltipPrimitive } from 'radix-ui';
import { X } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/cn';

export type Tone = 'gray' | 'green' | 'amber' | 'red' | 'violet' | 'sky' | 'teal';

/* ---------- Button ---------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'outline' | 'soft';
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-peach text-brand-fg font-semibold hover:brightness-105 shadow-[var(--glow-peach)]',
  secondary: 'bg-surface text-fg border border-line hover:bg-surface-2 shadow-card',
  outline: 'border border-line-strong text-fg hover:bg-surface-2',
  ghost: 'text-fg-2 hover:bg-surface-3 hover:text-fg',
  soft: 'bg-surface-3 text-fg hover:bg-line',
  danger: 'bg-rose-600 text-white hover:bg-rose-500 shadow-sm',
  success: 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm',
};
const SIZES: Record<Size, string> = {
  xs: 'h-7 px-2 text-xs gap-1 rounded-md',
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-xl',
  icon: 'h-9 w-9 rounded-lg',
  'icon-sm': 'h-8 w-8 rounded-lg',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }>(
  function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...props }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        data-ripple=""
        className={cn(
          'relative overflow-hidden inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background,opacity,color,box-shadow] duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60 focus-visible:ring-offset-1 focus-visible:ring-offset-bg',
          'disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
          VARIANTS[variant], SIZES[size], className,
        )}
        {...props}
      />
    );
  },
);

/* ---------- Badge ---------- */

const TONES: Record<Tone, string> = {
  gray: 'bg-surface-3 text-fg-2',
  green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  red: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  violet: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  sky: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  teal: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
};
const DOTS: Record<Tone, string> = {
  gray: 'bg-zinc-400', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500', violet: 'bg-violet-500', sky: 'bg-sky-500', teal: 'bg-teal-500',
};
export const toneText: Record<Tone, string> = {
  gray: 'text-muted', green: 'text-emerald-600 dark:text-emerald-400', amber: 'text-amber-600 dark:text-amber-400',
  red: 'text-rose-600 dark:text-rose-400', violet: 'text-violet-600 dark:text-violet-400', sky: 'text-sky-600 dark:text-sky-400',
  teal: 'text-teal-600 dark:text-teal-400',
};
export const toneBg = TONES;

export function Badge({ tone = 'gray', dot, pulse, className, children, title }: {
  tone?: Tone; dot?: boolean; pulse?: boolean; className?: string; children: ReactNode; title?: string;
}) {
  return (
    <span title={title} className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5', TONES[tone], className)}>
      {dot && <LiveDot tone={tone} pulse={pulse} />}
      {children}
    </span>
  );
}

export function LiveDot({ tone = 'green', pulse = true, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn('relative inline-flex size-2 shrink-0', className)}>
      {pulse && <span className={cn('vm-ping absolute inline-flex h-full w-full rounded-full opacity-60', DOTS[tone])} />}
      <span className={cn('relative inline-flex size-2 rounded-full', DOTS[tone])} />
    </span>
  );
}

/* ---------- Card ---------- */

export function Card({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' }) {
  return <As className={cn('vm-spot rounded-2xl border border-line bg-surface/85 shadow-card backdrop-blur-sm', className)}>{children}</As>;
}

export function CardHeader({ title, icon, right, sub, className }: { title: ReactNode; icon?: ReactNode; right?: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5 px-4 pt-3.5 pb-2.5', className)}>
      {icon && <span className="grid grid-cols-1 size-7 place-items-center rounded-lg bg-surface-3 text-fg-2 [&_svg]:size-4">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[13.5px] font-semibold tracking-tight text-fg">{title}</h2>
        {sub && <div className="truncate text-xs text-muted">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

/* ---------- Page head ---------- */

export function PageHead({ title, sub, actions, icon }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon && <span className="grid grid-cols-1 size-10 place-items-center rounded-xl border border-line bg-surface text-fg-2 shadow-card [&_svg]:size-5">{icon}</span>}
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-bold tracking-[-0.5px] text-fg">{title}</h1>
          {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------- Segmented control ---------- */

/** One choice of a few (Radix ToggleGroup, single). A click on the selected item changes nothing. */
export function Segmented<T extends string>({ value, options, onChange, size = 'md', className }: {
  value: T; options: { value: T; label: ReactNode; icon?: ReactNode; title?: string; disabled?: boolean }[];
  onChange: (v: T) => void; size?: 'sm' | 'md'; className?: string;
}) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={v => { if (v && v !== value) onChange(v as T); }}
      className={cn('relative inline-flex rounded-lg border border-line bg-surface-2 p-0.5', className)}
    >
      {options.map(o => (
        <ToggleGroupPrimitive.Item
          key={o.value}
          value={o.value}
          title={o.title}
          disabled={o.disabled}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-md font-medium whitespace-nowrap text-muted transition-[color,background-color,box-shadow] hover:text-fg disabled:opacity-40 [&_svg]:size-3.5',
            'data-[state=on]:bg-surface data-[state=on]:text-fg data-[state=on]:shadow-sm data-[state=on]:ring-1 data-[state=on]:ring-line',
            size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-[13px]',
          )}
        >
          {o.icon}{o.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}

/* ---------- Form controls ---------- */

const control = 'w-full rounded-lg border border-line bg-surface px-3 text-[13.5px] text-fg shadow-card outline-none transition placeholder:text-muted/70 focus:border-teal-500/60 focus:ring-3 focus:ring-teal-500/15 disabled:opacity-50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(control, 'h-9', className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(control, 'min-h-[72px] py-2 leading-relaxed', className)} {...p} />;
});

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(control, 'h-9 cursor-pointer appearance-none bg-[length:16px] bg-[right_8px_center] bg-no-repeat pr-8', className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23879' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
      {...p}
    >
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('grid grid-cols-1 gap-1.5', className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Switch({ checked, onCheckedChange, disabled, label }: { checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-line-strong transition-colors data-[state=checked]:bg-teal-600 disabled:opacity-50"
    >
      <SwitchPrimitive.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

/* ---------- Tooltip ---------- */

export function Tip({ content, children, side = 'top' }: { content?: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>;
  return (
    <TooltipPrimitive.Root delayDuration={250}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} className="z-50 max-w-xs rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs leading-snug text-white shadow-pop dark:bg-zinc-100 dark:text-zinc-900">
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
export const TipProvider = TooltipPrimitive.Provider;

/* ---------- Dialog ---------- */

export function Modal({ open, onOpenChange, title, description, children, className }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-zinc-950/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className={cn('fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-pop outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95', className)}>
          <div className="mb-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-base font-semibold tracking-tight text-fg">{title}</DialogPrimitive.Title>
              {description
                ? <DialogPrimitive.Description className="mt-1 text-[13px] leading-relaxed text-muted">{description}</DialogPrimitive.Description>
                : <DialogPrimitive.Description className="sr-only">{typeof title === 'string' ? title : ''}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Close"><X /></Button>
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ---------- Misc ---------- */

export function Empty({ icon, title, children, action, className }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      {icon && <div className="mb-4 grid grid-cols-1 size-12 place-items-center rounded-2xl border border-line bg-surface-2 text-muted [&_svg]:size-6">{icon}</div>}
      <div className="text-[15px] font-semibold text-fg">{title}</div>
      {children && <div className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

const AVATAR_TONES = [
  'from-teal-400 to-emerald-500', 'from-sky-400 to-indigo-500', 'from-violet-400 to-fuchsia-500',
  'from-amber-400 to-orange-500', 'from-rose-400 to-pink-500', 'from-cyan-400 to-sky-500',
];
export function Avatar({ text, seed, size = 32, className, icon }: { text: string; seed?: string; size?: number; className?: string; icon?: ReactNode }) {
  const s = seed || text;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (
    <span
      className={cn('inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white [&_svg]:size-[45%]', AVATAR_TONES[h % AVATAR_TONES.length], className)}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}
    >
      {icon || text}
    </span>
  );
}

export function ProgressRing({ value, size = 40, stroke = 4, tone = 'teal', children }: { value: number; size?: number; stroke?: number; tone?: Tone; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const color: Record<Tone, string> = { gray: '#a1a1aa', green: '#10b981', amber: '#f59e0b', red: '#f43f5e', violet: '#8b5cf6', sky: '#0ea5e9', teal: '#14b8a6' };
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color[tone]} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - v) }} transition={{ type: 'spring', bounce: 0, duration: 0.8 }}
        />
      </svg>
      <span className="absolute inset-0 grid grid-cols-1 place-items-center text-[11px] font-semibold text-fg tnum">{children}</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('vm-skeleton rounded-lg', className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-sans text-[11px] text-muted">{children}</kbd>;
}
