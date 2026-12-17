/* Date and time helpers on date-fns and @date-fns/tz. Booking times are business-local "YYYY-MM-DDTHH:MM" strings
 * (no offset). */
import { addDays as dfAddDays, format, intlFormatDistance, parseISO, startOfDay as dfStartOfDay } from 'date-fns';
import { TZDate } from '@date-fns/tz';

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export const pad = (n: number) => String(n).padStart(2, '0');
export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const fmtMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const dateKey = (d: Date) => format(d, 'yyyy-MM-dd');
/** "YYYY-MM-DD..." → local midnight of that day. */
export const parseDate = (s: string) => parseISO(s.slice(0, 10));
export const startOfDay = (d: Date) => dfStartOfDay(d);
/** The start of the day `n` days after the day of `d`. */
export const addDays = (d: Date, n: number) => dfAddDays(dfStartOfDay(d), n);
// The business time zone (agent-config.json clinic.timezone). Booking times are business-local, so "today" and "now"
// must be the wall clock of the business, not of the computer that shows the desk (it can be in another time zone).
let bizTz = '';
export const setBusinessTz = (tz?: string | null) => { bizTz = tz || ''; };
/** A moment (Date or ISO timestamp) as a Date whose local fields (year ... minutes) show the wall clock of the business. */
export function bizDate(t: Date | string | number): Date {
  const n = new Date(t);
  if (!bizTz || isNaN(n.getTime())) return n;
  const z = new TZDate(n, bizTz);
  if (isNaN(z.getTime())) return n;   // unknown time zone name: the computer clock
  return new Date(z.getFullYear(), z.getMonth(), z.getDate(), z.getHours(), z.getMinutes(), z.getSeconds());
}
/** Now on the wall clock of the business. */
export const bizNow = () => bizDate(new Date());
export const nowMin = () => { const n = bizNow(); return n.getHours() * 60 + n.getMinutes(); };
export const localIso = (d: Date, min: number) => `${dateKey(d)}T${fmtMin(min)}`;
export const fmtDuration = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};
export const isToday = (d: Date) => dateKey(d) === dateKey(bizNow());

/* The assistant talks English: scenario texts always use en-CA wording. */
export const speech = {
  date: (d: Date) => d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }),
  weekday: (d: Date) => d.toLocaleDateString('en-CA', { weekday: 'long' }),
  time: (m: number) => {
    let h = Math.floor(m / 60); const mm = m % 60; const ap = h >= 12 ? 'pm' : 'am';
    h = h % 12 || 12; return `${h}${mm ? ':' + pad(mm) : ''} ${ap}`;
  },
};

/* UI formatting in the interface language. */
export type Lang = 'en' | 'ru';
export const localeOf = (lang: Lang) => (lang === 'ru' ? 'ru-RU' : 'en-CA');

export function makeFmt(lang: Lang) {
  const loc = localeOf(lang);
  const time = (m: number) => (lang === 'ru' ? fmtMin(m) : speech.time(m));
  const date = (d: Date) => d.toLocaleDateString(loc, { weekday: 'long', month: 'long', day: 'numeric' });
  const shortDate = (d: Date) => d.toLocaleDateString(loc, { weekday: 'short', month: 'short', day: 'numeric' });
  return {
    time,
    date,
    shortDate,
    weekdayShort: (d: Date) => d.toLocaleDateString(loc, { weekday: 'short' }),
    dayMonth: (d: Date) => d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }),
    /** Business-local "YYYY-MM-DDTHH:MM" → "Monday, December 7, 10 am" */
    dateTime: (s?: string | null) => (s ? `${date(parseDate(s))}, ${time(toMin(s.slice(11, 16)))}` : ''),
    shortDateTime: (s?: string | null) => (s ? `${shortDate(parseDate(s))} · ${time(toMin(s.slice(11, 16)))}` : ''),
    clock: (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : ''),
    clockSec: (d: Date) => d.toLocaleTimeString(loc, { hour12: false }),
    stamp: (iso?: string | null) => (iso ? new Date(iso).toLocaleString(loc, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''),
    relative: (iso?: string | null) => (iso ? intlFormatDistance(new Date(iso), new Date(), { locale: loc, numeric: 'auto' }) : ''),
  };
}
export type Fmt = ReturnType<typeof makeFmt>;
