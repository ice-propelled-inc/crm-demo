// deno-lint-ignore-file no-explicit-any
// Agent harness: the parts of the prompt and of the phone assistant that are not business data. The general rules are
// the same for all businesses. The speech style, conversation pace, model and voice are default values: a business can
// set its own. Edited on the desk: the agent_harness row "default" over the defaults below, then
// business_data.config.harness of one business over that (without the general rules).
import { db } from "./common.ts";

export type Harness = {
  rules: string[];                      // every channel
  phone_rules: string[];                // phone only
  style: { phone: string; chat: string };
  phone: {
    model_provider: string; model: string; temperature: number;
    voice_provider: string; voice_id: string;
    voice_model: string;                // empty = the provider's default (ElevenLabs: ELEVENLABS_MODEL)
    voice_speed: number;                // speech speed multiplier, 0.25-2 (1 = normal)
    wait_sec: number;                   // the pause before the assistant replies
    interrupt_words: number;            // recognized words the caller says before the assistant stops talking
    end_after_silence_sec: number;      // the call ends after this much silence
    silence: { after_sec: number; max_times: number; prompt: string }[];  // what the assistant says on silence
  };
  chat: { model: string; temperature: number };  // model: empty = the LLM_MODEL secret
  quality: { expected_latency_ms: number };      // quality scoring: the expected AI reply delay on calls
};

// The ElevenLabs model when none is set: it speaks all the languages of the assistants. Vapi's own default is English only.
export const ELEVENLABS_MODEL = "eleven_flash_v2_5";

export const HARNESS_DEFAULTS: Harness = {
  rules: [
    "Use only the knowledge base and the services list below. Never invent prices, names or slots.",
    "Always get slots from get_free_slots and book only slots it returned. Dates are YYYY-MM-DD, times HH:MM, local time.",
    "If a tool returns an error, follow what the error says.",
    "Report every answer as soon as the caller gives it: call update_call_state with that field (field ids below), even when the caller answers out of order. Do not keep a field for book_slot only.",
    "Names: never guess or invent a name. If you did not hear it clearly or it is unusual, ask the caller to spell it letter by letter, then read it back. Store it exactly as spelled.",
    "Corrections: when the caller corrects any detail, even after booking, call update_call_state with the corrected field at once and confirm it; a booked appointment is updated too (for a new time or service use reschedule).",
  ],
  phone_rules: [
    "Unclear speech: if the caller's words make no sense in context (the speech recognition can turn unclear speech into random words), do not guess. Say politely, in the language of the conversation, that you didn't quite catch that and ask the caller to say it again.",
  ],
  style: {
    phone: "Be warm, brief and clear: one question at a time, short sentences, no lists or markdown.",
    chat: "You are writing in a web chat: short messages, one question at a time, no markdown.",
  },
  phone: {
    model_provider: "openai",
    model: "gpt-4o-mini",
    temperature: 0.3,
    voice_provider: "vapi",
    voice_id: "Elliot",
    voice_model: "",
    voice_speed: 1,
    wait_sec: 0.4,  // the default of Vapi
    // Interruptions need a recognized word: echo, noise or unrecognized speech do not cut the assistant off.
    interrupt_words: 1,
    end_after_silence_sec: 180,
    // After 8 s the assistant asks to repeat, unless the caller asked it to wait; then it asks after a minute.
    silence: [
      {
        after_sec: 8,
        max_times: 10,
        prompt: "The caller has said nothing for 8 seconds. Conversation so far: {{transcript}}. If the caller's last words asked you to wait or said they need time (for example wait, hold on, give me a minute, one moment, just a second, let me check, let me find it), reply with an empty response: no words at all, they have up to a minute. Otherwise say politely, in the language of the conversation and in one or two short sentences, that you didn't quite catch that, and ask them to say it again.",
      },
      {
        after_sec: 60,
        max_times: 3,
        prompt: "The caller has said nothing for a minute. Conversation so far: {{transcript}}. In the language of the conversation: if they asked you to wait, ask politely in one short sentence whether they are ready to continue. Otherwise ask politely in one short sentence whether they are still on the line.",
      },
    ],
  },
  chat: { model: "", temperature: 0.3 },
  quality: { expected_latency_ms: 1500 },
};

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

