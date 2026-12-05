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
  pinRequest: { resolve: (pin: string | null) => void } | null;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  /** Show or hide the phone in the form the current width uses. */
  setPhoneOpen: (v: boolean) => void;
  setPhoneTab: (t: PhoneTab) => void;
  setQrOpen: (v: boolean) => void;
}

export const useUi = create<UiState>()(set => ({
  lang: initialLang(),
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  dockOpen: read('vm.phoneOpen') !== '0',
  sheetOpen: false,
  phoneTab: 'call',
  qrOpen: false,
  pinRequest: null,
  setLang: lang => { write('vm.lang', lang); document.documentElement.lang = lang; set({ lang }); },
  setTheme: theme => {
    write('vm.theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    set({ theme });
  },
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
