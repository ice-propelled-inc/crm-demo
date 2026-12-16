/* Reaction of the desk to a new booking (Live and Demo): a message, the new card pops in with a mint ring, and
   (user setting "Open the schedule at a new booking", on by default) after ~1.4 s the desk opens the Schedule at
   that day, scrolls to the card and fires confetti from it. */
import { useEffect } from 'react';
import { toast } from 'sonner';
import { create } from 'zustand';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { t } from '@/i18n';
import { navigate } from '@/lib/router';
import type { Appointment } from '@/types';

interface Fresh {
  /** Booking ids that are new in this session (cards show the pop-in for a few seconds). */
  fresh: Record<string, number>;
  /** The booking the Schedule must show and celebrate. */
  focus: Appointment | null;
}
export const useFresh = create<Fresh>()(() => ({ fresh: {}, focus: null }));

export const isFresh = (id: string) => {
  const at = useFresh.getState().fresh[id];
  return at !== undefined;
};

const ARM_MS = 2500;      // changes in the first seconds after a business opens are the initial load
const RECENT_MS = 5 * 60_000;

export function useBookingReactions() {
  useEffect(() => {
    let biz: string | null = null;
    let armedAt = Infinity;
    let seen: Record<string, string> = {};
    const unsub = useApp.subscribe(s => {
      const id = s.business?.id ?? null;
      if (id !== biz) { biz = id; seen = {}; armedAt = Date.now() + ARM_MS; }
      const armed = Date.now() >= armedAt;
      for (const a of Object.values(s.appointments)) {
        const before = seen[a.id];
        seen[a.id] = a.status;
        if (!armed || a.status !== 'filled' || before === 'filled') continue;
        if (before === undefined && a.created_at && Date.now() - Date.parse(a.created_at) > RECENT_MS) continue;
        react(a);
      }
    });
    return unsub;
  }, []);
}

function react(a: Appointment) {
  useFresh.setState(s => ({ fresh: { ...s.fresh, [a.id]: Date.now() } }));
  setTimeout(() => useFresh.setState(s => { const fresh = { ...s.fresh }; delete fresh[a.id]; return { fresh }; }), 6000);
  toast.success(t('booking.toast'), { description: [a.name, a.start ? a.start.slice(0, 16).replace('T', ' ') : ''].filter(Boolean).join(' · ') });
  if (!useUi.getState().autoOpenBooking || !a.start) return;
  setTimeout(() => {
    useFresh.setState({ focus: a });
    navigate('schedule');
  }, 1400);
}
