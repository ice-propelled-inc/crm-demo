/* Desk users: OAuth sign-in through Supabase Auth, the user's businesses and roles (admin function "whoami").
 * One Supabase client with the session serves the desk: its REST and Realtime requests carry the user's token,
 * so the read rules (RLS) of the database see who reads. */
import { create } from 'zustand';
import { createClient, type Provider, type SupabaseClient } from '@supabase/supabase-js';
import { CFG, functionsBase, isLiveConfigured } from '@/config';

export type Role = 'owner' | 'admin';
export interface Me {
  signed_in: boolean;
  email?: string;
  platform_admin?: boolean;
  public_read: boolean;
  /** PIN mode (sign-in is not mandatory): no sign-in, changes need the admin PIN. */
  pin_mode?: boolean;
  oauth_required?: boolean;
  mfa_enabled?: boolean;
  /** Signed in, but the session must still be confirmed with the authenticator app (2FA). */
  mfa_pending?: boolean;
  businesses?: { business: string; role: Role }[];
}

// The backend before the sign-in toggles, or no answer: PIN mode, as the desk was before the users.
const PIN_MODE: Me = { signed_in: false, public_read: true, pin_mode: true };

interface AuthState {
  ready: boolean;
  token: string | null;
  me: Me | null;
  loginOpen: boolean;
}

export const useAuth = create<AuthState>()(() => ({ ready: false, token: null, me: null, loginOpen: false }));

let client: SupabaseClient | null = null;

export function authClient(): SupabaseClient | null {
  if (!isLiveConfigured()) return null;
  if (!client) {
    client = createClient(CFG.supabaseUrl!, CFG.supabaseAnonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'vm-auth' },
    });
  }
  return client;
}

/** The bearer token for Edge Functions and REST: the user's session, else the anon key. */
export const bearer = () => useAuth.getState().token || CFG.supabaseAnonKey || '';

async function loadMe(): Promise<Me> {
  const r = await fetch(`${functionsBase()}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseAnonKey || '', Authorization: `Bearer ${bearer()}` },
    body: JSON.stringify({ action: 'whoami' }),
  });
  const me = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(me.error || `whoami: HTTP ${r.status}`);
  return me as Me;
}

let onChange: (() => void) | null = null;

/** Activity column of the Users page: tell the backend that the signed-in user uses the desk (at start, then every 5 min). */
function seen() {
  const { token, me } = useAuth.getState();
  if (!token || !me?.signed_in || document.visibilityState !== 'visible') return;
  fetch(`${functionsBase()}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseAnonKey || '', Authorization: `Bearer ${bearer()}` },
    body: JSON.stringify({ action: 'seen' }),
  }).catch(() => {});
}
let seenTimer: ReturnType<typeof setInterval> | null = null;
function startSeen() {
  seen();
  if (!seenTimer) seenTimer = setInterval(seen, 5 * 60_000);
}

/** Read the session (also the one OAuth returns in the URL) and the user's businesses. */
export async function initAuth(changed: () => void) {
  onChange = changed;
  const sb = authClient();
  if (!sb) { useAuth.setState({ ready: true, me: PIN_MODE }); return; }
  const { data } = await sb.auth.getSession();
  useAuth.setState({ token: data.session?.access_token ?? null });
  try {
    const me = await loadMe();
    useAuth.setState({ me: me.pin_mode === undefined ? { ...me, pin_mode: true } : me });
  } catch (e) {
    console.warn('whoami:', (e as Error).message);
    useAuth.setState({ me: PIN_MODE });
  }
  useAuth.setState({ ready: true });
  startSeen();
  sb.auth.onAuthStateChange((event, session) => {
    const token = session?.access_token ?? null;
    const was = useAuth.getState().token;
    useAuth.setState({ token });
    // A refreshed token changes nothing else; sign-in, sign-out and the 2FA confirmation reload the user's businesses.
    if (event !== 'MFA_CHALLENGE_VERIFIED' && (event === 'TOKEN_REFRESHED' || Boolean(was) === Boolean(token))) return;
    loadMe().then(me => { useAuth.setState({ me }); onChange?.(); seen(); }).catch(e => console.warn(e));
  });
}

export async function refreshMe() {
  try { useAuth.setState({ me: await loadMe() }); } catch (e) { console.warn(e); }
}

export const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'azure', label: 'Microsoft' },
  { id: 'facebook', label: 'Facebook' },
];

export const enabledProviders = () => {
  const want = CFG.authProviders;
  return want?.length ? PROVIDERS.filter(p => want.includes(p.id)) : PROVIDERS;
};

export async function signIn(provider: Provider) {
  const sb = authClient();
  if (!sb) return;
  // Back to this page (business and view kept). The address must be in the Supabase Auth redirect URLs.
  const { error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo: location.href, scopes: provider === 'azure' ? 'email' : undefined },
  });
  if (error) throw error;
}

export async function signOut() {
  await authClient()?.auth.signOut();
}

export const askLogin = () => useAuth.setState({ loginOpen: true });

/** The user's role in a business: platform administrators have every right of an owner. In PIN mode the desk
 *  shows everything as for an owner; the backend asks for the PIN on each change. */
export function roleIn(me: Me | null, business: string | undefined): Role | null {
  if (me?.pin_mode) return 'owner';
  if (!me?.signed_in || me.mfa_pending || !business) return null;
  if (me.platform_admin) return 'owner';
  return me.businesses?.find(b => b.business === business)?.role ?? null;
}

/* ---------- 2FA (authenticator app, TOTP) ---------- */

/** The confirmed authenticator of the user, or null (the user must add one first). */
export async function mfaFactor(): Promise<string | null> {
  const sb = authClient();
  if (!sb) return null;
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp.find(f => f.status === 'verified')?.id ?? null;
}

/** Start adding an authenticator: a QR code and the secret for the app. Unconfirmed earlier tries are removed. */
export async function mfaEnroll(): Promise<{ id: string; qr: string; secret: string }> {
  const sb = authClient()!;
  const { data: list } = await sb.auth.mfa.listFactors();
  for (const f of list?.all || []) {
    if (f.factor_type === 'totp' && f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Desk ${new Date().toISOString().slice(0, 16)}` });
  if (error) throw error;
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Confirm the code: the session becomes aal2, then the user's businesses load again. */
export async function mfaVerify(factorId: string, code: string) {
  const sb = authClient()!;
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s+/g, '') });
  if (error) throw error;
  const { data } = await sb.auth.getSession();
  useAuth.setState({ token: data.session?.access_token ?? null });
  await refreshMe();
  onChange?.();
}
