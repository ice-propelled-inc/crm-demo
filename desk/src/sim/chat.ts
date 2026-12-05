/*
 * Web chat of a visitor (crm-demo chat.js). The chat Edge Function stores the messages and lets the AI reply when it
 * leads; the administrator replies from the desk. The visitor reads the messages over Realtime.
 * Who replies first follows the operation mode: while the administrator is Available (Overflow, Copilot) the chat
 * waits chat_timeout_sec, then asks the function to let the AI take over. A handoff waits the same time.
 */
import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { t } from '@/i18n';
import { callFn } from '@/live/api';
import type { Message } from '@/types';
import { customerClient } from './client';

export type ChatMode = 'ringing' | 'ai' | 'admin' | 'transferring' | 'ended' | null;

interface ChatUi { callId: string | null; mode: ChatMode; messages: Message[]; busy: boolean }

export const useChat = create<ChatUi>()(() => ({ callId: null, mode: null, messages: [], busy: false }));
const ui = useChat.setState;

const S = {
  business: 'dental',
  ch: null as RealtimeChannel | null,
  wait: 30,
  timer: null as ReturnType<typeof setTimeout> | null,
};

const fn = <T = { mode?: ChatMode }>(body: Record<string, unknown>) => callFn<T>('chat', { call_id: useChat.getState().callId, ...body });

function addMessage(m: Message) {
  ui(s => (m.id != null && s.messages.some(x => x.id === m.id) ? s : { messages: [...s.messages, m] }));
}

function setMode(mode?: ChatMode) {
  if (!mode || mode === useChat.getState().mode) return;
  ui({ mode });
  if (S.timer) clearTimeout(S.timer);
  // Nobody replied in time: the function lets the AI take over, or turns a failed handoff into a callback task.
  if (mode === 'ringing' || mode === 'transferring') {
    S.timer = setTimeout(() => fn({ action: 'timeout' }).then(o => setMode(o.mode)).catch(e => toast.error(e.message)), S.wait * 1000);
  }
}

async function start() {
  const sb = customerClient();
  if (!sb) throw new Error(t('phone.err.notConfigured'));
  const out = await callFn<{ call_id: string; mode: ChatMode; wait_sec?: number }>('chat', { action: 'start', business: S.business });
  ui({ callId: out.call_id });
  S.wait = out.wait_sec || 30;
  S.ch = sb.channel(`chat-${out.call_id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_messages', filter: `call_id=eq.${out.call_id}` },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (p: any) => p.new && addMessage(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${out.call_id}` },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (p: any) => p.new && setMode(p.new.status === 'ended' ? 'ended' : p.new.mode))
    .subscribe();
  // Messages written before the subscription was ready (the AI greeting).
  const { data } = await sb.from('call_messages').select('*').eq('call_id', out.call_id).order('created_at');
  (data || []).forEach(addMessage);
  setMode(out.mode);
}

export const WebChat = {
  setBusiness(id: string) {
    if (S.business !== id) { this.reset(); S.business = id; }
  },

  async send(text: string) {
    const s = useChat.getState();
    text = text.trim();
    if (!text || s.busy || s.mode === 'ended') return false;
    ui({ busy: true });
    try {
      if (!useChat.getState().callId) await start();
      await fn({ action: 'message', text });
      return true;
    } catch (e) {
      console.error(e);
      toast.error((e as Error).message);
      return false;
    } finally {
      ui({ busy: false });
    }
  },

  async end() {
    if (!useChat.getState().callId) return;
    try { await fn({ action: 'end' }); setMode('ended'); } catch (e) { toast.error((e as Error).message); }
  },

  /** Start over with a new conversation. */
  reset() {
    if (S.timer) clearTimeout(S.timer);
    const sb = customerClient();
    if (sb && S.ch) sb.removeChannel(S.ch);
    S.ch = null;
    ui({ callId: null, mode: null, messages: [], busy: false });
  },
};
