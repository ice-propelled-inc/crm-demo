// deno-lint-ignore-file no-explicit-any
// Administrator actions from the page (POST JSON, admin PIN):
//   settings    { business, operation_mode?, admin_availability?, notifications? }  save the AI assistant settings
//   data        { business, config, schedule }  save business data, rebuild the prompt and push it to Vapi
//   reset-data  { business }                    back to the seed files published with the page (a business added
//                                                 on the desk: back to the data it was created with)
//   history     { business }                    saved versions of business data ("*": the shared harness)
//   restore     { business, id }                save a version from the history again
//   preview     { business, config, schedule, shared? }  the prompts the data would give (nothing is saved)
//   harness-get {}                              the shared agent harness and the defaults in code
//   harness     { harness }                     save the shared harness and push every business to Vapi
//   business-create { id, label, label_ru?, icon?, from, name?, timezone?, currency? }
//                                               add a business: a copy of the data of "from", its own Vapi assistant
//   business-update { business, label?, label_ru?, icon?, archived? }
//   business-delete { business }                delete a business, its data and its Vapi assistant
//   task        { id, status }                  change a task status
//   chat-join   { call_id }                     the administrator takes over a chat
//   takeover    { call_id }                     the administrator takes a call or chat over from the AI
//   chat-end    { call_id }                     the administrator ends a chat
//   recording-upload { call_id, ext }           signed upload URL for the administrator's recording of a fake call
//   recording-saved  { call_id, path }          store the uploaded recording as calls.admin_recording_url
//   phone-line  { business }                    point the Vapi phone line at this business's assistant
//   chat-reply  { call_id, text }               the administrator writes in a chat; the observer updates the live page
//   reminders   { business? }                   send due reminders (call it from pg_cron every 15 minutes)
import { CORS, db, dropConfigCache, env, json, loadConfig, normBiz, pinError, seedConfig, systemMessage } from "../_shared/common.ts";
import { agentPrompt, deleteAssistant, pushToVapi, switchPhoneLine } from "../_shared/prompt.ts";
import { checkHarness, dropHarnessCache, HARNESS_DEFAULTS, harnessFor, mergeHarness, sharedHarness } from "../_shared/harness.ts";
import { observe } from "../_shared/observer.ts";
import { sendDueReminders } from "../_shared/notify.ts";

const MODES = ["copilot", "overflow", "autonomous"];
const AVAILABILITY = ["available", "busy", "offline"];
const TASK_STATUSES = ["pending", "acknowledged", "resolved", "declined"];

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
  return null;
}

