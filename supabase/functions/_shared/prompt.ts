// deno-lint-ignore-file no-explicit-any
// Agent prompt built from the business data and the agent harness, and the push to Vapi (the assistant is
// created when the business has none) after the administrator saves data on the desk.
import { db, env, loadConfig, resourceField } from "./common.ts";
import { ELEVENLABS_MODEL, type Harness, harnessFor, voicePlan } from "./harness.ts";
import { businessLanguages, languageRule, sttLanguage, voiceLanguage } from "./languages.ts";

const LIQUID_NOW = (tz: string) => `{{"now" | date: "%A, %B %d, %Y, %I:%M %p", "${tz}"}}`;
// Vapi fills {{customer.number}} on phone calls only; a web call (fake caller page) has no caller ID.
const CALLER = '{{customer.number | default: "unknown"}}';
const CALLER_LINE = `Caller phone number (caller ID): ${CALLER}. If it is unknown (web call), use caller_phone from the ` +
  "update_call_state result; if that is empty too, ask for the number. Never say or store a placeholder.";
const flat = (rules: Record<string, any>) => Object.values(rules || {}).flatMap((v) => (Array.isArray(v) ? v : [v]));

export function agentPrompt(config: any, schedule: any, channel: "phone" | "chat", harness: Harness, nowText?: string): string {
  const c = config.clinic || config.business;
  const now = nowText ?? LIQUID_NOW(c.timezone);
  const intro = (channel === "chat" ? config.prompts.chat || config.prompts.agent : config.prompts.agent)
    .replaceAll("{clinic.name}", c.name).replaceAll("{business.name}", c.name).replaceAll("{{now}}", now).replaceAll("{{customer.number}}", CALLER);
  const h = config.handoff;
  const labels = config.labels || {};
  const say = (s: any) => (channel === "chat" && s.chat_say) || s.say || s.goal;
  const lines = [
    intro,
    harness.style[channel],
    languageRule(businessLanguages(config), channel),
    `Current date and time: ${now}.`,
    channel === "phone" ? CALLER_LINE : "There is no caller ID in the chat: ask for the phone number.",
    "",
    "## Rules",
    ...flat(config.rules).map((r) => `- ${r}`),
    ...harness.rules.map((r) => `- ${r}`),
    ...(channel === "phone" ? harness.phone_rules.map((r) => `- ${r}`) : []),
    "",
    "## Handoff",
    "Hand over when:",
    ...h.triggers.map((t: any) => `- ${t.description} (handoff_reason: ${t.id})`),
    ...(h.urgent_case_steps || h.handoff_steps || []).map((s: string) => `- ${s}`),
    `Before the handoff, call update_call_state with stage handoff and the handoff_reason, then say: "${h.say_before_transfer}"`,
    channel === "phone" ? "and call transferCall." : "and call transfer_to_admin.",
    ...(h.admin_busy_or_offline ? [`If the handoff is not possible: ${h.admin_busy_or_offline}`] : []),
    "",
    "## Funnel stages (id: label)",
    ...config.funnel_stages.map((s: any) => `- ${s.id}: ${s.label}`),
    "",
    "## Script (step id / stage: what to say or do)",
    ...config.script.map((s: any) => `- ${s.step} / ${s.stage}${s.when ? ` (when ${s.when})` : ""}: ${say(s)}`),
    "",
    "## Fields for update_call_state and book_slot (field id: label)",
    ...config.appointment_fields.map((f: any) =>
      `- ${f.id}: ${f.label}${f.required ? " (required)" : " (optional)"}${f.note ? ` - ${f.note}` : ""}`),
    "",
    `## Services (service_id: name, price in ${c.currency}, duration)`,
    ...config.services.map((s: any) =>
      `- ${s.id}: ${s.name}, ${s.price_min}-${s.price_max}${s.price_note ? ` (${s.price_note})` : ""}, about ${s.duration_min} min` +
      `${s.speciality ? `, ${s.speciality}` : ""}${s.urgent ? ", urgent" : ""}`),
    "",
    `## ${labels.resources || "Doctors"} (${resourceField(config)} id: name, speciality)`,
    ...schedule.doctors.map((d: any) => `- ${d.id}: ${d.name}, ${d.speciality_label || ""} (${d.speciality})`),
  ];
  const menu = config.knowledge_base.menu;
  if (menu?.length) {
    lines.push("", `## Menu (prices in ${c.currency})`,
      ...menu.map((m: any) => `- ${m.name}, ${m.price}${m.description ? ` - ${m.description}` : ""}`));
  }
  // Catalog (the breeder's puppies): the owner keeps it current on the desk; sold items are left out.
  const catalog = (Array.isArray(config.catalog) ? config.catalog : []).filter((x: any) => x?.name && x.status !== "sold");
  if (catalog.length) {
    lines.push("", `## ${labels.catalog || "Catalog"} (the current list from the owner: name, details, status)`,
      "Offer only items with the status available. A reserved item is taken: say so if asked. A coming item is not " +
      "ready yet. Do not promise or hold a specific item: the owner confirms it at the visit or the video call.",
      ...catalog.map((x: any) => `- ${x.name}: ${[x.breed, x.sex, x.colour, x.birth_date ? `born ${x.birth_date}` : "",
        x.price ? `${x.price} ${c.currency}` : "", x.note].filter(Boolean).join(", ")} - ${x.status}`));
  }
  lines.push("", "## Knowledge base", ...config.knowledge_base.faq.map((f: any) => `Q: ${f.q}\nA: ${f.a}`));
  return lines.join("\n");
}

