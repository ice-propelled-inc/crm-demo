// Twilio Voice access token for the admin softphone (identity "admin", incoming calls only).
import { CORS, json } from "../_shared/common.ts";
import { voiceToken } from "../_shared/twilio.ts";
import { deniedResponse, requireAnyBusiness, whoIs } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  // The softphone and speech tokens: users of a business (or the ADMIN_PIN service caller).
  try { await requireAnyBusiness(await whoIs(req)); } catch (e) { const d = deniedResponse(e); if (d) return d; throw e; }
  try {
    return json({ token: voiceToken("admin") });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
