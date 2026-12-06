// deno-lint-ignore-file no-explicit-any
// Who calls a function and what they may do.
//   A desk user: the Supabase Auth session token (OAuth sign-in) in Authorization; roles in business_users.
//   Platform administrator: platform_admins (filled from the SUPERADMIN_EMAILS secret at sign-in).
//   Service caller (pg_cron, scripts, the customer phone page): the ADMIN_PIN secret in x-admin-pin,
//   with the rights of a platform administrator.
import { db, json } from "./common.ts";

export type Role = "owner" | "admin";
export type Who = { email: string; platformAdmin: boolean; service: boolean };

const RANK: Record<Role, number> = { admin: 1, owner: 2 };

export class Denied extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const deniedResponse = (e: unknown) => (e instanceof Denied ? json({ error: e.message }, e.status) : null);

const superadmins = () =>
  (Deno.env.get("SUPERADMIN_EMAILS") || "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

export async function whoIs(req: Request): Promise<Who | null> {
  const pin = Deno.env.get("ADMIN_PIN");
  if (pin && req.headers.get("x-admin-pin") === pin) return { email: "", platformAdmin: true, service: true };
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);  // the anon key is not a user: error
  const email = data?.user?.email?.toLowerCase();
  if (error || !email) return null;
  let platformAdmin = superadmins().includes(email);
  if (platformAdmin) await db.from("platform_admins").upsert({ email });
  else platformAdmin = Boolean((await db.from("platform_admins").select("email").eq("email", email).maybeSingle()).data);
  return { email, platformAdmin, service: false };
}

export async function roleOf(who: Who, business: string): Promise<Role | null> {
  if (who.platformAdmin) return "owner";
  const { data } = await db.from("business_users").select("role").eq("business", business).eq("email", who.email).maybeSingle();
  return (data?.role as Role) ?? null;
}

export function signedIn(who: Who | null): Who {
  if (!who) throw new Denied(401, "Sign in to the desk");
  return who;
}

// The user has this role (or a higher one) in the business.
export async function requireRole(who: Who | null, business: string, need: Role): Promise<Who> {
  const w = signedIn(who);
  const role = await roleOf(w, business);
  if (!role) throw new Denied(403, `You have no access to the business "${business}"`);
  if (RANK[role] < RANK[need]) throw new Denied(403, "Only the owner of the business can do this");
  return w;
}

export function requirePlatform(who: Who | null): Who {
  const w = signedIn(who);
  if (!w.platformAdmin) throw new Denied(403, "Only a platform administrator can do this");
  return w;
}

// A user of at least one business (softphone and speech tokens).
export async function requireAnyBusiness(who: Who | null): Promise<Who> {
  const w = signedIn(who);
  if (w.platformAdmin) return w;
  const { data } = await db.from("business_users").select("business").eq("email", w.email).limit(1);
  if (!data?.length) throw new Denied(403, "You have no business on this desk");
  return w;
}

export async function businessOfCall(callId: unknown): Promise<string> {
  const { data } = await db.from("calls").select("business").eq("id", String(callId || "")).maybeSingle();
  if (!data) throw new Denied(404, "Unknown conversation");
  return data.business as string;
}

// Signed-in user and their businesses (the desk shows only these when the data is closed to outsiders).
export async function whoAmI(who: Who | null): Promise<Record<string, any>> {
  const { data: s } = await db.from("platform_settings").select("public_read").eq("id", 1).maybeSingle();
  const publicRead = s?.public_read ?? true;
  if (!who || who.service) return { signed_in: false, public_read: publicRead };
  const { data } = await db.from("business_users").select("business,role").eq("email", who.email);
  return { signed_in: true, email: who.email, platform_admin: who.platformAdmin, public_read: publicRead, businesses: data || [] };
}
