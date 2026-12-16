// deno-lint-ignore-file no-explicit-any
// AI summary of conversations, on demand (quality function, action "summarize"). One LLM call for each conversation;
// the result replaces the older summary in call_summaries.
import { db, env } from "./common.ts";
import { askLlm } from "./observer.ts";

const MAX_CHARS = 24000;
const SPEAKER: Record<string, string> = { admin: "Administrator", ai: "AI assistant", caller: "Customer", system: "System" };

const SYSTEM = `You write a short summary of one conversation between a customer and a business (a phone call or a web chat).
Write 2 or 3 short sentences: what the customer wanted, what the AI assistant or the administrator did, and the result
(booked, a callback task, handed off, no result) with the next step if there is one.
Write in the language of the conversation. Do not invent facts. Do not include the phone number. Return only the text.`;

async function summarizeCall(c: any) {
  const { data: msgs, error } = await db.from("call_messages").select("speaker,text,created_at")
    .eq("call_id", c.id).order("created_at", { ascending: true }).limit(400);
  if (error) throw new Error(error.message);
  let transcript = (msgs || []).map((m: any) => `${SPEAKER[m.speaker] || m.speaker}: ${m.text}`).join("\n");
  if (!transcript.trim()) throw new Error("No messages");
  if (transcript.length > MAX_CHARS) transcript = transcript.slice(0, MAX_CHARS / 2) + "\n…\n" + transcript.slice(-MAX_CHARS / 2);
  const head = `Channel: ${c.channel === "chat" ? "web chat" : "phone call"}. Outcome field: ${c.outcome || "none"}.`;
  const reply = await askLlm([{ role: "system", content: SYSTEM }, { role: "user", content: `${head}\n\n${transcript}` }]);
  const summary = String(reply.content || "").trim();
  if (!summary) throw new Error("Empty answer from the LLM");
  const row = { call_id: c.id, business: c.business, summary, model: env("LLM_MODEL"), created_at: new Date().toISOString() };
  const { error: e2 } = await db.from("call_summaries").upsert(row);
  if (e2) throw new Error(e2.message);
  return row;
}

export async function summarizeCalls(business: string, ids: string[]) {
  const { data: calls, error } = await db.from("calls").select("id,business,channel,outcome").eq("business", business).in("id", ids);
  if (error) throw new Error(error.message);
  const done: any[] = [];
  const failed: { call_id: string; error: string }[] = [];
  const list = calls || [];
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(list.slice(i, i + 4).map((c: any) => summarizeCall(c).then((r) => done.push(r),
      (e) => failed.push({ call_id: c.id, error: (e as Error).message }))));
  }
  return { summaries: done, failed };
}
