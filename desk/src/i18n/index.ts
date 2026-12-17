/* Interface language on i18next (react-i18next for components). Namespaces: "ui" — interface strings (en.ts, ru.ts),
 * "data" — Russian names of business seed labels (data-ru.ts). Placeholders are {name}; a placeholder without a value
 * stays as written. The language follows useUi.lang (saved in this browser). */
import { useMemo } from 'react';
import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { useUi } from '@/store/ui';
import { makeFmt, type Lang } from '@/lib/time';
import { en, type TKey } from './en';
import { ru } from './ru';
import { dataRu } from './data-ru';

export type { TKey };
export type Vars = Record<string, string | number | null | undefined>;

export const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
  resources: { en: { ui: en }, ru: { ui: ru, data: dataRu } },
  lng: useUi.getState().lang,
  fallbackLng: 'en',
  ns: ['ui', 'data'],
  defaultNS: 'ui',
  keySeparator: false,   // keys are flat: 'nav.overview'
  nsSeparator: false,    // labels can contain ':'
  initAsync: false,
  interpolation: { prefix: '{', suffix: '}', escapeValue: false },
  missingInterpolationHandler: (_text: string, m: RegExpExecArray) => m[0],
  react: { useSuspense: false },
});
useUi.subscribe(s => { if (s.lang !== i18n.language) void i18n.changeLanguage(s.lang); });

// Values that are null or undefined are left out: their placeholders stay as written.
const clean = (vars?: Vars) => Object.fromEntries(Object.entries(vars || {}).filter(([, v]) => v != null));

export const translate = (lang: Lang, key: TKey, vars?: Vars) => i18n.t(key, { ...clean(vars), lng: lang });

/** Translate a key built at run time (outcome, event, status ids); unknown keys fall back to the raw id. */
export const translateDynamic = (lang: Lang, key: string, fallback: string, vars?: Vars) =>
  (key in en ? translate(lang, key as TKey, vars) : fallback);

/** Business data labels (statuses, intake fields, stages) in the interface language. */
export const translateData = (lang: Lang, s?: string | null) =>
  (!s ? s ?? '' : lang === 'ru' ? i18n.t(s, { ns: 'data', lng: 'ru', defaultValue: s }) : s);

/** Outside React (engines, toasts). */
export const t = (key: TKey, vars?: Vars) => translate(useUi.getState().lang, key, vars);
export const td = (s?: string | null) => translateData(useUi.getState().lang, s);
export const fmtNow = () => makeFmt(useUi.getState().lang);

export function useI18n() {
  const lang = useUi(s => s.lang);
  useTranslation('ui', { i18n });   // re-render when i18next changes the language
  return useMemo(() => ({
    lang,
    t: (key: TKey, vars?: Vars) => translate(lang, key, vars),
    tk: (key: string, fallback: string, vars?: Vars) => translateDynamic(lang, key, fallback, vars),
    td: (s?: string | null) => translateData(lang, s),
    fmt: makeFmt(lang),
  }), [lang]);
}
