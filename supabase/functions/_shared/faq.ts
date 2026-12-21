// deno-lint-ignore-file no-explicit-any
// Open questions for the FAQ (table faq_questions): customer questions that the AI assistant did not answer.
//   scanRules(business)      free: checks each finished conversation once for an "I don't know" reply of the AI,
//                            a handoff to the administrator and a question the customer asked again
//   scanLlm(business, days)  on demand: the LLM reads the conversations of the last days and lists the questions
//                            that the knowledge base does not answer
// Duplicates (same text in lower case, letters and digits only) add a hit to the question that is already there.
import { db, loadConfig } from "./common.ts";
import { askLlm } from "./observer.ts";

export type Found = { question: string; call_id?: string | null; source: "rule" | "llm"; reason: string };

export const normQ = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Replies of the AI that show it did not have the answer (English, Russian, French and Mandarin Chinese).
const NO_ANSWER = new RegExp([
  "\\bi (?:don'?t|do not) know\\b", "\\bi'?m not sure\\b", "\\bi am not sure\\b",
  "\\bi (?:don'?t|do not) have (?:that|this|any|the|specific|exact|more) (?:information|info|details|data)",
  "\\bno (?:information|details) (?:about|on)\\b",
  "\\bi (?:can'?t|cannot) (?:answer|tell|say|confirm|provide|share)\\b", "\\bunable to (?:answer|confirm|provide)\\b",
  "\\bcheck with (?:the|our|my)\\b", "\\bask (?:the|our) (?:team|administrator|manager|owner|staff|breeder|doctor|mechanic)\\b",
  "\\bwill (?:get back to you|call you back)\\b",
  "не знаю", "не уверен", "нет (?:такой |этой |точной )?информации", "не могу (?:сказать|ответить|подтвердить)",
  "уточн(?:ю|им|ит)", "свяж(?:ется|утся)", "перезвон",
  "je ne sais pas", "je ne suis pas s[uû]re?", "je n'ai pas (?:cette |d'|l')?information", "pas d'information",
  "je ne peux pas (?:r[ée]pondre|confirmer|dire|vous dire)", "vous rappeler",
  "不知道", "不确定", "没有(?:相关|这方面的|具体的)?信息", "无法(?:回答|确认|提供)", "回电", "联系您",
].join("|"), "i");

// System messages of a handoff to the administrator (chat and voice).
const HANDOFF = /inviting the administrator|transferring|handoff|did not join|no answer in \d+ s/i;
// A request to speak to a person is not a knowledge question.
export const ASK_PERSON = /\b(human|person|operator|administrator|admin|manager|somebody|someone|real person|agent|humain|personne|op[ée]rateur|administrateur|responsable)\b|человек|оператор|администратор|менеджер|人工|真人|客服|管理员|经理/i;

export const words = (s: string) => new Set(normQ(s).split(" ").filter((w) => w.length > 2));
export const similar = (a: Set<string>, b: Set<string>) => {
  if (a.size < 3 || b.size < 3) return false;
  let same = 0;
  for (const w of a) if (b.has(w)) same++;
  return same / (a.size + b.size - same) >= 0.6;
};
// A customer turn that can be a knowledge question: a question word or "?", at least 4 words, not a line check.
const LINE_CHECK = /\b(are you (?:still )?(?:here|there)|can you hear|hear you|hello|wait a (?:sec|second|moment|minute))\b|вы здесь|слышите|vous [êe]tes l[àa]|vous m'entendez|allô|你还在吗|听得到|听见/i;
const Q_WORD = /^(?:what|when|where|why|who|which|how|can|could|do|does|did|is|are|will|would|should|have|has)\b|\b(?:what|when|where|why|which|how much|how many|how long|wonder|wondering|want to know|tell me about)\b|когда|сколько|почему|какой|какая|какие|можно ли|есть ли|как |\b(?:quand|combien|pourquoi|quel|quelle|quels|quelles|comment|est-ce que|où)\b|什么|多少|几点|为什么|怎么|哪|吗|呢/i;
// Chinese has no spaces between words: 8 Han characters count as 5 words.
export const isQuestion = (t: string) => {
  const n = normQ(t).split(" ").filter((w) => /\p{L}/u.test(w)).length;
  const han = (t.match(/\p{Script=Han}/gu) || []).length;
  return (n >= 5 || han >= 8) && !LINE_CHECK.test(t) && (/[?？]/.test(t) || Q_WORD.test(t.trim()));
};
const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300);

