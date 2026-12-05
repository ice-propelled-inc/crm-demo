import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/cn';

/** Side panel over the page (navigation on phones, the client simulator on narrow screens). Esc or a click outside closes it. */
export function Drawer({ open, onClose, side, label, children, className }: {
  open: boolean; onClose: () => void; side: 'left' | 'right'; label: string; children: ReactNode; className?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const off = side === 'left' ? '-100%' : '100%';
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="overlay"
            className="fixed inset-0 z-[60] bg-zinc-950/40 backdrop-blur-[1px]"
            onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          />
          <motion.div
            key="panel"
            role="dialog"
            aria-label={label}
            className={cn('fixed top-0 bottom-0 z-[61] flex flex-col border-line bg-bg shadow-pop', side === 'left' ? 'left-0 border-r' : 'right-0 border-l', className)}
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            initial={{ x: off }} animate={{ x: 0 }} exit={{ x: off }}
            transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
          >
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
