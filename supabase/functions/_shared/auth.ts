// deno-lint-ignore-file no-explicit-any
// Who calls a function and what they may do. The mode comes from platform_settings:
//   PIN mode (oauth_required = false, the default): no sign-in. The ADMIN_PIN secret in x-admin-pin gives all rights;
//     without the ADMIN_PIN secret, all callers get all rights (the demo as before). User sessions are ignored.
//   OAuth mode (oauth_required = true): a desk user sends the Supabase Auth session token in Authorization;
//     the roles are in business_users. With mfa_enabled, a user with user_accounts.mfa_required must have an
//     aal2 session (authenticator app), else the user has no rights.
//   Platform administrator: platform_admins (filled from the SUPERADMIN_EMAILS secret at sign-in).
//   Service caller (pg_cron, scripts, the customer phone page): ADMIN_PIN in x-admin-pin, in both modes,
//   with the rights of a platform administrator.
import { db, json } from "./common.ts";

export type Role = "owner" | "admin";
export type Who = { email: string; platformAdmin: boolean; service: boolean; mfaPending?: boolean };
export type AuthSettings = { public_read: boolean; oauth_required: boolean; mfa_enabled: boolean };

const RANK: Record<Role, number> = { admin: 1, owner: 2 };

export class Denied extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const deniedResponse = (e: unknown) => (e instanceof Denied ? json({ error: e.message }, e.status) : null);

const superadmins = () =>
  (Deno.env.get("SUPERADMIN_EMAILS") || "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

let cached: { at: number; s: AuthSettings } | null = null;
export const dropAuthCache = () => { cached = null; };

// The sign-in toggles (cached 10 s).
export async function authSettings(): Promise<AuthSettings> {
  if (cached && Date.now() - cached.at < 10_000) return cached.s;
  const { data } = await db.from("platform_settings").select("public_read,oauth_required,mfa_enabled").eq("id", 1).maybeSingle();
  const s = { public_read: data?.public_read ?? true, oauth_required: data?.oauth_required ?? false, mfa_enabled: data?.mfa_enabled ?? false };
  cached = { at: Date.now(), s };
  return s;
}

// The "aal" claim of a token that getUser already accepted.
function aalOf(token: string): string {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part + "=".repeat((4 - part.length % 4) % 4))).aal || "";
  } catch { return ""; }
}

const SERVICE: Who = { email: "", platformAdmin: true, service: true };

export async function whoIs(req: Request): Promise<Who | null> {
  const pin = Deno.env.get("ADMIN_PIN");
  if (pin && req.headers.get("x-admin-pin") === pin) return SERVICE;
  const mode = await authSettings();
  if (!mode.oauth_required) return pin ? null : SERVICE;
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);  // the anon key is not a user: error
  const email = data?.user?.email?.toLowerCase();
  if (error || !email) return null;
  let platformAdmin = superadmins().includes(email);
  if (platformAdmin) await db.from("platform_admins").upsert({ email });
  else platformAdmin = Boolean((await db.from("platform_admins").select("email").eq("email", email).maybeSingle()).data);
  let mfaPending = false;
  if (mode.mfa_enabled && aalOf(token) !== "aal2") {
    const { data: acc } = await db.from("user_accounts").select("mfa_required").eq("email", email).maybeSingle();
    mfaPending = Boolean(acc?.mfa_required);
  }
  return { email, platformAdmin, service: false, mfaPending };
}

export async function roleOf(who: Who, business: string): Promise<Role | null> {
  if (who.platformAdmin) return "owner";
  const { data } = await db.from("business_users").select("role").eq("business", business).eq("email", who.email).maybeSingle();
  return (data?.role as Role) ?? null;
}

export function signedIn(who: Who | null): Who {
  if (!who) throw new Denied(401, "Sign in to the desk");
  if (who.mfaPending) throw new Denied(403, "Confirm the sign-in with the code from your authenticator app (2FA)");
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

// The sign-in mode, and the signed-in user with their businesses (the desk shows only these when the data is
// closed to outsiders). pin_mode: the desk asks for the PIN, not for a sign-in.
export async function whoAmI(who: Who | null): Promise<Record<string, any>> {
  const s = await authSettings();
  const base = { public_read: s.public_read || !s.oauth_required, oauth_required: s.oauth_required, mfa_enabled: s.mfa_enabled,
    pin_mode: !s.oauth_required };
  if (!who || who.service) return { ...base, signed_in: false, platform_admin: Boolean(who?.service) };
  const { data } = await db.from("business_users").select("business,role").eq("email", who.email);
  return { ...base, signed_in: true, email: who.email, platform_admin: who.platformAdmin, mfa_pending: Boolean(who.mfaPending),
    businesses: data || [] };
}