// Objects merge key by key; lists and values replace. null or a missing key keeps the base value.
export function mergeHarness(base: any, over: any): any {
  if (!isObj(over)) return over ?? base;
  const out: Record<string, any> = { ...(isObj(base) ? base : {}) };
  for (const [k, v] of Object.entries(over)) {
    if (v === null || v === undefined) continue;
    out[k] = isObj(v) && isObj(out[k]) ? mergeHarness(out[k], v) : v;
  }
  return out;
}

// Returns an error text or null. Checks the merged harness (defaults + shared + business).
export function checkHarness(h: any): string | null {
  const lines = (v: any) => Array.isArray(v) && v.every((x) => typeof x === "string");
  if (!lines(h.rules) || !lines(h.phone_rules)) return "harness rules must be lists of text";
  if (!h.style?.phone?.trim?.() || !h.style?.chat?.trim?.()) return "harness style needs text for the phone and the chat";
  const p = h.phone || {};
  for (const k of ["model_provider", "model", "voice_provider", "voice_id"]) {
    if (!String(p[k] || "").trim()) return `harness phone.${k} is required`;
  }
  const num = (v: any, lo: number, hi: number) => typeof v === "number" && v >= lo && v <= hi;
  if (!num(p.temperature, 0, 2) || !num(h.chat?.temperature, 0, 2)) return "temperature must be from 0 to 2";
  if (typeof p.voice_model !== "string") return "voice_model must be text";
  if (!num(p.voice_speed, 0.25, 2)) return "voice_speed must be from 0.25 to 2";
  if (p.voice_provider === "11labs" && !num(p.voice_speed, 0.7, 1.2)) return "voice_speed must be from 0.7 to 1.2 for ElevenLabs";
  if (!num(p.wait_sec, 0, 5)) return "wait_sec must be from 0 to 5";
  if (!num(p.interrupt_words, 0, 10)) return "interrupt_words must be from 0 to 10";
  if (!num(p.end_after_silence_sec, 10, 3600)) return "end_after_silence_sec must be from 10 to 3600";
  if (!num(h.quality?.expected_latency_ms, 100, 20000)) return "expected_latency_ms must be from 100 to 20000";
  if (!Array.isArray(p.silence)) return "harness phone.silence must be a list";
  for (const s of p.silence) {
    if (!num(s?.after_sec, 1, 600) || !num(s?.max_times, 1, 100) || !String(s?.prompt || "").trim()) {
      return "each silence reaction needs seconds (1-600), times (1-100) and a text";
    }
  }
  return null;
}

let shared: { at: number; harness: any } | null = null;
export const dropHarnessCache = () => { shared = null; };

// The shared harness row (cached 15 s like the business data).
export async function sharedHarness(): Promise<any> {
  if (shared && Date.now() - shared.at < 15_000) return shared.harness;
  const { data } = await db.from("agent_harness").select("harness").eq("id", "default").maybeSingle();
  shared = { at: Date.now(), harness: data?.harness || {} };
  return shared.harness;
}

// The harness one business runs with. The general rules always come from the shared harness.
export async function harnessFor(config: any, sharedOverride?: any): Promise<Harness> {
  const base = mergeHarness(HARNESS_DEFAULTS, sharedOverride ?? await sharedHarness());
  const { rules: _rules, phone_rules: _phoneRules, ...own } = config?.harness || {};
  return mergeHarness(base, own);
}

// Vapi voice settings from the harness.
export const voicePlan = (h: Harness) => ({
  stopSpeakingPlan: { numWords: h.phone.interrupt_words },
  silenceTimeoutSeconds: h.phone.end_after_silence_sec,
  hooks: h.phone.silence.map((s) => ({
    on: "customer.speech.timeout",
    options: { timeoutSeconds: s.after_sec, triggerMaxCount: s.max_times, triggerResetMode: "onUserSpeech" },
    do: [{ type: "say", prompt: s.prompt }],
  })),
});
