import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRightLeft, Info, Phone, PhoneIncoming, PhoneOff, Sparkles } from 'lucide-react';
import { useApp } from '@/store/app';
import { useI18n } from '@/i18n';
import { useLabels, useNow } from '@/hooks';
import { Button } from '@/components/ui';

/** Floating card while a call rings the desk (softphone, built-in caller, demo scenario). */
export function IncomingCall() {
  const { t } = useI18n();
  const L = useLabels();
  const inc = useApp(s => s.incoming);
  const mode = useApp(s => s.mode);
  const now = useNow(250, Boolean(inc?.ringUntil));
  // Full ring time of this ring (Demo plays faster), for the progress bar.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const total = useMemo(() => (inc?.ringUntil ? Math.max(1000, inc.ringUntil - Date.now()) : 1), [inc]);
  const left = inc?.ringUntil ? Math.max(0, inc.ringUntil - now) : null;

  return (
    <AnimatePresence>
      {inc && (
        <motion.div
          key="incoming"
          role="alertdialog"
          aria-live="assertive"
          aria-label={inc.label}
          initial={{ opacity: 0, y: -24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.97 }}
          transition={{ type: 'spring', bounce: 0.25, duration: 0.45 }}
          className="fixed top-[calc(env(safe-area-inset-top,0px)+4.25rem)] left-1/2 z-45 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2"
        >
          <div className="overflow-hidden vm-glass rounded-2xl border border-line shadow-pop">
            <div className="flex items-center gap-3.5 p-4">
              <span className="relative grid grid-cols-1 size-12 shrink-0 place-items-center">
                <span className="vm-halo absolute inset-0 rounded-full bg-emerald-500/35" />
                <span className="vm-halo absolute inset-0 rounded-full bg-emerald-500/25 [animation-delay:.9s]" />
                <span className="relative grid grid-cols-1 size-12 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-lg">
                  {inc.transfer ? <ArrowRightLeft className="size-5" /> : <PhoneIncoming className="vm-ring size-5" />}
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">{inc.label}</div>
                <div className="truncate font-mono text-lg leading-tight tracking-tight text-fg">{inc.phone || L('customer')}</div>
                {left !== null && (
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                    <Sparkles className="size-3.5 text-violet-500" />
                    {t('inc.in', { what: inc.timeoutText || t('inc.aiAnswers'), s: Math.ceil(left / 1000) })}
                  </div>
                )}
              </div>
              {inc.canAnswer && (
                <div className="flex shrink-0 gap-2">
                  <Button variant="danger" size="icon" className="rounded-full" onClick={inc.onDecline} aria-label={t('inc.decline')} title={t('inc.decline')}>
                    <PhoneOff />
                  </Button>
                  <Button variant="success" className="h-9 rounded-full px-4" onClick={inc.onAnswer}>
                    <Phone />{t('inc.answer')}
                  </Button>
                </div>
              )}
            </div>
            {(inc.sameDevice || (!inc.canAnswer && mode === 'demo')) && (
              <div className="flex gap-2 border-t border-line bg-surface-2 px-4 py-2.5 text-xs leading-relaxed text-muted">
                <Info className="mt-px size-3.5 shrink-0" />
                <span>{inc.sameDevice ? t('inc.sameDevice', { admin: L('admin').toLowerCase() }) : t('inc.demo')}</span>
              </div>
            )}
            {left !== null && (
              <div className="h-1 bg-surface-3">
                <div className="h-full bg-gradient-to-r from-emerald-500 to-violet-500 transition-[width] duration-300 ease-linear" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
