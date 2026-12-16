/* Interface preferences (language, theme, phone panel) and the admin PIN request. Saved in this browser. */
import { create } from 'zustand';
import { CFG } from '@/config';
import type { Lang } from '@/lib/time';

export type Theme = 'light' | 'dark';
export type PhoneTab = 'call' | 'chat' | 'demo';

/** From this width the phone is a column beside the desk; below it, a sheet over the desk. */
export const WIDE_QUERY = '(min-width: 1280px)';
const isWide = () => window.matchMedia(WIDE_QUERY).matches;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

function initialLang(): Lang {
  const saved = read('vm.lang');
  if (saved === 'en' || saved === 'ru') return saved;
  if (CFG.defaultLanguage === 'en' || CFG.defaultLanguage === 'ru') return CFG.defaultLanguage;
  return (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

interface UiState {
  lang: Lang;
  theme: Theme;
  /** The phone column on wide screens (remembered) and the phone sheet on narrow ones (opened on demand). */
  dockOpen: boolean;
  sheetOpen: boolean;
  phoneTab: PhoneTab;
  qrOpen: boolean;
  /** Command palette (Ctrl+K). */
  cmdkOpen: boolean;
  /** Open the schedule at a new booking (user setting, on by default). */
  autoOpenBooking: boolean;
  /** Visual effects (user settings, on by default): glow under the cursor, 3D tilt, ripple on a button click. */
  fx: Record<Fx, boolean>;
  pinRequest: { resolve: (pin: string | null) => void } | null;
  setLang: (l: Lang) => void;
  /** Change the theme; with a point, the new theme grows as a circle from it. */
  setTheme: (t: Theme, from?: { x: number; y: number }) => void;
  setAutoOpenBooking: (v: boolean) => void;
  setFx: (k: Fx, v: boolean) => void;
  /** Show or hide the phone in the form the current width uses. */
  setPhoneOpen: (v: boolean) => void;
  setPhoneTab: (t: PhoneTab) => void;
  setQrOpen: (v: boolean) => void;
}

export type Fx = 'spot' | 'tilt' | 'ripple';
export const FX: Fx[] = ['spot', 'tilt', 'ripple'];
// An effect that is off puts the class vm-fx-no-<name> on <html>: the CSS and the pointer handler skip it.
const applyFx = (fx: Record<Fx, boolean>) => { for (const k of FX) document.documentElement.classList.toggle(`vm-fx-no-${k}`, !fx[k]); };
const initialFx = Object.fromEntries(FX.map(k => [k, read(`vm.fx.${k}`) !== '0'])) as Record<Fx, boolean>;
applyFx(initialFx);

export const useUi = create<UiState>()((set, get) => ({
  lang: initialLang(),
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  dockOpen: read('vm.phoneOpen') !== '0',
  sheetOpen: false,
  phoneTab: 'call',
  qrOpen: false,
  cmdkOpen: false,
  autoOpenBooking: read('vm.autoOpenBooking') !== '0',
  fx: initialFx,
  pinRequest: null,
  setLang: lang => { write('vm.lang', lang); document.documentElement.lang = lang; set({ lang }); },
  setTheme: (theme, from) => {
    write('vm.theme', theme);
    const apply = () => { document.documentElement.classList.toggle('dark', theme === 'dark'); set({ theme }); };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (!from || !doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(); return; }
    const r = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y));
    doc.startViewTransition(apply).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${from.x}px ${from.y}px)`, `circle(${r}px at ${from.x}px ${from.y}px)`] },
        { duration: 550, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => { /* transition skipped */ });
  },
  setAutoOpenBooking: v => { write('vm.autoOpenBooking', v ? '1' : '0'); set({ autoOpenBooking: v }); },
  setFx: (k, v) => { write(`vm.fx.${k}`, v ? '1' : '0'); const fx = { ...get().fx, [k]: v }; applyFx(fx); set({ fx }); },
  setPhoneOpen: open => {
    if (!isWide()) { set({ sheetOpen: open }); return; }
    write('vm.phoneOpen', open ? '1' : '0');
    set({ dockOpen: open });
  },
  setPhoneTab: phoneTab => set({ phoneTab }),
  setQrOpen: qrOpen => set({ qrOpen }),
}));

document.documentElement.lang = useUi.getState().lang;

/** Ask the presenter for the admin PIN (the backend answered 401). Resolves null when cancelled. */
export function askPin(): Promise<string | null> {
  return new Promise(resolve => {
    const prev = useUi.getState().pinRequest;
    if (prev) prev.resolve(null);
    useUi.setState({ pinRequest: { resolve: pin => { useUi.setState({ pinRequest: null }); resolve(pin); } } });
  });
}

export const storage = { read, write };
