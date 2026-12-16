/* Date and time helpers. Booking times are business-local "YYYY-MM-DDTHH:MM" strings (no offset). */

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export const pad = (n: number) => String(n).padStart(2, '0');
export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const fmtMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d: Date, n: number) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
// The business time zone (agent-config.json clinic.timezone). Booking times are business-local, so "today" and "now"
// must be the wall clock of the business, not of the computer that shows the desk (it can be in another time zone).
let bizTz = '';
export const setBusinessTz = (tz?: string | null) => { bizTz = tz || ''; };
/** A moment (Date or ISO timestamp) as a Date whose local fields (year ... minutes) show the wall clock of the business. */
export function bizDate(t: Date | string | number): Date {
  const n = new Date(t);
  if (!bizTz || isNaN(n.getTime())) return n;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: bizTz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(n).map(x => [x.type, x.value]));
    return new Date(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  } catch {
    return n;   // unknown time zone name: the computer clock
  }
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
    relative: (iso?: string | null) => {
      if (!iso) return '';
      const diff = (new Date(iso).getTime() - Date.now()) / 1000;
      const rtf = new Intl.RelativeTimeFormat(loc, { numeric: 'auto' });
      const abs = Math.abs(diff);
      if (abs < 60) return rtf.format(Math.round(diff), 'second');
      if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
      return rtf.format(Math.round(diff / 86400), 'day');
    },
  };
}
export type Fmt = ReturnType<typeof makeFmt>;