// The last customer question before message number i.
function questionBefore(msgs: any[], i: number): string | null {
  for (let j = i - 1, seen = 0; j >= 0 && seen < 2; j--) {
    if (msgs[j].speaker !== "caller") continue;
    seen++;
    if (isQuestion(msgs[j].text)) return msgs[j].text;
  }
  return null;
}

export function rulesFor(callId: string, msgs: any[]): Found[] {
  const out: Found[] = [];
  const add = (q: string | null, reason: string) => {
    if (!q || (ASK_PERSON.test(q) && q.length < 80)) return;
    if (!out.some((f) => normQ(f.question) === normQ(q))) out.push({ question: clip(q), call_id: callId, source: "rule", reason });
  };
  const asked: { text: string; w: Set<string> }[] = [];
  msgs.forEach((m, i) => {
    if (m.speaker === "ai" && NO_ANSWER.test(m.text)) add(questionBefore(msgs, i), "no_answer");
    if (m.speaker === "system" && HANDOFF.test(m.text)) add(questionBefore(msgs, i), "handoff");
    if (m.speaker === "caller" && isQuestion(m.text)) {
      const w = words(m.text);
      const first = asked.find((a) => similar(a.w, w));
      if (first) add(first.text, "repeated");
      else asked.push({ text: m.text, w });
    }
  });
  return out;
}

// Store found questions: skip the ones the FAQ answers, add a hit to a known one, else add an open question.
export async function addQuestions(business: string, found: Found[]): Promise<number> {
  if (!found.length) return 0;
  const { config } = await loadConfig(business);
  const inFaq = new Set((config.knowledge_base?.faq || []).map((f: any) => normQ(String(f.q || ""))));
  const { data: known } = await db.from("faq_questions").select("id,norm,hits,status").eq("business", business);
  const byNorm = new Map((known || []).map((k: any) => [k.norm, k]));
  let added = 0;
  for (const f of found) {
    const norm = normQ(f.question);
    if (!norm || inFaq.has(norm)) continue;
    const old: any = byNorm.get(norm);
    if (old) {
      if (old.status === "open") {
        old.hits++;
        await db.from("faq_questions").update({ hits: old.hits, call_id: f.call_id ?? null, updated_at: new Date().toISOString() }).eq("id", old.id);
      }
      continue;
    }
    const { data, error } = await db.from("faq_questions")
      .insert({ business, question: f.question, norm, call_id: f.call_id ?? null, source: f.source, reason: f.reason })
      .select("id,norm,hits,status").single();
    if (error) { console.warn("faq_questions:", error.message); continue; }
    byNorm.set(norm, data);
    added++;
  }
  return added;
}

// Rule scan of the conversations not checked yet: ended, or with no change for 2 hours (chats stay open).
export async function scanRules(business: string): Promise<number> {
  const idle = new Date(Date.now() - 2 * 3600_000).toISOString();
  const { data: calls } = await db.from("calls").select("id").eq("business", business).is("faq_scanned_at", null)
    .or(`status.eq.ended,started_at.lt.${idle}`).order("started_at").limit(200);
  if (!calls?.length) return 0;
  const ids = calls.map((c: any) => c.id);
  const { data: msgs } = await db.from("call_messages").select("call_id,speaker,text").in("call_id", ids)
    .order("created_at").limit(10000);
  const by = new Map<string, any[]>();
  for (const m of msgs || []) (by.get(m.call_id) || by.set(m.call_id, []).get(m.call_id)!).push(m);
  const found = ids.flatMap((id: string) => rulesFor(id, by.get(id) || []));
  const added = await addQuestions(business, found);
  await db.from("calls").update({ faq_scanned_at: new Date().toISOString() }).in("id", ids);
  return added;
}

