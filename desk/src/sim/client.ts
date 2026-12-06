/* The customer side (built-in caller and web chat) has its own Supabase client, separate from the desk:
 * Realtime Broadcast does not deliver a message to the client that sent it, so the desk and the caller
 * can only reach each other through two clients, even on the same page. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CFG, isLiveConfigured } from '@/config';

let client: SupabaseClient | null = null;

export function customerClient(): SupabaseClient | null {
  if (!isLiveConfigured()) return null;
  if (!client) {
    client = createClient(CFG.supabaseUrl!, CFG.supabaseAnonKey!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'vm-customer' },
    });
  }
  return client;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/**
 * The customer's own conversation, without sign-in: changes come over the public Broadcast topic "call:<id>"
 * (database triggers), the history from the visitor_call function. Works whether outsiders may read the
 * tables or not: the call id is the key.
 */
export function watchCall(callId: string, on: { message?: (m: Row) => void; call?: (c: Row) => void; state?: (s: Row) => void }) {
  const sb = customerClient()!;
  let ch = sb.channel(`call:${callId}`);
  if (on.message) ch = ch.on('broadcast', { event: 'message' }, p => on.message!(p.payload));
  if (on.call) ch = ch.on('broadcast', { event: 'call' }, p => on.call!(p.payload));
  if (on.state) ch = ch.on('broadcast', { event: 'state' }, p => on.state!(p.payload));
  return ch.subscribe();
}

export async function loadCall(callId: string): Promise<{ call: Row; messages: Row[]; state: Row }> {
  const { data, error } = await customerClient()!.rpc('visitor_call', { c: callId });
  if (error) throw new Error(error.message);
  return { call: data?.call ?? null, messages: data?.messages ?? [], state: data?.state ?? null };
}
