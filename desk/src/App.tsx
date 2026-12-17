import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Toaster } from 'sonner';
import { AudioLines, RotateCcw, Smartphone, TriangleAlert } from 'lucide-react';
import { useApp } from '@/store/app';
import { useUi, WIDE_QUERY } from '@/store/ui';
import { initApp } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useMedia, usePhoneOpen, useRole } from '@/hooks';
import { currentView, useRoute, type View } from '@/lib/router';
import { Button, TipProvider } from '@/components/ui';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { IncomingCall } from '@/components/layout/IncomingCall';
import { PinDialog, QrDialog } from '@/components/layout/Dialogs';
import { Sheet } from '@/components/layout/Sheet';
import { PhoneDock } from '@/components/phone/PhoneDock';
import { Overview } from '@/views/Overview';
import { LiveView } from '@/views/Live';
import { Conversations } from '@/views/Conversations';
import { Tasks } from '@/views/Tasks';
import { Appointments } from '@/views/Appointments';
import { ScheduleView } from '@/views/Schedule';
import { Assistant } from '@/views/Assistant';
import { BusinessData } from '@/views/BusinessData';
import { PhonePage } from '@/views/PhonePage';
import { Users } from '@/views/Users';
import { LoginDialog, LoginGate, MfaDialog } from '@/components/layout/Login';
import { Ambient, usePointerEffects } from '@/components/effects';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { useBookingReactions } from '@/lib/bookingReactions';
import { useAuth } from '@/live/auth';

// The customer phone page (#/phone, caller.html, chat.html) runs without the desk engines.
const STANDALONE = currentView() === 'phone';
let started = false;

function ViewSwitch({ view }: { view: View }) {
  switch (view) {
    case 'live': return <LiveView />;
    case 'conversations': return <Conversations />;
    case 'tasks': return <Tasks />;
    case 'appointments': return <Appointments />;
    case 'schedule': return <ScheduleView />;
    case 'assistant': return <Assistant />;
    case 'data': return <BusinessData />;
    case 'users': return <Users />;
    default: return <Overview />;
  }
}

function Splash({ error }: { error?: string | null }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 h-dvh place-items-center bg-bg px-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="grid grid-cols-1 size-14 place-items-center rounded-2xl vm-gradient text-white shadow-lg">
          <AudioLines className={error ? 'size-7' : 'size-7 animate-pulse'} />
        </span>
        <div>
          <div className="text-lg font-semibold tracking-tight text-fg">{t('app.name')}</div>
          <div className="text-[13px] text-muted">{error ? '' : t('common.loading')}</div>
        </div>
        {error && (
          <div className="flex max-w-sm flex-col items-center gap-3">
            <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 px-3.5 py-2.5 text-left text-[13px] text-rose-700 dark:text-rose-300">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />{t('toast.loadFailed', { e: error })}
            </div>
            <Button onClick={() => location.reload()}><RotateCcw />{t('common.retry')}</Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Desk() {
  const { t } = useI18n();
  const { view } = useRoute();
  const [menu, setMenu] = useState(false);
  const wide = useMedia(WIDE_QUERY);
  const phoneOpen = usePhoneOpen();
  const setPhoneOpen = useUi(s => s.setPhoneOpen);
  const closePhone = useCallback(() => setPhoneOpen(false), [setPhoneOpen]);
  const closeMenu = useCallback(() => setMenu(false), []);
  // Live with the data closed to outsiders: only the users of the business see it.
  const mode = useApp(s => s.mode);
  const me = useAuth(s => s.me);
  const role = useRole();
  const blocked = mode === 'live' && !role && me !== null && !me.public_read;
  // Leaving the narrow layout closes its sheet, so it does not come back open on the next narrow width.
  useEffect(() => { if (wide) useUi.setState({ sheetOpen: false }); }, [wide]);

  return (
    <div className="relative flex h-dvh overflow-hidden bg-bg">
      <Ambient />
      <aside className="vm-glass relative z-[1] hidden w-[252px] shrink-0 border-r border-line lg:block">
        <Sidebar />
      </aside>
      <Sheet open={menu} onClose={closeMenu} side="left" label={t('nav.menu')} className="w-[min(288px,86vw)]">
        <Sidebar onNavigate={closeMenu} />
      </Sheet>

      <div className="relative z-[1] flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMenu(true)} />
        <main className="@container min-h-0 flex-1 overflow-y-auto" id="main">
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="vm-stagger mx-auto w-full max-w-[1480px] px-4 pt-5 pb-24 sm:px-6 lg:pt-6"
          >
            {blocked ? <LoginGate /> : <ViewSwitch view={view} />}
          </motion.div>
        </main>
      </div>

      {wide ? (
        <AnimatePresence initial={false}>
          {phoneOpen && (
            <motion.aside
              key="dock"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 400, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
              className="relative z-[1] shrink-0 overflow-hidden border-l border-line bg-cream dark:bg-surface-2/80"
            >
              <div className="h-full w-[400px]"><PhoneDock onClose={closePhone} /></div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Sheet open={phoneOpen} onClose={closePhone} side="right" label={t('phone.title')} className="w-[min(420px,100vw)]">
          <PhoneDock onClose={closePhone} />
        </Sheet>
      )}

      <AnimatePresence>
        {!phoneOpen && (
          <motion.button
            key="fab"
            type="button"
            onClick={() => setPhoneOpen(true)}
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 8 }}
            className="fixed right-5 bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] z-40 flex h-12 items-center gap-2 rounded-full bg-fg pr-5 pl-4 text-[13.5px] font-semibold text-bg shadow-pop transition hover:opacity-90 dark:bg-white dark:text-zinc-900"
          >
            <Smartphone className="size-[18px]" />{t('phone.title')}
          </motion.button>
        )}
      </AnimatePresence>

      <IncomingCall />
      <CommandPalette />
    </div>
  );
}

export function App() {
  const ready = useApp(s => s.ready);
  const loadError = useApp(s => s.loadError);
  const theme = useUi(s => s.theme);
  const { view } = useRoute();
  usePointerEffects();
  useBookingReactions();

  useEffect(() => {
    if (started) return;
    started = true;
    initApp({ standalone: STANDALONE });
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <TipProvider delayDuration={250}>
      {!ready ? <Splash error={loadError} /> : STANDALONE || view === 'phone' ? <PhonePage /> : <Desk />}
      <PinDialog />
      <LoginDialog />
      <MfaDialog />
      <QrDialog />
      <Toaster theme={theme} position="bottom-center" closeButton toastOptions={{ className: 'font-sans vm-toast' }} />
    </TipProvider>
    </MotionConfig>
  );
}
