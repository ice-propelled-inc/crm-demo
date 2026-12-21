// deno-lint-ignore-file no-explicit-any
// Actions of the desk (POST JSON { action, ... }). Hono serves the request (CORS, errors); each action in ACTIONS has
// an optional zod check of its body and a handler. Who may call them: the signed-in user's role in the business (owner or
// admin, business_users), a platform administrator, or a service caller with ADMIN_PIN (see _shared/auth.ts).
//   whoami      {}                              the signed-in user, their businesses and the read switch
//   users-list  { business }                    owner: the users of the business (with last_seen_at)
//   photo-upload { business, type }             owner: signed upload URL and public URL of a catalog photo (bucket photos)
//   voice       { business }                    admin: the Vapi voice settings (read-only Voice card)
//   seen        {}                              any signed-in user: store the time for the Activity column
//   user-add    { business, email }             owner: add an admin
//   user-remove { business, email }             owner: remove an admin
//   owner-set   { business, email }             platform: the owner of the business (the old one becomes admin)
//   user-mfa    { business, email, required }   owner: the user must use 2FA (when 2FA is on for the platform)
//   platform-settings { public_read?, oauth_required?, mfa_enabled? }
//                                               platform: outsiders may read the data; sign-in with OAuth is
//                                               mandatory (false = PIN mode); 2FA for the users that have the flag
// Owner: settings (operation mode, notifications), data, reset-data, history, restore, preview, harness-get.
//   booking-create { business, service_id, start "YYYY-MM-DDTHH:MM", doctor_id?, name, phone, ...fields }
//                                               admin: a booking made on the desk (Schedule, free slot); the same slot
//                                               checks as the AI; a busy slot gives 409 with the nearest free slots
// Admin: settings (availability), task, booking-create, chat-join, takeover, recordings, chat-end, phone-line, chat-reply.
// Platform: harness, history/restore of "*", business-create/update/delete, reminders.
//   settings    { business, operation_mode?, admin_availability?, notifications? }  save the AI assistant settings
//   data        { business, config, schedule }  save business data, rebuild the prompt and push it to Vapi
//   reset-data  { business }                    back to the seed files published with the page (a business added
//                                                 on the desk: back to the data it was created with)
//   history     { business }                    saved versions of business data ("*": the shared harness)
//   restore     { business, id }                save a version from the history again
//   preview     { business, config, schedule, shared? }  the prompts the data would give (nothing is saved)
//   transcripts { business, from, to }          owner: calls and chats of the days from..to (YYYY-MM-DD, the business
//                                                 time zone) with messages, tool calls, outcome and the current
//                                                 prompts, for analysing and improving the prompt
//   faq-questions { business }                 owner: the open questions for the FAQ (runs the free rule scan first)
//   faq-scan    { business, days }              owner: the LLM finds open questions in the conversations of the last days
//   data ... resolve_questions: [id]            the open questions the owner answered in this save become "answered"
//   harness-get {}                              the shared agent harness and the defaults in code
//   harness     { harness }                     save the shared harness and push every business to Vapi
//   business-create { id, label, label_ru?, icon?, from, owner_email, name?, timezone?, currency? }
//                                               add a business: a copy of the data of "from", its own Vapi assistant
//   business-update { business, label?, label_ru?, icon?, archived? }
//   business-delete { business }                delete a business, its data and its Vapi assistant
//   task        { id, status }                  change a task status
//   chat-join   { call_id }                     the administrator takes over a chat
//   takeover    { call_id }                     the administrator takes a call or chat over from the AI
//   chat-end    { call_id }                     the administrator ends a chat
//   recording-upload { call_id, ext }           signed upload URL for the administrator's recording of a fake call
//   recording-saved  { call_id, path }          store the uploaded recording as calls.admin_recording_url
//   recording-link   { call_id }                a short-lived URL of the AI assistant recording (Vapi keeps its
//                                                 recordings private: the stored recording_url does not open)
//   phone-line  { business }                    point the Vapi phone line at this business's assistant
//   chat-reply  { call_id, text }               the administrator writes in a chat; the observer updates the live page
//   reminders   { business? }                   send due reminders (call it from pg_cron every 15 minutes)
import { Hono } from "npm:hono@5.0.3";
import { cors } from "npm:hono@5.0.3/cors";
import { z } from "npm:zod@4.6.7";
import { CORS, db, dropConfigCache, env, json, loadConfig, normBiz, seedConfig, systemMessage } from "../_shared/common.ts";
import { authSettings, businessOfCall, Denied, deniedResponse, dropAuthCache, requirePlatform, requireRole, whoAmI, whoIs, type Who } from "../_shared/auth.ts";
import { agentPrompt, deleteAssistant, pushToVapi, switchPhoneLine, voiceSettings } from "../_shared/prompt.ts";
import { LANGUAGES } from "../_shared/languages.ts";
import { checkHarness, dropHarnessCache, HARNESS_DEFAULTS, harnessFor, mergeHarness, sharedHarness } from "../_shared/harness.ts";
import { observe } from "../_shared/observer.ts";
import { bookSlot } from "../_shared/tools.ts";
import { sendDueReminders } from "../_shared/notify.ts";
import { scanLlm, scanRules } from "../_shared/faq.ts";

const MODES = ["copilot", "overflow", "autonomous"] as const;
const CATALOG_STATUSES = ["available", "reserved", "coming", "sold"];
const PHOTO_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const AVAILABILITY = ["available", "busy", "offline"] as const;
const TASK_STATUSES = ["pending", "acknowledged", "resolved", "declined"] as const;