// Tools for the LLM: agent-config.json "tools" (transfer_to_admin becomes Vapi's own transferCall on the phone).
export const llmTools = (config: any, channel: "phone" | "chat") =>
  config.tools.filter((t: any) => channel === "chat" || t.name !== "transfer_to_admin")
    .map((t: any) => ({ type: "function", function: t }));

async function vapi(method: string, path: string, body?: unknown) {
  const r = await fetch(`https://api.vapi.ai${path}`, {
    method,
    headers: { Authorization: `Bearer ${env("VAPI_API_KEY")}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Vapi ${method} ${path}: HTTP ${r.status} ${await r.text()}`);
  return r.json();
}

const AT_BIZ = (business: string) => (a: any) => String(a.server?.url || "").endsWith(`?biz=${business}`);

// The Vapi assistant of a business: the id saved in businesses, else the one whose server URL ends with ?biz=<id>.
async function findAssistant(business: string, list?: any[]): Promise<any | undefined> {
  const [{ data: row }, all] = await Promise.all([
    db.from("businesses").select("vapi_assistant_id").eq("id", business).maybeSingle(),
    list ? Promise.resolve(list) : vapi("GET", "/assistant?limit=100"),
  ]);
  return all.find((a: any) => row?.vapi_assistant_id && a.id === row.vapi_assistant_id) || all.find(AT_BIZ(business));
}

// Read-only Voice card of the desk: the voice settings of the business's Vapi assistant (no prompt, no server URL).
export async function voiceSettings(business: string): Promise<Record<string, unknown> | null> {
  const a = await findAssistant(business);
  if (!a) return null;
  return {
    name: a.name ?? null,
    updated_at: a.updatedAt ?? null,
    model: { provider: a.model?.provider ?? null, model: a.model?.model ?? null, temperature: a.model?.temperature ?? null },
    voice: { provider: a.voice?.provider ?? null, voice_id: a.voice?.voiceId ?? null, speed: a.voice?.speed ?? null, model: a.voice?.model ?? null, language: a.voice?.language ?? null },
    transcriber: { provider: a.transcriber?.provider ?? null, model: a.transcriber?.model ?? null, language: a.transcriber?.language ?? null },
    silence_timeout_sec: a.silenceTimeoutSeconds ?? null,
    max_duration_sec: a.maxDurationSeconds ?? null,
    wait_sec: a.startSpeakingPlan?.waitSeconds ?? null,
    stop_words: a.stopSpeakingPlan?.numWords ?? null,
    recording: a.artifactPlan?.recordingEnabled ?? null,
  };
}

// The assistant settings that come from the business data and the harness (both on create and on update).
function assistantBody(config: any, schedule: any, h: Harness, existing?: any) {
  const c = config.clinic || config.business;
  const stt = config.speech_to_text || {};
  const greet = config.script.find((s: any) => s.step === "greet")?.say;
  // The transfer destination set in Vapi stays; a new assistant gets the default one.
  const transfer = (existing?.model?.tools || []).filter((t: any) => t.type === "transferCall");
  if (!transfer.length) {
    transfer.push({
      type: "transferCall",
      destinations: [{
        type: "sip",
        sipUri: Deno.env.get("ADMIN_TRANSFER_SIP") || "sip:admin@transfer.invalid",
        description: config.labels?.admin || "Clinic administrator",
      }],
    });
  }
  const p = h.phone;
  const langs = businessLanguages(config);
  const sameVoice = existing?.voice?.provider === p.voice_provider;
  const voiceModel = p.voice_model || (p.voice_provider === "11labs" ? ELEVENLABS_MODEL : "");
  return {
    name: `${c.name} demo`.slice(0, 40),
    ...(greet ? { firstMessage: greet } : {}),
    ...voicePlan(h),
    startSpeakingPlan: { ...(existing?.startSpeakingPlan || {}), waitSeconds: p.wait_sec },
    model: {
      ...(existing?.model || {}),
      provider: p.model_provider,
      model: p.model,
      temperature: p.temperature,
      messages: [{ role: "system", content: agentPrompt(config, schedule, "phone", h) }],
      tools: [...llmTools(config, "phone"), ...transfer],
    },
    // A Vapi voice uses version 2: it speaks the language of each reply ("auto") or the one language set.
    voice: {
      ...(sameVoice ? existing.voice : {}), provider: p.voice_provider, voiceId: p.voice_id, speed: p.voice_speed,
      ...(voiceModel && p.voice_provider !== "vapi" ? { model: voiceModel } : {}),
      ...(p.voice_provider === "vapi" ? { version: "2", language: voiceLanguage(langs) } : {}),
    },
    transcriber: {
      ...(existing?.transcriber || {}),
      provider: stt.provider || existing?.transcriber?.provider || "deepgram",
      model: stt.model || existing?.transcriber?.model || "nova-3",
      language: sttLanguage(langs),
      keyterm: stt.keyterms || existing?.transcriber?.keyterm || [],
    },
  };
}

// Update the assistant of a business, or create it when the business has none (a business added on the desk).
// Without VAPI_API_KEY the push is skipped.
export async function pushToVapi(business: string, config: any, schedule: any, sharedOverride?: any): Promise<string> {
  if (!Deno.env.get("VAPI_API_KEY")) return "skipped: VAPI_API_KEY is not set";
  const h = await harnessFor(config, sharedOverride);
  const a = await findAssistant(business);
  let id: string;
  if (a) {
    await vapi("PATCH", `/assistant/${a.id}`, assistantBody(config, schedule, h, a));
    id = a.id;
  } else {
    const created = await vapi("POST", "/assistant", {
      ...assistantBody(config, schedule, h),
      firstMessageMode: "assistant-speaks-first",
      server: {
        url: `${env("FUNCTIONS_PUBLIC_URL").replace(/\/$/, "")}/vapi-webhook?biz=${business}`,
        headers: { "x-vapi-secret": env("VAPI_SECRET") },
      },
      serverMessages: ["transcript", "status-update", "tool-calls", "end-of-call-report"],
      endCallFunctionEnabled: true,
      artifactPlan: { recordingEnabled: true },
    });
    id = created.id;
  }
  await db.from("businesses").update({ vapi_assistant_id: id }).eq("id", business);
  return a ? `updated assistant ${id}` : `created assistant ${id}`;
}

// Delete the assistant of a business (the business is deleted on the desk).
export async function deleteAssistant(business: string): Promise<string> {
  if (!Deno.env.get("VAPI_API_KEY")) return "skipped: VAPI_API_KEY is not set";
  const a = await findAssistant(business);
  if (!a) return "no assistant";
  await vapi("DELETE", `/assistant/${a.id}`);
  return `deleted assistant ${a.id}`;
}

// Point the Vapi SIP number (VAPI_SIP_URI, where unanswered phone calls go) at the assistant of a business set,
// so the phone line answers as the business selected on the Call Desk page.
export async function switchPhoneLine(business: string): Promise<{ ok: boolean; changed: boolean; name?: string; message: string }> {
  if (!Deno.env.get("VAPI_API_KEY")) return { ok: false, changed: false, message: "VAPI_API_KEY is not set in the Edge Function secrets" };
  const sip = env("VAPI_SIP_URI");
  const numbers = await vapi("GET", "/phone-number?limit=100");
  let a = await findAssistant(business);
  if (!a) {
    // A business without an assistant yet (for example one added before VAPI_API_KEY was set): create it now.
    const { config, schedule } = await loadConfig(business);
    await pushToVapi(business, config, schedule);
    a = await findAssistant(business);
    if (!a) return { ok: false, changed: false, message: `Cannot create a Vapi assistant for ${business}` };
  }
  const n = numbers.find((x: any) => x.sipUri === sip);
  if (!n) return { ok: false, changed: false, message: "No Vapi phone number for VAPI_SIP_URI (run scripts/deploy_vapi_assistant.py once)" };
  if (n.assistantId === a.id) return { ok: true, changed: false, name: a.name, message: `Phone line answers as ${a.name}` };
  await vapi("PATCH", `/phone-number/${n.id}`, { assistantId: a.id });
  return { ok: true, changed: true, name: a.name, message: `Phone line switched to ${a.name}` };
}
