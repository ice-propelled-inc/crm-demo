/* Languages of the AI assistant: agent-config.json "languages". The backend uses the same rules
   (supabase/functions/_shared/languages.ts): without the list the assistant speaks English only. */
import type { AgentConfig } from '@/types';

export const LANGUAGES = ['en', 'zh', 'fr', 'ru'] as const;
export type Language = typeof LANGUAGES[number];

export function businessLanguages(c: AgentConfig | null | undefined): Language[] {
  const list = (c?.languages || []).filter((x): x is Language => (LANGUAGES as readonly string[]).includes(x));
  return list.length ? [...new Set(list)] : ['en'];
}

/** The Deepgram language: one code, or "multi" (the language is detected on each phrase). */
export const sttLanguage = (langs: Language[]) => (langs.length > 1 ? 'multi' : langs[0]);