const ids = (list: any[], key = "id") => list.map((x) => String(x?.[key] ?? "").trim());
const dupe = (list: string[]) => list.find((x, i) => list.indexOf(x) !== i);

function checkData(config: any, schedule: any): string | null {
  if (!config || typeof config !== "object" || !schedule || typeof schedule !== "object") return "config and schedule are required";
  if (!(config.clinic || config.business)?.name) return "The name is required";
  for (const k of ["services", "appointment_fields", "script", "tools", "funnel_stages"]) {
    if (!Array.isArray(config[k])) return `config.${k} must be a list`;
  }
  if (!Array.isArray(config.knowledge_base?.faq)) return "config.knowledge_base.faq must be a list";
  if (!Array.isArray(schedule.doctors || schedule.resources)) return "schedule.doctors must be a list";
  if (!String(config.prompts?.agent || "").trim()) return "The phone assistant introduction is required";

  const stages = ids(config.funnel_stages);
  if (stages.some((x) => !x) || config.funnel_stages.some((s: any) => !String(s.label || "").trim())) return "Every funnel stage needs an id and a label";
  if (dupe(stages)) return `Funnel stage ${dupe(stages)} is listed twice`;
  const steps = ids(config.script, "step");
  if (steps.some((x) => !x)) return "Every script step needs an id";
  if (dupe(steps)) return `Script step ${dupe(steps)} is listed twice`;
  const bad = config.script.find((s: any) => !stages.includes(s.stage));
  if (bad) return `Script step ${bad.step}: stage ${bad.stage || "(empty)"} is not in the funnel stages`;
  const greet = config.script.find((s: any) => s.step === "greet");
  if (!String(greet?.say || "").trim()) return 'The script needs a "greet" step with the greeting';

  const fields = ids(config.appointment_fields);
  if (fields.some((x) => !x) || config.appointment_fields.some((f: any) => !String(f.label || "").trim())) return "Every intake field needs an id and a label";
  if (dupe(fields)) return `Intake field ${dupe(fields)} is listed twice`;
  // book_slot sends these answers: they must stay intake fields (ids and the service, time and resource ids aside).
  const book = config.tools.find((t: any) => t.name === "book_slot");
  const missing = (book?.parameters?.required || [])
    .filter((p: string) => p !== "start" && !p.endsWith("_id") && !fields.includes(p));
  if (missing.length) return `The booking tool needs the intake fields: ${missing.join(", ")}`;

  const h = config.handoff || {};
  if (!Array.isArray(h.triggers) || ids(h.triggers).some((x) => !x)) return "Every handoff trigger needs an id";
  if (dupe(ids(h.triggers))) return `Handoff trigger ${dupe(ids(h.triggers))} is listed twice`;
  if (!String(h.say_before_transfer || "").trim()) return "The phrase before the transfer is required";
  if (!String(h.admin_no_answer?.say || "").trim()) return "The phrase when nobody answers is required";
  if (config.harness !== undefined && (typeof config.harness !== "object" || Array.isArray(config.harness))) return "config.harness must be an object";
  if (config.languages !== undefined) {
    const l = config.languages;
    if (!Array.isArray(l) || !l.length || l.some((c: any) => !(c in LANGUAGES))) return `config.languages must list codes from: ${Object.keys(LANGUAGES).join(", ")}`;
    if (dupe(l)) return `Language ${dupe(l)} is listed twice`;
  }
  if (config.catalog !== undefined) {
    if (!Array.isArray(config.catalog)) return "config.catalog must be a list";
    const item = config.catalog.find((x: any) => !String(x?.name || "").trim());
    if (item) return "Every catalog item needs a name";
    const st = config.catalog.find((x: any) => !CATALOG_STATUSES.includes(x.status));
    if (st) return `Catalog item ${st.name}: the status must be one of ${CATALOG_STATUSES.join(", ")}`;
    if (dupe(ids(config.catalog))) return `Catalog item id ${dupe(ids(config.catalog))} is listed twice`;
  }
  return null;
}