// Save business data: the row, a version in the history, then the prompt in Vapi.
async function saveData(business: string, config: any, schedule: any, note: string) {
  const { error } = await db.from("business_data")
    .upsert({ business, config, schedule, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  await db.from("business_data_history").insert({ business, config, schedule, note });
  dropConfigCache(business);
  const fresh = await loadConfig(business);
  return pushToVapi(business, fresh.config, fresh.schedule).catch((e) => `failed: ${(e as Error).message}`);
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
    const account = env("TWILIO_ACCOUNT_SID");
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Calls/${sid}.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${account}:${env("TWILIO_AUTH_TOKEN")}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        Url: `${env("FUNCTIONS_PUBLIC_URL").replace(/\/$/, "")}/twilio-voice?step=takeover&call_id=${callId}`, Method: "POST",
      }),
    });
    if (!r.ok) throw new Error(`Twilio: ${(await r.json().catch(() => ({}))).message || r.status}`);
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
  }
  return { ok: true, vapi };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const denied = pinError(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const business = normBiz(body.business);
    switch (body.action) {
      case "settings": {
        const row: Record<string, any> = { business, updated_at: new Date().toISOString() };
        if (body.operation_mode !== undefined) {
          if (!MODES.includes(body.operation_mode)) return json({ error: "Unknown operation mode" }, 400);
          row.operation_mode = body.operation_mode;
        }
        if (body.admin_availability !== undefined) {
          if (!AVAILABILITY.includes(body.admin_availability)) return json({ error: "Unknown availability" }, 400);
          row.admin_availability = body.admin_availability;
        }
        if (body.notifications !== undefined) row.notifications = body.notifications;
        const { data, error } = await db.from("business_settings").upsert(row).select().single();
        if (error) throw new Error(error.message);
        return json({ ok: true, settings: data });
      }

      case "data": {
        const bad = await checkAll(body.config, body.schedule);
        if (bad) return json({ error: bad }, 400);
        return json({ ok: true, vapi: await saveData(business, body.config, body.schedule, "saved") });
      }

      case "reset-data": {
        // A business added on the desk goes back to the data it was created with; a seed set to its files.
        const { data: first } = await db.from("business_data_history").select("config,schedule")
          .eq("business", business).eq("note", "created").order("created_at").limit(1).maybeSingle();
        if (first) return json({ ok: true, vapi: await saveData(business, first.config, first.schedule, "reset") });
        await db.from("business_data").delete().eq("business", business);
        dropConfigCache(business);
        const { config, schedule } = await seedConfig(business);
        config.clinic = config.clinic || config.business;
        schedule.doctors = schedule.doctors || schedule.resources;
        await db.from("business_data_history").insert({ business, config, schedule, note: "reset" });
        const vapi = await pushToVapi(business, config, schedule).catch((e) => `failed: ${(e as Error).message}`);
        return json({ ok: true, vapi });
      }

      case "history": {
        const who = body.business === "*" ? "*" : business;
        const { data, error } = await db.from("business_data_history").select("id,note,created_at")
          .eq("business", who).order("created_at", { ascending: false }).limit(50);
        if (error) throw new Error(error.message);
        return json({ ok: true, versions: data });
      }

      case "restore": {
        const who = body.business === "*" ? "*" : business;
        const { data: v } = await db.from("business_data_history").select("config,schedule")
          .eq("business", who).eq("id", body.id).maybeSingle();
        if (!v) return json({ error: "Unknown version" }, 400);
        if (who === "*") return json(await saveHarness(v.config, `restored #${body.id}`));
        return json({ ok: true, vapi: await saveData(business, v.config, v.schedule, `restored #${body.id}`) });
      }

      case "preview": {
        // The prompts the draft would give, with the shared harness draft when the desk sends one.
        const bad = await checkAll(body.config, body.schedule, body.shared);
        if (bad) return json({ error: bad }, 400);
        const config = structuredClone(body.config), schedule = structuredClone(body.schedule);
        config.clinic = config.clinic || config.business;
        schedule.doctors = schedule.doctors || schedule.resources;
        const h = await harnessFor(config, body.shared);
        return json({ ok: true, phone: agentPrompt(config, schedule, "phone", h), chat: agentPrompt(config, schedule, "chat", h, "(today)") });
      }

      case "harness-get":
        return json({ ok: true, defaults: HARNESS_DEFAULTS, shared: await sharedHarness() });

      case "harness": {
        if (!body.harness || typeof body.harness !== "object" || Array.isArray(body.harness)) return json({ error: "harness must be an object" }, 400);
        const bad = checkHarness(mergeHarness(HARNESS_DEFAULTS, body.harness));
        if (bad) return json({ error: bad }, 400);
        return json(await saveHarness(body.harness, "saved"));
      }

      case "business-create": {
        const id = String(body.id || "").trim();
        if (!BIZ_ID.test(id)) return json({ error: "The id: 1-32 small Latin letters, digits, - or _" }, 400);
        if (!String(body.label || "").trim()) return json({ error: "The name is required" }, 400);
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
        const vapi = await saveData(id, config, schedule, "created");
        return json({ ok: true, id, vapi });
      }

      case "business-update": {
        const row: Record<string, any> = {};
        for (const k of ["label", "label_ru", "icon"]) if (typeof body[k] === "string") row[k] = body[k].trim() || null;
        if (row.label === null) return json({ error: "The name is required" }, 400);
        if (typeof body.archived === "boolean") row.archived = body.archived;
        const { data, error } = await db.from("businesses").update(row).eq("id", business).select().maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) return json({ error: "Unknown business" }, 400);
        return json({ ok: true, business: data });
      }

      case "business-delete": {
        // "dental" stays: it is the fallback business of the backend.
        if (body.business !== business || business === "dental") return json({ error: "This business cannot be deleted" }, 400);
        const vapi = await deleteAssistant(business).catch((e) => `failed: ${(e as Error).message}`);
        if (vapi.startsWith("failed")) return json({ error: `Vapi: ${vapi}` }, 500);
        for (const t of ["business_data", "business_settings"]) await db.from(t).delete().eq("business", business);
        await db.from("business_data_history").delete().eq("business", business);
        await db.from("businesses").delete().eq("id", business);
        dropConfigCache(business);
        return json({ ok: true, vapi });
      }

      case "task": {
        if (!TASK_STATUSES.includes(body.status)) return json({ error: "Unknown task status" }, 400);
        const { data, error } = await db.from("tasks").update({ status: body.status }).eq("id", body.id).select().single();
        if (error) throw new Error(error.message);
        return json({ ok: true, task: data });
      }

      case "chat-join":
        await joinChat(body.call_id);
        return json({ ok: true });

      case "takeover":
        return json(await takeOver(body.call_id));

      case "recording-upload": {
        // Signed upload URL for the administrator's recording of a fake call (the page uploads the file itself).
        const { data: call } = await db.from("calls").select("id").eq("id", body.call_id).maybeSingle();
        if (!call) return json({ error: "Unknown call" }, 400);
        const ext = body.ext === "m4a" ? "m4a" : "webm";
        const { data, error } = await db.storage.from("recordings").createSignedUploadUrl(`${call.id}/admin-${Date.now()}.${ext}`);
        if (error) throw new Error(error.message);
        return json({ path: data.path, token: data.token });
      }

      case "recording-saved": {
        const path = String(body.path || "");
        if (!body.call_id || !path.startsWith(`${body.call_id}/`)) return json({ error: "Bad recording path" }, 400);
        const url = db.storage.from("recordings").getPublicUrl(path).data.publicUrl;
        const { error } = await db.from("calls").update({ admin_recording_url: url }).eq("id", body.call_id);
        if (error) throw new Error(error.message);
        return json({ ok: true, url });
      }

      case "chat-end": {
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
      }

      case "phone-line":
        return json(await switchPhoneLine(business));

      case "chat-reply": {
        if (!body.call_id || !body.text) return json({ error: "call_id and text are required" }, 400);
        await joinChat(body.call_id);
        await db.from("call_messages").insert({ call_id: body.call_id, speaker: "admin", text: String(body.text) });
        const out = await observe(body.call_id).catch((e) => ({ error: (e as Error).message }));
        return json({ ok: true, ...out });
      }

      case "reminders": {
        const list = body.business
          ? [business]
          : ["dental", ...((await db.from("businesses").select("id").eq("archived", false)).data || []).map((r: any) => r.id)];
        let sent = 0;
        for (const b of new Set(list)) sent += await sendDueReminders(b);
        return json({ ok: true, sent });
      }
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
