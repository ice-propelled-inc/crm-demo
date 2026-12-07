import { useEffect, useState } from 'react';
import { useApp, schedCtx } from '@/store/app';
import { useUi, WIDE_QUERY } from '@/store/ui';
import { useI18n } from '@/i18n';
import { label } from '@/lib/labels';
import { roleIn, useAuth, type Role } from '@/live/auth';

/** Re-render every `ms` (timers, countdowns). */
export function useNow(ms = 1000, enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
  return now;
}

/** Business wording in the interface language: L('booking'), L('resources')... */
export function useLabels() {
  const config = useApp(s => s.config);
  const { lang } = useI18n();
  return (k: string) => label(config, k, lang);
}

export function useSchedCtx() {
  const config = useApp(s => s.config);
  const schedule = useApp(s => s.schedule);
  const appointments = useApp(s => s.appointments);
  return config && schedule ? { config, schedule, appointments } : null;
}

export { schedCtx };

/** Media query hook (layout breakpoints). */
export function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setMatch(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return match;
}

/** Whether the phone is shown: the column on wide screens, the sheet on narrow ones. */
export function usePhoneOpen() {
  const wide = useMedia(WIDE_QUERY);
  return useUi(s => (wide ? s.dockOpen : s.sheetOpen));
}

/** The role of the user in the open business. Demo: owner (everything stays in the browser). */
export function useRole(): Role | null {
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business?.id);
  const me = useAuth(s => s.me);
  return mode === 'demo' ? 'owner' : roleIn(me, business);
}

export const usePlatformAdmin = () => {
  const mode = useApp(s => s.mode);
  const me = useAuth(s => s.me);
  return mode === 'live' && Boolean(me?.platform_admin || me?.pin_mode);
};