// Save business data: the row, a version in the history, then the prompt in Vapi.
async function saveData(business: string, config: any, schedule: any, note: string) {
  const { error } = await db.from("business_data")
    .upsert({ business, config, schedule, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  dropConfigCache(business);
  await addVersion(business, config, schedule, note);
  const fresh = await loadConfig(business);
  return pushToVapi(business, fresh.config, fresh.schedule).catch((e) => `failed: ${(e as Error).message}`);
}

const KEEP_VERSIONS = 10;

// The prompts the data makes with the current harness (as the export and the preview build them).
async function promptsOf(config: any, schedule: any) {
  const c = structuredClone(config), sch = structuredClone(schedule);
  c.clinic = c.clinic || c.business;
  sch.doctors = sch.doctors || sch.resources;
  const h = await harnessFor(c);
  return { prompt_phone: agentPrompt(c, sch, "phone", h), prompt_chat: agentPrompt(c, sch, "chat", h, "(today)") };
}

// A version of the business data with its prompt text. Keeps the 10 newest (and the "created" version).
async function addVersion(business: string, config: any, schedule: any, note: string) {
  const prompts = await promptsOf(config, schedule).catch(() => ({ prompt_phone: null, prompt_chat: null }));
  await db.from("business_data_history").insert({ business, config, schedule, note, ...prompts });
  const { data: old } = await db.from("business_data_history").select("id").eq("business", business).or("note.is.null,note.neq.created")
    .order("created_at", { ascending: false }).range(KEEP_VERSIONS, KEEP_VERSIONS + 500);
  if (old?.length) await db.from("business_data_history").delete().in("id", old.map((r: any) => r.id));
}

async function checkAll(config: any, schedule: any, shared?: any): Promise<string | null> {
  return checkData(config, schedule) || checkHarness(await harnessFor(config, shared));
}

const BIZ_ID = /^[a-z0-9_-]{1,32}$/;

async function joinChat(callId: string) {
  const { data } = await db.from("calls").select("mode,channel,status").eq("id", callId).single();
  if (data?.channel !== "chat" || data.status === "ended" || data.mode === "admin") return;
  await db.from("calls").update({ status: "active", mode: "admin" }).eq("id", callId);
  await systemMessage(callId, data.mode === "transferring" ? "Administrator joined the chat." : "Administrator replied. The AI assistant shows intake and suggestions.");
}

// The administrator takes a conversation over from the AI assistant.
//   chat              the AI stops replying, the administrator writes
//   Twilio call       the live call is redirected to twilio-voice?step=takeover, which rings the admin softphone
//   fake caller page  stage "handoff" in call_state makes the page stop Vapi and ring the administrator
async function takeOver(callId: string): Promise<Record<string, unknown>> {
  if (!callId) throw new Error("call_id is required");
  const { data: call } = await db.from("calls").select("mode,status,channel,twilio_call_sid").eq("id", callId).single();
  if (!call || call.status === "ended") throw new Error("The conversation has ended");
  if (call.channel === "chat") {
    await joinChat(callId);
    return { ok: true, message: "You are in the chat. The AI assistant stopped replying." };
  }
  if (call.mode === "admin") return { ok: true, message: "You are already on the call" };
  if (call.mode !== "ai") throw new Error("The AI assistant is not on the call");
  const sid = call.twilio_call_sid || "";
  if (/^CA[0-9a-f]{32}$/i.test(sid)) {
    const url = `${env("FUNCTIONS_PUBLIC_URL").replace(/\/$/, "")}/twilio-voice?step=takeover&call_id=${callId}`;
    try {
      const { twilioRest } = await import("../_shared/twilio.ts");   // loaded only for a take over
      await (await twilioRest()).calls(sid).update({ url, method: "POST" });
    } catch (e) {
      throw new Error(`Twilio: ${(e as Error).message}`);
    }
  } else if (sid) {
    throw new Error("Take over works for Twilio calls and the fake caller. Telnyx calls are not supported yet.");
  } else {
    const { data: st } = await db.from("call_state").select("call_id").eq("call_id", callId).maybeSingle();
    const { error } = st
      ? await db.from("call_state").update({ stage: "handoff", updated_at: new Date().toISOString() }).eq("call_id", callId)
      : await db.from("call_state").insert({ call_id: callId, fields: {}, stage: "handoff" });
    if (error) throw new Error(error.message);
  }
  await systemMessage(callId, "Administrator is taking over the call");
  return { ok: true, message: "Taking over: your softphone answers in a moment" };
}

// Save the shared harness, keep a version, then push every business to Vapi (the prompt and the voice change).
async function saveHarness(harness: any, note: string) {
  const { error } = await db.from("agent_harness").upsert({ id: "default", harness, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  await db.from("business_data_history").insert({ business: "*", config: harness, note });
  dropHarnessCache();
  const { data: list } = await db.from("businesses").select("id").eq("archived", false).order("sort");
  const vapi: Record<string, string> = {};
  for (const { id } of list || []) {
    const { config, schedule } = await loadConfig(id);
    vapi[id] = await pushToVapi(id, config, schedule).catch((e) => `failed: ${(e as Error).message}`);
    // The shared harness is part of every prompt: a new version when the prompt of this business changed.
    const { data: last } = await db.from("business_data_history").select("prompt_phone,prompt_chat").eq("business", id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const now = await promptsOf(config, schedule).catch(() => null);
    if (now && (now.prompt_phone !== last?.prompt_phone || now.prompt_chat !== last?.prompt_chat)) {
      await addVersion(id, config, schedule, note.startsWith("restored") ? "harness restored" : "harness");
    }
  }
  return { ok: true, vapi };
}

const OWNER_ACTIONS = new Set(["photo-upload", "faq-questions", "faq-scan", "data", "reset-data", "preview", "transcripts", "harness-get", "users-list", "user-add", "user-remove", "user-mfa"]);
const CALL_ACTIONS = new Set(["chat-join", "takeover", "recording-upload", "recording-saved", "chat-end", "chat-reply"]);
const PLATFORM_ACTIONS = new Set(["harness", "business-create", "business-update", "business-delete", "reminders", "owner-set", "platform-settings"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanEmail = (v: unknown) => String(v || "").trim().toLowerCase();

// Every row of a query, 1000 at a time (the REST row limit).
async function allRows(query: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EXPORT_CALLS = 5000;

// The UTC moment of midnight starting a day in a time zone.
function midnight(day: string, tz: string): string {
  const guess = Date.parse(`${day}T00:00:00Z`);
  let wall = guess;
  try {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(guess));
    const g = (t: string) => p.find((x) => x.type === t)!.value;
    wall = Date.parse(`${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}:${g("second")}Z`);
  } catch { /* unknown time zone: UTC */ }
  return new Date(guess - (wall - guess)).toISOString();
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

// Phone numbers in the export: every digit but the first 3 and the last 4 becomes "*" (+1 416 555 1234 → +1 41* *** 1234).
function maskPhone(v: string): string {
  const n = (v.match(/\d/g) || []).length;
  let i = 0;
  return v.replace(/\d/g, (d) => (i++ < 3 || i > n - 4 ? d : "*"));
}

// Phone-like runs of 10 to 15 digits inside free text (not dates).
const PHONE_IN_TEXT = /\+?\d[\d\s().-]{8,}\d/g;
const maskInText = (s: string) => s.replace(PHONE_IN_TEXT, (m) => {
  const n = (m.match(/\d/g) || []).length;
  return n < 10 || n > 15 || /^\d{4}-\d{2}-\d{2}/.test(m) ? m : maskPhone(m);
});
const NOT_TEXT = /^(id|call_id|vapi_call_id|twilio_call_sid|start|end|date|time|.*_at)$/;

// Every phone of a conversation: fields named like "phone", and numbers written in messages and tool calls.
function maskPhones(v: any, key = ""): any {
  if (typeof v === "string") return /phone/i.test(key) ? maskPhone(v) : NOT_TEXT.test(key) ? v : maskInText(v);
  if (typeof v === "number" && /phone/i.test(key)) return maskPhone(String(v));
  if (Array.isArray(v)) return v.map((x) => maskPhones(x, key));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskPhones(x, k)]));
  return v;
}

// Calls and chats of a business on the days from..to (inclusive) with everything said and done in them.
async function transcripts(business: string, from: string, to: string) {
  const { config, schedule } = await loadConfig(business);
  const tz = config.clinic?.timezone || "UTC";
  const calls = await allRows((a, b) => db.from("calls")
    .select("id,channel,phone,started_at,ended_at,status,mode,outcome,handoff_reason,latency")
    .eq("business", business).gte("started_at", midnight(from, tz)).lt("started_at", midnight(nextDay(to), tz))
    .order("started_at").range(a, b));
  if (calls.length > MAX_EXPORT_CALLS) throw new Denied(400, `Too many calls (${calls.length}); choose a shorter period`);
  const ids = calls.map((c) => c.id);
  const messages: any[] = [], tools: any[] = [], states: any[] = [], appts: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    messages.push(...await allRows((a, b) => db.from("call_messages").select("call_id,speaker,text,created_at")
      .in("call_id", part).order("created_at").order("id").range(a, b)));
    tools.push(...await allRows((a, b) => db.from("call_tools").select("call_id,name,args,result,created_at")
      .in("call_id", part).order("created_at").order("id").range(a, b)));
    states.push(...await allRows((a, b) => db.from("call_state").select("call_id,stage,script_step,fields,handoff_reason")
      .in("call_id", part).range(a, b)));
    appts.push(...await allRows((a, b) => db.from("appointments").select("*").in("call_id", part).range(a, b)));
  }
  const by = (list: any[]) => {
    const m = new Map<string, any[]>();
    for (const x of list) { const k = x.call_id; if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); delete x.call_id; }
    return m;
  };
  const msgBy = by(messages), toolBy = by(tools), apptBy = by(appts);
  const stateBy = new Map(states.map((s) => { const k = s.call_id; delete s.call_id; return [k, s]; }));

  const h = await harnessFor(config);
  return {
    business, name: config.clinic?.name || business, from, to, timezone: tz, exported_at: new Date().toISOString(),
    expected_latency_ms: h.quality?.expected_latency_ms ?? null,
    prompts: { phone: agentPrompt(config, schedule, "phone", h), chat: agentPrompt(config, schedule, "chat", h, "(today)") },
    calls: calls.map((c) => maskPhones({
      ...c,
      duration_sec: c.ended_at ? Math.round((Date.parse(c.ended_at) - Date.parse(c.started_at)) / 1000) : null,
      state: stateBy.get(c.id) || null,
      appointments: apptBy.get(c.id) || [],
      messages: msgBy.get(c.id) || [],
      tools: toolBy.get(c.id) || [],
    })),
  };
}

// Throws Denied when the caller may not run the action.
async function authorize(who: Who | null, action: string, body: any, business: string) {
  if (action === "settings") {
    const ownerPart = body.operation_mode !== undefined || body.notifications !== undefined;
    return requireRole(who, business, ownerPart ? "owner" : "admin");
  }
  if (action === "history" || action === "restore") {
    if (body.business === "*") return requirePlatform(who);
    if (action === "history") {
      // The users of the business read the prompt versions; everybody when the data is public. Owner: rollback.
      const s = await authSettings();
      if (s.public_read || !s.oauth_required) return;
      return requireRole(who, business, "admin");
    }
    return requireRole(who, business, "owner");
  }
  if (OWNER_ACTIONS.has(action)) return requireRole(who, business, "owner");
  if (PLATFORM_ACTIONS.has(action)) return requirePlatform(who);
  if (CALL_ACTIONS.has(action)) return requireRole(who, await businessOfCall(body.call_id), "admin");
  if (action === "phone-line" || action === "booking-create" || action === "voice") return requireRole(who, business, "admin");
  if (action === "recording-link") {
    // Who may read the calls may listen to them: everybody when the data is public, else the users of the business.
    const s = await authSettings();
    if (s.public_read || !s.oauth_required) return;
    return requireRole(who, await businessOfCall(body.call_id), "admin");
  }
  if (action === "task") {
    const { data } = await db.from("tasks").select("business").eq("id", String(body.id || "")).maybeSingle();
    if (!data) throw new Denied(404, "Unknown task");
    return requireRole(who, data.business, "admin");
  }
}

/* ---------- Actions ---------- */

// Request checks (zod). The first problem goes back as { error } with HTTP 400, with the same texts as before.
const email = (message: string) => z.string({ error: message }).trim().toLowerCase().regex(EMAIL, { error: message });
const text = (message: string) => z.string({ error: message }).trim();
const present = (message: string) => z.custom((v) => Boolean(v), { error: message });
const flag = (key: string) => z.boolean({ error: `${key} must be true or false` }).optional();
const DAYS_ERROR = "from and to must be days YYYY-MM-DD, from <= to";
const day = z.string({ error: DAYS_ERROR }).regex(DAY, { error: DAYS_ERROR });
const BIZ_ID_ERROR = "The id: 1-32 small Latin letters, digits, - or _";
const BOOKING_ERROR = "Name, phone, service and time are necessary";
const CHAT_REPLY_ERROR = "call_id and text are required";

/** One desk action: the optional body check and the handler (it runs after authorize). */
interface Action {
  schema?: z.ZodType;
  run: (body: any, business: string) => Promise<Response>;
}

const ACTIONS: Record<string, Action> = {
  "users-list": {
    run: async (body, business) => {
      const { data, error } = await db.from("business_users").select("email,role,created_at")
        .eq("business", business).order("role", { ascending: false }).order("email");
      if (error) throw new Error(error.message);
      const { data: acc } = await db.from("user_accounts").select("email,mfa_required,last_seen_at").in("email", (data || []).map((u) => u.email));
      const byEmail = new Map((acc || []).map((a) => [a.email, a]));
      return json({
        ok: true,
        users: (data || []).map((u) => ({
          ...u, mfa_required: Boolean(byEmail.get(u.email)?.mfa_required), last_seen_at: byEmail.get(u.email)?.last_seen_at ?? null,
        })),
      });
    },
  },
  "user-add": {
    schema: z.looseObject({ email: email("Enter an email address") }),
    run: async (body, business) => {
      const email: string = body.email;
      const { data: old } = await db.from("business_users").select("role").eq("business", business).eq("email", email).maybeSingle();
      if (old) return json({ error: `${email} is already the ${old.role} of this business` }, 409);
      const { error } = await db.from("business_users").insert({ business, email, role: "admin" });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    },
  },
  "user-remove": {
    run: async (body, business) => {
      const email = cleanEmail(body.email);
      const { data: old } = await db.from("business_users").select("role").eq("business", business).eq("email", email).maybeSingle();
      if (!old) return json({ error: "Unknown user" }, 404);
      if (old.role === "owner") return json({ error: "The owner cannot be removed: a platform administrator sets another owner" }, 409);
      await db.from("business_users").delete().eq("business", business).eq("email", email);
      return json({ ok: true });
    },
  },
  "owner-set": {
    schema: z.looseObject({ email: email("Enter an email address") }),
    run: async (body, business) => {
      const email: string = body.email;
      const { data: biz } = await db.from("businesses").select("id").eq("id", business).maybeSingle();
      if (!biz) return json({ error: "Unknown business" }, 400);
      // Exactly one owner: the old owner stays as an admin.
      await db.from("business_users").update({ role: "admin" }).eq("business", business).eq("role", "owner").neq("email", email);
      const { error } = await db.from("business_users").upsert({ business, email, role: "owner" });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    },
  },
  "user-mfa": {
    schema: z.looseObject({ required: z.boolean({ error: "required must be true or false" }) }),
    run: async (body, business) => {
      const email = cleanEmail(body.email);
      const { data: member } = await db.from("business_users").select("email").eq("business", business).eq("email", email).maybeSingle();
      if (!member) return json({ error: "Unknown user" }, 404);
      const { error } = await db.from("user_accounts")
        .upsert({ email, mfa_required: body.required, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    },
  },
  "platform-settings": {
    schema: z.looseObject({ public_read: flag("public_read"), oauth_required: flag("oauth_required"), mfa_enabled: flag("mfa_enabled") }),
    run: async (body, business) => {
      const patch: Record<string, unknown> = {};
      for (const k of ["public_read", "oauth_required", "mfa_enabled"]) {
        if (body[k] === undefined) continue;
        patch[k] = body[k];
      }
      if (!Object.keys(patch).length) return json({ error: "Nothing to change" }, 400);
      // Mandatory OAuth without a platform administrator locks everyone out of the settings (only ADMIN_PIN works).
      if (patch.oauth_required === true && !(Deno.env.get("SUPERADMIN_EMAILS") || "").trim()) {
        const { count } = await db.from("platform_admins").select("email", { count: "exact", head: true });
        if (!count) return json({ error: "Set the SUPERADMIN_EMAILS secret before sign-in becomes mandatory" }, 409);
      }
      const { data, error } = await db.from("platform_settings")
        .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1)
        .select("public_read,oauth_required,mfa_enabled").single();
      if (error) throw new Error(error.message);
      dropAuthCache();
      return json({ ok: true, ...data });
    },
  },
  "settings": {
    schema: z.looseObject({
      operation_mode: z.enum(MODES, { error: "Unknown operation mode" }).optional(),
      admin_availability: z.enum(AVAILABILITY, { error: "Unknown availability" }).optional(),
    }),
    run: async (body, business) => {
      const row: Record<string, any> = { business, updated_at: new Date().toISOString() };
      if (body.operation_mode !== undefined) {
        row.operation_mode = body.operation_mode;
      }
      if (body.admin_availability !== undefined) {
        row.admin_availability = body.admin_availability;
      }
      if (body.notifications !== undefined) row.notifications = body.notifications;
      const { data, error } = await db.from("business_settings").upsert(row).select().single();
      if (error) throw new Error(error.message);
      return json({ ok: true, settings: data });
    },
  },
  "data": {
    run: async (body, business) => {
      const bad = await checkAll(body.config, body.schedule);
      if (bad) return json({ error: bad }, 400);
      const vapi = await saveData(business, body.config, body.schedule, "saved");
      const answered = (Array.isArray(body.resolve_questions) ? body.resolve_questions : []).map(Number).filter(Number.isFinite);
      if (answered.length) {
        const now = new Date().toISOString();
        await db.from("faq_questions").update({ status: "answered", answered_at: now, updated_at: now })
          .eq("business", business).in("id", answered);
      }
      return json({ ok: true, vapi });
    },
  },
  "faq-questions": {
    run: async (body, business) => {
      const added = await scanRules(business);
      const { data, error } = await db.from("faq_questions").select("id,question,call_id,source,reason,hits,created_at,updated_at")
        .eq("business", business).eq("status", "open").order("hits", { ascending: false }).order("updated_at", { ascending: false }).limit(200);
      if (error) throw new Error(error.message);
      return json({ ok: true, added, questions: data || [] });
    },
  },
  "faq-scan": {
    run: async (body, business) => {
      const days = Math.min(Math.max(Number(body.days) || 30, 1), 365);
      return json({ ok: true, ...(await scanLlm(business, days)) });
    },
  },
  "reset-data": {
    run: async (body, business) => {
      // A business added on the desk goes back to the data it was created with; a seed set to its files.
      const { data: first } = await db.from("business_data_history").select("config,schedule")
        .eq("business", business).eq("note", "created").order("created_at").limit(1).maybeSingle();
      if (first) return json({ ok: true, vapi: await saveData(business, first.config, first.schedule, "reset") });
      await db.from("business_data").delete().eq("business", business);
      dropConfigCache(business);
      const { config, schedule } = await seedConfig(business);
      config.clinic = config.clinic || config.business;
      schedule.doctors = schedule.doctors || schedule.resources;
      await addVersion(business, config, schedule, "reset");
      const vapi = await pushToVapi(business, config, schedule).catch((e) => `failed: ${(e as Error).message}`);
      return json({ ok: true, vapi });
    },
  },
  "history": {
    run: async (body, business) => {
      if (body.business === "*") {
        const { data, error } = await db.from("business_data_history").select("id,note,created_at")
          .eq("business", "*").order("created_at", { ascending: false }).limit(50);
        if (error) throw new Error(error.message);
        return json({ ok: true, versions: data });
      }
      // The versions of a business with their prompt text. "differs": a rollback now makes another prompt than
      // the stored one (the shared harness or the code changed after that version).
      const { data, error } = await db.from("business_data_history").select("id,note,created_at,config,schedule,prompt_phone,prompt_chat")
        .eq("business", business).order("created_at", { ascending: false }).limit(KEEP_VERSIONS + 1);
      if (error) throw new Error(error.message);
      const versions = [];
      for (const v of data || []) {
        const now = v.prompt_phone == null ? null : await promptsOf(v.config, v.schedule).catch(() => null);
        versions.push({ id: v.id, note: v.note, created_at: v.created_at, prompt_phone: v.prompt_phone, prompt_chat: v.prompt_chat,
          differs: now ? now.prompt_phone !== v.prompt_phone || now.prompt_chat !== v.prompt_chat : null });
      }
      return json({ ok: true, versions });
    },
  },
  "restore": {
    run: async (body, business) => {
      const who = body.business === "*" ? "*" : business;
      const { data: v } = await db.from("business_data_history").select("config,schedule")
        .eq("business", who).eq("id", body.id).maybeSingle();
      if (!v) return json({ error: "Unknown version" }, 400);
      if (who === "*") return json(await saveHarness(v.config, `restored #${body.id}`));
      return json({ ok: true, vapi: await saveData(business, v.config, v.schedule, `restored #${body.id}`) });
    },
  },
  "preview": {
    run: async (body, business) => {
      // The prompts the draft would give, with the shared harness draft when the desk sends one.
      const bad = await checkAll(body.config, body.schedule, body.shared);
      if (bad) return json({ error: bad }, 400);
      const config = structuredClone(body.config), schedule = structuredClone(body.schedule);
      config.clinic = config.clinic || config.business;
      schedule.doctors = schedule.doctors || schedule.resources;
      const h = await harnessFor(config, body.shared);
      return json({ ok: true, phone: agentPrompt(config, schedule, "phone", h), chat: agentPrompt(config, schedule, "chat", h, "(today)") });
    },
  },
  "transcripts": {
    schema: z.looseObject({ from: day, to: day }).refine((b) => b.from <= b.to, { error: DAYS_ERROR }),
    run: async (body, business) => {
      const from: string = body.from, to: string = body.to;
      return json({ ok: true, ...await transcripts(business, from, to) });
    },
  },
  "voice": {
    run: async (body, business) => {
      const voice = await voiceSettings(business);
      return voice ? json({ ok: true, voice }) : json({ error: "This business has no Vapi assistant" }, 404);
    },
  },
  "harness-get": {
    run: async (body, business) => {
      return json({ ok: true, defaults: HARNESS_DEFAULTS, shared: await sharedHarness() });
    },
  },
  "harness": {
    schema: z.looseObject({
      harness: z.custom<Record<string, unknown>>((v) => Boolean(v) && typeof v === "object" && !Array.isArray(v), { error: "harness must be an object" }),
    }),
    run: async (body, business) => {
      const bad = checkHarness(mergeHarness(HARNESS_DEFAULTS, body.harness));
      if (bad) return json({ error: bad }, 400);
      return json(await saveHarness(body.harness, "saved"));
    },
  },
  "business-create": {
    schema: z.looseObject({
      id: text(BIZ_ID_ERROR).regex(BIZ_ID, { error: BIZ_ID_ERROR }),
      label: text("The name is required").min(1, { error: "The name is required" }),
      owner_email: email("The owner's email is required"),
    }),
    run: async (body, business) => {
      const id: string = body.id, ownerEmail: string = body.owner_email;
      const { data: taken } = await db.from("businesses").select("id").eq("id", id).maybeSingle();
      const { data: hasData } = await db.from("business_data").select("business").eq("business", id).maybeSingle();
      if (taken || hasData) return json({ error: `Business ${id} already exists` }, 400);
      const from = normBiz(body.from);
      const src = await loadConfig(from);
      // A copy of the template; its name is replaced everywhere (greeting, introduction, knowledge base, key terms).
      const oldName = String(src.config.clinic.name);
      const newName = String(body.name || body.label).trim();
      const swap = (v: any) => JSON.parse(JSON.stringify(v).replaceAll(oldName, newName.replace(/["\\]/g, "")));
      const config = swap(src.config), schedule = swap(src.schedule);
      const info = config.business || config.clinic;
      if (body.timezone) info.timezone = String(body.timezone);
      if (body.currency) info.currency = String(body.currency);
      if (config.business) config.clinic = config.business;
      delete config.harness;
      const { error } = await db.from("businesses").insert({
        id, label: String(body.label).trim(), label_ru: body.label_ru ? String(body.label_ru).trim() : null,
        icon: body.icon ? String(body.icon) : null, sort: 1000,
      });
      if (error) throw new Error(error.message);
      const { error: ownerError } = await db.from("business_users").insert({ business: id, email: ownerEmail, role: "owner" });
      if (ownerError) throw new Error(ownerError.message);
      const vapi = await saveData(id, config, schedule, "created");
      return json({ ok: true, id, vapi });
    },
  },
  "business-update": {
    run: async (body, business) => {
      const row: Record<string, any> = {};
      for (const k of ["label", "label_ru", "icon"]) if (typeof body[k] === "string") row[k] = body[k].trim() || null;
      if (row.label === null) return json({ error: "The name is required" }, 400);
      if (typeof body.archived === "boolean") row.archived = body.archived;
      const { data, error } = await db.from("businesses").update(row).eq("id", business).select().maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return json({ error: "Unknown business" }, 400);
      return json({ ok: true, business: data });
    },
  },
  "business-delete": {
    run: async (body, business) => {
      // "dental" stays: it is the fallback business of the backend.
      if (body.business !== business || business === "dental") return json({ error: "This business cannot be deleted" }, 400);
      const vapi = await deleteAssistant(business).catch((e) => `failed: ${(e as Error).message}`);
      if (vapi.startsWith("failed")) return json({ error: `Vapi: ${vapi}` }, 500);
      for (const t of ["business_data", "business_settings"]) await db.from(t).delete().eq("business", business);
      await db.from("business_data_history").delete().eq("business", business);
      await db.from("businesses").delete().eq("id", business);
      dropConfigCache(business);
      return json({ ok: true, vapi });
    },
  },
  "booking-create": {
    schema: z.looseObject({
      name: text(BOOKING_ERROR).min(1, { error: BOOKING_ERROR }),
      phone: text(BOOKING_ERROR).min(1, { error: BOOKING_ERROR }),
      service_id: present(BOOKING_ERROR),
      start: z.string({ error: BOOKING_ERROR }).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, { error: BOOKING_ERROR }),
    }),
    run: async (body, business) => {
      const name = String(body.name || "").trim(), phone = String(body.phone || "").trim();
      const { action: _a, business: _b, ...args } = body;
      const out: any = await bookSlot({ ...args, name, phone }, null, true, business);
      if (out?.error) return json(out, 409);
      const { data } = await db.from("appointments").select("*").eq("id", out.appointment_id).single();
      return json({ ok: true, appointment: data, ...out });
    },
  },
  "task": {
    schema: z.looseObject({ status: z.enum(TASK_STATUSES, { error: "Unknown task status" }) }),
    run: async (body, business) => {
      const { data, error } = await db.from("tasks").update({ status: body.status }).eq("id", body.id).select().single();
      if (error) throw new Error(error.message);
      return json({ ok: true, task: data });
    },
  },
  "chat-join": {
    run: async (body, business) => {
      await joinChat(body.call_id);
      return json({ ok: true });
    },
  },
  "takeover": {
    run: async (body, business) => {
      return json(await takeOver(body.call_id));
    },
  },
  "photo-upload": {
    schema: z.looseObject({ type: z.enum(Object.keys(PHOTO_EXT), { error: "The photo must be JPEG, PNG or WebP" }) }),
    run: async (body, business) => {
      // Signed upload URL for a catalog photo (the page uploads the file itself) and its public URL.
      const ext = PHOTO_EXT[body.type];
      const path = `${business}/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await db.storage.from("photos").createSignedUploadUrl(path);
      if (error) throw new Error(error.message);
      return json({ ok: true, path: data.path, token: data.token, url: db.storage.from("photos").getPublicUrl(path).data.publicUrl });
    },
  },
  "recording-upload": {
    run: async (body, business) => {
      // Signed upload URL for the administrator's recording of a fake call (the page uploads the file itself).
      const { data: call } = await db.from("calls").select("id").eq("id", body.call_id).maybeSingle();
      if (!call) return json({ error: "Unknown call" }, 400);
      const ext = body.ext === "m4a" ? "m4a" : "webm";
      const { data, error } = await db.storage.from("recordings").createSignedUploadUrl(`${call.id}/admin-${Date.now()}.${ext}`);
      if (error) throw new Error(error.message);
      return json({ path: data.path, token: data.token });
    },
  },
  "recording-saved": {
    run: async (body, business) => {
      const path = String(body.path || "");
      if (!body.call_id || !path.startsWith(`${body.call_id}/`)) return json({ error: "Bad recording path" }, 400);
      const url = db.storage.from("recordings").getPublicUrl(path).data.publicUrl;
      const { error } = await db.from("calls").update({ admin_recording_url: url }).eq("id", body.call_id);
      if (error) throw new Error(error.message);
      return json({ ok: true, url });
    },
  },
  "recording-link": {
    run: async (body, business) => {
      // Vapi answers with a 302 redirect to a signed download URL that expires soon: the page asks again each time.
      const { data: call } = await db.from("calls").select("vapi_call_id").eq("id", String(body.call_id || "")).maybeSingle();
      if (!call?.vapi_call_id) return json({ error: "This call has no AI assistant recording" }, 404);
      const r = await fetch(`https://api.vapi.ai/call/${encodeURIComponent(call.vapi_call_id)}/mono-recording`, {
        headers: { Authorization: `Bearer ${env("VAPI_API_KEY")}` }, redirect: "manual",
      });
      const url = r.headers.get("location");
      await r.body?.cancel();
      if (r.status >= 300 && r.status < 400 && url) return json({ ok: true, url });
      return json({ error: `Vapi did not give the recording (HTTP ${r.status})` }, r.status === 404 ? 404 : 502);
    },
  },
  "chat-end": {
    run: async (body, business) => {
      // The administrator ends a chat they took over; the visitor's page sees the ended call over Realtime.
      const { data: call } = await db.from("calls").select("channel,status,outcome").eq("id", body.call_id).single();
      if (call?.channel !== "chat") return json({ error: "Not a chat" }, 400);
      if (call.status !== "ended") {
        const { data: appt } = await db.from("appointments").select("id").eq("call_id", body.call_id).eq("status", "filled").limit(1);
        await db.from("calls").update({
          status: "ended", ended_at: new Date().toISOString(), outcome: call.outcome ?? (appt?.length ? "booked" : null),
        }).eq("id", body.call_id);
        await systemMessage(body.call_id, "The administrator ended the chat");
      }
      return json({ ok: true });
    },
  },
  "phone-line": {
    run: async (body, business) => {
      return json(await switchPhoneLine(business));
    },
  },
  "chat-reply": {
    schema: z.looseObject({ call_id: present(CHAT_REPLY_ERROR), text: present(CHAT_REPLY_ERROR) }),
    run: async (body, business) => {
      await joinChat(body.call_id);
      await db.from("call_messages").insert({ call_id: body.call_id, speaker: "admin", text: String(body.text) });
      const out = await observe(body.call_id).catch((e) => ({ error: (e as Error).message }));
      return json({ ok: true, ...out });
    },
  },
  "reminders": {
    run: async (body, business) => {
      const list = body.business
        ? [business]
        : ["dental", ...((await db.from("businesses").select("id").eq("archived", false)).data || []).map((r: any) => r.id)];
      let sent = 0;
      for (const b of new Set(list)) sent += await sendDueReminders(b);
      return json({ ok: true, sent });
    },
  },
};

/* ---------- HTTP (Hono) ---------- */

const app = new Hono();
app.use("*", cors({ origin: "*", allowHeaders: CORS["Access-Control-Allow-Headers"].split(", "), allowMethods: ["POST", "OPTIONS"] }));

app.post("*", async (c) => {
  const body = await c.req.json<Record<string, any>>();
  const business = normBiz(body.business);
  const who = await whoIs(c.req.raw);
  if (body.action === "whoami") return json(await whoAmI(who));
  if (body.action === "seen") {
    // Any signed-in user: the time for the Activity column of the Users page.
    if (who?.email && !who.service) {
      await db.from("user_accounts").upsert({ email: who.email, last_seen_at: new Date().toISOString() }, { onConflict: "email" });
    }
    return json({ ok: true });
  }
  const name = String(body.action || "");
  await authorize(who, name, body, business);
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;
  if (!action) return json({ error: "Unknown action" }, 400);
  if (!action.schema) return action.run(body, business);
  const checked = action.schema.safeParse(body);
  if (!checked.success) return json({ error: checked.error.issues[0].message }, 400);
  return action.run(checked.data, business);
});

app.onError((e) => {
  const denied = deniedResponse(e);
  if (denied) return denied;
  console.error(e);
  return json({ error: (e as Error).message }, 500);
});

Deno.serve(app.fetch);
