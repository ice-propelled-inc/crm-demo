// deno-lint-ignore-file no-explicit-any
// Languages of the AI assistant: agent-config.json "languages" (codes). With more than one language the assistant
// replies in the customer's language, the speech recognition detects the language (Deepgram nova-3 "multi") and the
// Vapi voice (version 2) speaks it ("auto"). Without the list the assistant speaks English only.
export const LANGUAGES: Record<string, string> = { en: "English", zh: "Mandarin Chinese", fr: "French", ru: "Russian" };

export function businessLanguages(config: any): string[] {
  const list = Array.isArray(config?.languages) ? config.languages.filter((c: any) => c in LANGUAGES) : [];
  return list.length ? [...new Set<string>(list)] : ["en"];
}

// The speech recognition language: one code, or "multi" (Deepgram detects the language on each phrase).
export const sttLanguage = (langs: string[]) => (langs.length > 1 ? "multi" : langs[0]);

// The Vapi voice language (version 2): "auto" follows the language of each reply.
export const voiceLanguage = (langs: string[]) => (langs.length > 1 ? "auto" : langs[0]);

const names = (langs: string[]) => {
  const n = langs.map((c) => LANGUAGES[c]);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}` : n[0];
};

// The language rule of the prompt (phone and chat).
export function languageRule(langs: string[], channel: "phone" | "chat"): string {
  const who = channel === "phone" ? "caller" : "visitor";
  if (langs.length === 1) {
    return `Languages: speak only ${names(langs)}. If the ${who} uses another language, say politely in ${names(langs)} ` +
      `that you can help only in ${names(langs)}.`;
  }
  return `Languages: you speak ${names(langs)}. Always reply in the language the ${who} uses, and change the language ` +
    `when the ${who} changes it. If the ${who} uses another language, say in English that you can help in ${names(langs)}. ` +
    "The data below is in English: translate it in your replies. Use the ids, dates (YYYY-MM-DD), times (HH:MM) and " +
    "tool arguments exactly as defined.";
}
