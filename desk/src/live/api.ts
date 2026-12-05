/* Edge Function calls (POST JSON) with the optional admin PIN, as in the original pages. */
import { CFG, functionsBase } from '@/config';
import { askPin, storage } from '@/store/ui';

let pinPending: Promise<string | null> | null = null;

// Several requests may get 401 at once (softphone token, phone line): ask for the PIN once.
function pinOnce() {
  if (!pinPending) pinPending = askPin().finally(() => { pinPending = null; });
  return pinPending;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function callFn<T = any>(name: string, body?: unknown, retried = false): Promise<T> {
  const pin = storage.read('adminPin') || '';
  const r = await fetch(`${functionsBase()}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${CFG.supabaseAnonKey}`,
      apikey: CFG.supabaseAnonKey || '',
      'x-admin-pin': pin,
    },
    body: JSON.stringify(body || {}),
  });
  if (r.status === 401 && !retried) {
    const entered = await pinOnce();
    if (entered) {
      storage.write('adminPin', entered);
      return callFn<T>(name, body, true);
    }
  }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || `${name}: HTTP ${r.status}`);
  return out as T;
}

/** Read a table with the anon key (PostgREST), before the Live engine and its Supabase client start. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function restSelect<T = any>(table: string, query: string): Promise<T[]> {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/${table}?${query}`, {
    headers: { apikey: CFG.supabaseAnonKey || '', Authorization: `Bearer ${CFG.supabaseAnonKey}` },
    cache: 'no-cache',
  });
  if (!r.ok) throw new Error(`${table}: HTTP ${r.status}`);
  return r.json();
}

export function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Cannot load ' + src));
    document.head.appendChild(s);
  });
}
