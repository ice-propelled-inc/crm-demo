// deno-lint-ignore-file no-explicit-any
// Quality scoring of conversations, on demand (POST JSON, owner of the business; see _shared/quality.ts):
//   score { business, call_ids }   score up to 30 conversations: repeats, unanswered questions, abuse, hacking,
//                                  requests for a person, reply delays of calls; the results replace older scores
//   list  { business }             the stored scores of the business (newest 500)
//   summarize { business, call_ids }  AI summary of up to 30 conversations (one LLM call each; replaces older ones)
//   summaries { business }         the stored AI summaries of the business (newest 500)
import { CORS, db, json, normBiz } from "../_shared/common.ts";
import { summarizeCalls } from "../_shared/summary.ts";
import { deniedResponse, requireRole, whoIs } from "../_shared/auth.ts";
import { scoreCalls } from "../_shared/quality.ts";

const MAX = 30;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const body = await req.json();
    const business = normBiz(body.business);
    await requireRole(await whoIs(req), business, "owner");
    switch (body.action) {
      case "score": {
        const ids: string[] = [...new Set<string>((Array.isArray(body.call_ids) ? body.call_ids : []).map(String))];
        if (!ids.length) return json({ error: "Select the conversations" }, 400);
        if (ids.length > MAX) return json({ error: `Select at most ${MAX} conversations` }, 400);
        return json({ ok: true, ...(await scoreCalls(business, ids)) });
      }
      case "summarize": {
        const ids: string[] = [...new Set<string>((Array.isArray(body.call_ids) ? body.call_ids : []).map(String))];
        if (!ids.length) return json({ error: "Select the conversations" }, 400);
        if (ids.length > MAX) return json({ error: `Select at most ${MAX} conversations` }, 400);
        return json({ ok: true, ...(await summarizeCalls(business, ids)) });
      }
      case "summaries": {
        const { data, error } = await db.from("call_summaries").select("call_id,summary,created_at").eq("business", business)
          .order("created_at", { ascending: false }).limit(500);
        if (error) throw new Error(error.message);
        return json({ ok: true, summaries: data || [] });
      }
      case "list": {
        const { data, error } = await db.from("quality_scores").select("*").eq("business", business)
          .order("scored_at", { ascending: false }).limit(500);
        if (error) throw new Error(error.message);
        return json({ ok: true, scores: data || [] });
      }
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    const denied = deniedResponse(e);
    if (denied) return denied;
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
