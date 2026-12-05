// Router of the self-hosted edge-runtime: /<function>/... runs supabase/functions/<function>.
// Replaces the stock volumes/functions/main/index.ts so that JWT checks follow supabase/config.toml:
// the functions listed in FUNCTIONS_NO_JWT (Twilio/Vapi/Telnyx webhooks) are called without a JWT.
import * as jose from "https://deno.land/x/jose@v4.14.4/index.ts";

const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "";
const VERIFY_JWT = Deno.env.get("VERIFY_JWT") !== "false";
const OPEN = new Set((Deno.env.get("FUNCTIONS_NO_JWT") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
const secret = new TextEncoder().encode(JWT_SECRET);

const reply = (status: number, msg: string) =>
  new Response(JSON.stringify({ msg }), { status, headers: { "Content-Type": "application/json" } });

async function validJwt(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  const [scheme, token] = auth.split(" ");
  if (scheme !== "Bearer" || !token) return false;
  try {
    await jose.jwtVerify(token, secret);
    return true;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  const name = new URL(req.url).pathname.split("/")[1];
  if (!name || name === "main" || name.startsWith("_")) return reply(404, "Function not found");

  if (req.method !== "OPTIONS" && VERIFY_JWT && !OPEN.has(name) && !(await validJwt(req))) {
    return reply(401, "Invalid JWT");
  }

  try {
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath: `/home/deno/functions/${name}`,
      memoryLimitMb: 256,
      workerTimeoutMs: 5 * 60 * 1000,
      noModuleCache: false,
      importMapPath: null,
      envVars: Object.entries(Deno.env.toObject()),
    });
    return await worker.fetch(req);
  } catch (e) {
    console.error(e);
    return reply(500, String(e));
  }
});
