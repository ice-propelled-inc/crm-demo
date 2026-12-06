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
  businesses?: { business: string; role: Role }[];
}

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

/** Read the session (also the one OAuth returns in the URL) and the user's businesses. */
export async function initAuth(changed: () => void) {
  onChange = changed;
  const sb = authClient();
  if (!sb) { useAuth.setState({ ready: true, me: { signed_in: false, public_read: true } }); return; }
  const { data } = await sb.auth.getSession();
  useAuth.setState({ token: data.session?.access_token ?? null });
  try { useAuth.setState({ me: await loadMe() }); } catch (e) {
    console.warn('whoami:', (e as Error).message);
    useAuth.setState({ me: { signed_in: false, public_read: true } });
  }
  useAuth.setState({ ready: true });
  sb.auth.onAuthStateChange((event, session) => {
    const token = session?.access_token ?? null;
    const was = useAuth.getState().token;
    useAuth.setState({ token });
    // A refreshed token changes nothing else; sign-in and sign-out reload the user's businesses.
    if (event === 'TOKEN_REFRESHED' || Boolean(was) === Boolean(token)) return;
    loadMe().then(me => { useAuth.setState({ me }); onChange?.(); }).catch(e => console.warn(e));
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

/** The user's role in a business: platform administrators have every right of an owner. */
export function roleIn(me: Me | null, business: string | undefined): Role | null {
  if (!me?.signed_in || !business) return null;
  if (me.platform_admin) return 'owner';
  return me.businesses?.find(b => b.business === business)?.role ?? null;
}
