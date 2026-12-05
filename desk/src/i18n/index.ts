import { useMemo } from 'react';
import { useUi } from '@/store/ui';
import { makeFmt, type Lang } from '@/lib/time';
import { en, type TKey } from './en';
import { ru } from './ru';
import { dataRu } from './data-ru';

export type { TKey };
export type Vars = Record<string, string | number | null | undefined>;

const dicts: Record<Lang, Record<TKey, string>> = { en, ru };

export function translate(lang: Lang, key: TKey, vars?: Vars) {
  const s = dicts[lang][key] ?? en[key] ?? key;
  if (!vars) return s;
  return s.replace(/\{([\w.]+)\}/g, (all, k) => (k in vars && vars[k] != null ? String(vars[k]) : all));
}

/** Translate a key built at run time (outcome, event, status ids); unknown keys fall back to the raw id. */
export const translateDynamic = (lang: Lang, key: string, fallback: string, vars?: Vars) =>
  (key in en ? translate(lang, key as TKey, vars) : fallback);

/** Business data labels (statuses, intake fields, stages) in the interface language. */
export const translateData = (lang: Lang, s?: string | null) => (s == null ? '' : lang === 'ru' ? dataRu[s] ?? s : s);

/** Outside React (engines, toasts). */
export const t = (key: TKey, vars?: Vars) => translate(useUi.getState().lang, key, vars);
export const td = (s?: string | null) => translateData(useUi.getState().lang, s);
export const fmtNow = () => makeFmt(useUi.getState().lang);

export function useI18n() {
  const lang = useUi(s => s.lang);
  return useMemo(() => ({
    lang,
    t: (key: TKey, vars?: Vars) => translate(lang, key, vars),
    tk: (key: string, fallback: string, vars?: Vars) => translateDynamic(lang, key, fallback, vars),
    td: (s?: string | null) => translateData(lang, s),
    fmt: makeFmt(lang),
  }), [lang]);
}