const SPEAKER: Record<string, string> = { ai: "AI", caller: "Customer", admin: "Administrator" };
const MAX_CHARS = 60_000;  // about 15 000 tokens: limits the cost of one scan

export async function scanLlm(business: string, days: number) {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const { data: calls } = await db.from("calls").select("id").eq("business", business).gte("started_at", since)
    .order("started_at", { ascending: false }).limit(500);
  const ids = (calls || []).map((c: any) => c.id);
  if (!ids.length) return { scanned: 0, total: 0, added: 0 };
  const { data: msgs } = await db.from("call_messages").select("call_id,speaker,text").in("call_id", ids)
    .neq("speaker", "system").order("created_at").limit(20000);
  const by = new Map<string, any[]>();
  for (const m of msgs || []) (by.get(m.call_id) || by.set(m.call_id, []).get(m.call_id)!).push(m);

  // Newest conversations first, while they fit; only conversations where the customer said something.
  const parts: string[] = [];
  const numbered: string[] = [];
  let size = 0;
  for (const id of ids) {
    const list = by.get(id) || [];
    if (!list.some((m) => m.speaker === "caller")) continue;
    const text = `#${numbered.length + 1}\n` + list.map((m) => `${SPEAKER[m.speaker] || m.speaker}: ${m.text}`).join("\n");
    if (size + text.length > MAX_CHARS) break;
    parts.push(text);
    numbered.push(id);
    size += text.length;
  }
  if (!parts.length) return { scanned: 0, total: ids.length, added: 0 };

  const { config } = await loadConfig(business);
  const { data: open } = await db.from("faq_questions").select("question").eq("business", business).eq("status", "open");
  const system = [
    `You check the conversations of the AI assistant of "${(config.clinic || config.business)?.name || business}".`,
    "Find the questions of the customers that the AI assistant did not answer, answered with doubt, sent to a person,",
    "or answered wrongly, and the questions that the customers asked again. The business owner will write the answers",
    "for the knowledge base. Ignore booking details (names, phones, dates), greetings and requests to speak to a person.",
    "Do not list a question that the knowledge base below answers, or that is in the open list below.",
    "Join questions with the same meaning. Write each question short and general, as a customer asks it,",
    "in the language of the conversation.",
    "Knowledge base:", ...(config.knowledge_base?.faq || []).map((f: any) => `- ${f.q}`),
    "Open list:", ...(open || []).map((q: any) => `- ${q.question}`),
    'Return only JSON: {"questions": [{"question": "...", "conversations": [<number>], "reason": "no_answer|handoff|repeated|wrong"}]}',
  ].join("\n");
  const msg = await askLlm([{ role: "system", content: system }, { role: "user", content: parts.join("\n\n") }]);
  const text: string = msg.content ?? "";
  let list: any[] = [];
  try { list = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)).questions || []; }
  catch { throw new Error("The LLM did not return a valid list"); }
  const found: Found[] = list.filter((q) => typeof q?.question === "string" && q.question.trim()).map((q) => ({
    question: clip(q.question),
    call_id: numbered[(Array.isArray(q.conversations) ? Number(q.conversations[0]) : 0) - 1] ?? null,
    source: "llm" as const,
    reason: ["no_answer", "handoff", "repeated", "wrong"].includes(q.reason) ? q.reason : "no_answer",
  }));
  return { scanned: numbered.length, total: ids.length, added: await addQuestions(business, found) };
}
