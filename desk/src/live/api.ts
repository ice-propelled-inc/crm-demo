/* Edge Function calls through supabase-js (functions.invoke) with the optional admin PIN, as in the original pages.
 * supabase-js sends the apikey and the bearer token: the user's session, else the anon key. */
import { FunctionsHttpError } from '@supabase/supabase-js';
import { askPin, storage } from '@/store/ui';
import { askLogin, authClient, useAuth } from '@/live/auth';

/** A failed Edge Function call; `status` is the HTTP status when the function answered. */
export class FnError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

let pinPending: Promise<string | null> | null = null;

// Several requests may get 401 at once (softphone token, phone line): ask for the PIN once.
function pinOnce() {
  if (!pinPending) pinPending = askPin().finally(() => { pinPending = null; });
  return pinPending;
}

export function liveClient() {
  const sb = authClient();
  if (!sb) throw new Error('Live mode is not configured (supabaseUrl / supabaseAnonKey in config.js)');
  return sb;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function callFn<T = any>(name: string, body?: unknown, retried = false): Promise<T> {
  // PIN mode: every change needs the admin PIN. OAuth mode: the user's session; only the customer phone page
  // (fake-call, no sign-in) may still send the PIN.
  const { me, token } = useAuth.getState();
  const pinMode = me?.pin_mode !== false;
  const usePin = pinMode || (name === 'fake-call' && !token);
  const pin = usePin ? storage.read('adminPin') || '' : '';
  const { data, error } = await liveClient().functions.invoke<T>(name, {
    body: (body || {}) as Record<string, unknown>,
    headers: pin ? { 'x-admin-pin': pin } : {},
  });
  if (!error) return data as T;
  const res = error instanceof FunctionsHttpError ? (error.context as Response) : null;
  if (res?.status === 401 && usePin && !retried) {
    const entered = await pinOnce();
    if (entered) {
      storage.write('adminPin', entered);
      return callFn<T>(name, body, true);
    }
  } else if (res?.status === 401 && !usePin) {
    askLogin();
  }
  const out = res ? await res.json().catch(() => ({})) : {};
  throw new FnError(out.error || (res ? `${name}: HTTP ${res.status}` : `${name}: ${error.message}`), res?.status);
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
