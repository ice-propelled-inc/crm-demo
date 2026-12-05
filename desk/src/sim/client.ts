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
