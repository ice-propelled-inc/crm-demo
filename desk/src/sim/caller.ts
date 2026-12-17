/*
 * Built-in caller (crm-demo caller.js). Same call flow as a real phone call, without a phone line:
 *   1. Ring the desk (Realtime Broadcast) for admin_ring_timeout_sec.
 *   2. Answered -> WebRTC audio with the desk (UC2).
 *   3. Not answered -> Vapi web call with the business assistant (UC1).
 *   4. The assistant hands over -> stop the Vapi call, ring the desk again (UC3);
 *      not answered in 20 s -> apology, Draft, call back later.
 * The fake-call Edge Function keeps the calls table in the same states as a real call.
 */
import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { CFG, vapiAssistantFor } from '@/config';
import { t, fmtNow } from '@/i18n';
import { useApp } from '@/store/app';
import { sameDevice } from '@/lib/settings';
import { callFn, liveClient } from '@/live/api';
import { FakeCall, openMic, type FakeEvent, type FakePayload } from '@/live/fakecall';
import type { Message } from '@/types';
import { customerClient, loadCall, watchCall } from './client';

const TRANSFER_RING_SEC = 20;

type Phase = 'idle' | 'ringing' | 'admin' | 'ai' | 'transfer-ring' | 'ended';
export type CallerView = 'idle' | 'connecting' | 'ringing' | 'ai' | 'admin' | 'transfer' | 'noAdmin' | 'ended';

interface CallerUi {
  view: CallerView;
  callId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  log: { at: string; text: string }[];
  muted: boolean;
  volume: number;
  speaking: boolean;
  captions: Message[];
  phone: string;
}

export const useCaller = create<CallerUi>()(() => ({
  view: 'idle', callId: null, startedAt: null, endedAt: null, log: [], muted: false, volume: 0, speaking: false,
  captions: [], phone: CFG.callerDefaultPhone || '+1 416 555 0123',
}));

const ui = useCaller.setState;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Vapi = any;

const S = {
  ch: null as RealtimeChannel | null,
  phase: 'idle' as Phase,
  business: 'dental',
  callId: null as string | null,
  mic: null as MediaStream | null,
  pc: null as RTCPeerConnection | null,
  vapi: null as Vapi,
  stateCh: null as RealtimeChannel | null,
  msgCh: null as RealtimeChannel | null,
  timer: null as ReturnType<typeof setTimeout> | null,
  speaking: false,
  lastSpeechEnd: 0,
  transferPending: false,
  vapiSdk: null as Promise<Vapi> | null,
  volT: 0,
};

const config = () => useApp.getState().config!;

function log(text: string) {
  const at = fmtNow().clockSec(new Date());
  ui(s => ({ log: [...s.log, { at, text }] }));
}

const action = (name: string, extra?: Record<string, unknown>) => callFn('fake-call', { action: name, call_id: S.callId, ...extra });
const send = (event: FakeEvent, payload: FakePayload = {}) => FakeCall.send(S.ch, event, { call_id: S.callId!, ...payload });

function ensureChannel() {
  const sb = customerClient();
  if (sb && !S.ch) S.ch = FakeCall.join(sb, onMessage);
  return sb;
}

/* ---------- Ringing the desk ---------- */

function ring(transfer: boolean) {
  S.phase = transfer ? 'transfer-ring' : 'ringing';
  send('ring', { phone: useCaller.getState().phone.trim(), transfer, business: S.business });
  const sec = transfer ? TRANSFER_RING_SEC : config().clinic.admin_ring_timeout_sec;
  S.timer = setTimeout(transfer ? transferFailed : noAdmin, sec * 1000);
  ui({ view: transfer ? 'transfer' : 'ringing' });
  log(transfer ? t('phone.log.ringingAgain', { s: sec }) : t('phone.log.ringing', { s: sec }));
}

async function onMessage(ev: FakeEvent, p: FakePayload) {
  if (!S.callId || p.call_id !== S.callId) return;
  try {
    if (ev === 'accept' && (S.phase === 'ringing' || S.phase === 'transfer-ring')) {
      if (S.timer) clearTimeout(S.timer);
      S.phase = 'admin';
      ui({ view: 'admin' });
      log(t('phone.log.answered'));
      // The microphone was released while the AI assistant had the call: open it again for the desk.
      if (!S.mic) {
        try {
          S.mic = await openMic();
        } catch (e) {
          console.error(e);
          log(t('phone.log.micFail'));
          send('hangup');
          S.phase = 'transfer-ring';
          transferFailed();
          return;
        }
      }
      // Answered on this very screen: one person, one microphone. The desk side speaks; no echo loop.
      const same = sameDevice.deskCallId === S.callId;
      if (same) S.mic.getAudioTracks().forEach(tr => { tr.enabled = false; });
      else S.mic.getAudioTracks().forEach(tr => { tr.enabled = !useCaller.getState().muted; });
      S.pc = FakeCall.peer(S.mic, stream => { if (!same) FakeCall.play('caller', stream); });
      send('offer', { sdp: await FakeCall.offer(S.pc) });
    } else if (ev === 'answer' && S.pc && p.sdp) {
      await S.pc.setRemoteDescription(p.sdp);
    } else if (ev === 'decline') {
      if (S.timer) clearTimeout(S.timer);
      log(t('phone.log.declined'));
      if (S.phase === 'ringing') noAdmin();
      if (S.phase === 'transfer-ring') transferFailed();
    } else if (ev === 'hangup') {
      finish(t('phone.log.adminHangup'));
    }
  } catch (e) {
    console.error(e);
    toast.error((e as Error).message);
  }
}

/* ---------- AI assistant (Vapi web call) ---------- */

async function noAdmin() {
  if (S.phase !== 'ringing') return;
  send('cancel');
  S.phase = 'ai';
  // Vapi opens its own microphone capture. A second open capture of the same microphone can disturb echo
  // cancellation in the browser (the assistant then hears itself and stops), so release ours until a handoff.
  S.mic?.getTracks().forEach(tr => tr.stop());
  S.mic = null;
  log(t('phone.log.noAnswer'));
  ui({ view: 'ai' });
  try {
    // In parallel: the call row switches to the AI while the Vapi web call connects.
    await Promise.all([action('ai'), startVapi()]);
  } catch (e) {
    console.error(e);
    toast.error((e as Error).message);
    finish(t('phone.log.aiStartFail'));
  }
}

// The Vapi SDK loads while the desk rings, so the AI part starts sooner.
// npm package @vapi-ai/web, loaded as a separate chunk.
const loadVapiSdk = () => (S.vapiSdk ||= import('@vapi-ai/web').catch(e => { S.vapiSdk = null; throw e; }));

// The assistant of the business. The list on the desk is read when the page opens: an assistant created later
// (new business, "Reset data") is read from the backend now, and the list keeps it.
async function assistantOf(business: string): Promise<string | undefined> {
  const known = useApp.getState().businesses.find(b => b.id === business)?.vapi_assistant_id;
  if (known) return known;
  try {
    const { data: row, error } = await liveClient().from('businesses').select('vapi_assistant_id').eq('id', business).maybeSingle<{ vapi_assistant_id: string | null }>();
    if (error) throw new Error(error.message);
    if (row?.vapi_assistant_id) {
      useApp.setState(s => ({ businesses: s.businesses.map(b => (b.id === business ? { ...b, vapi_assistant_id: row.vapi_assistant_id } : b)) }));
      return row.vapi_assistant_id;
    }
  } catch (e) { console.warn('Assistant of the business:', (e as Error).message); }
  return vapiAssistantFor(business);
}

async function startVapi() {
  const assistantId = await assistantOf(S.business);
  if (!CFG.vapiPublicKey || !assistantId) throw new Error(t('phone.err.noAssistant', { biz: S.business }));
  const t0 = Date.now();
  const mod = await loadVapiSdk();
  const VapiCtor = mod.default?.default || mod.default;
  const vapi = new VapiCtor(CFG.vapiPublicKey);
  S.vapi = vapi;
  // The log shows when Vapi connects and when the assistant's voice starts, so a silent assistant
  // (text in the transcript, no sound) can be told apart from a Vapi that is not speaking.
  vapi.on('call-start', () => log(t('phone.log.aiConnected', { s: ((Date.now() - t0) / 1000).toFixed(1) })));
  let firstSpeech = true;
  vapi.on('speech-start', () => {
    S.speaking = true;
    ui({ speaking: true });
    if (firstSpeech) { firstSpeech = false; log(t('phone.log.aiSpeaks', { s: ((Date.now() - t0) / 1000).toFixed(1) })); }
  });
  vapi.on('speech-end', () => { S.speaking = false; S.lastSpeechEnd = Date.now(); ui({ speaking: false, volume: 0 }); });
  vapi.on('volume-level', (v: number) => {
    const now = Date.now();
    if (now - S.volT > 90) { S.volT = now; ui({ volume: v }); }
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vapi.on('message', (m: any) => {
    const calls = m.toolCallList || m.toolCalls || [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (m.type === 'transfer-update' || (m.type === 'tool-calls' && calls.some((x: any) => (x.function?.name || x.name) === 'transferCall'))) {
      requestTransfer();
    }
  });
  vapi.on('call-end', () => { if (S.phase === 'ai') finish(t('phone.log.aiEnded')); });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vapi.on('error', (e: any) => { console.error(e); log(t('phone.log.aiError', { e: e?.error?.message || e?.message || 'see console' })); });

  // The assistant reports stage "handoff" with update_call_state just before it says the handoff phrase
  // (the desk's Take over button sets the same stage).
  // (watched with the captions: see watchMessages)

  // metadata.call_id lets vapi-webhook attach the Vapi call to this calls row.
  await vapi.start(assistantId, { metadata: { call_id: S.callId } });
  if (useCaller.getState().muted) vapi.setMuted(true);
}

// Wait until the assistant has finished the handoff phrase, then hand the call over.
async function requestTransfer() {
  if (S.phase !== 'ai' || S.transferPending) return;
  S.transferPending = true;
  log(t('phone.log.handsOver'));
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    if (!S.speaking && (S.lastSpeechEnd > t0 || Date.now() - t0 > 4000)) break;
    await new Promise(r => setTimeout(r, 200));
  }
  await new Promise(r => setTimeout(r, 700));
  if (S.phase !== 'ai') return;
  S.phase = 'transfer-ring';   // before stopping Vapi, so call-end does not end the call
  try {
    await action('transfer');
  } catch (e) {
    console.error(e);
    toast.error((e as Error).message);
  }
  S.vapi?.stop();
  S.vapi = null;
  ui({ volume: 0, speaking: false });
  ring(true);
}

async function transferFailed() {
  if (S.phase !== 'transfer-ring') return;
  send('cancel');
  S.phase = 'ended';
  log(t('phone.log.notPicked'));
  ui({ view: 'noAdmin' });
  let say = config().handoff.admin_no_answer.say;
  try { say = (await action('no-answer')).say || say; } catch (e) { console.error(e); toast.error((e as Error).message); }
  const u = new SpeechSynthesisUtterance(say);
  u.lang = 'en-US';
  u.onend = u.onerror = () => finish(null);
  speechSynthesis.speak(u);
  log(t('phone.log.apology'));
}

/* ---------- Captions: the call's messages from call_messages ---------- */

async function watchMessages(callId: string) {
  const sb = customerClient();
  if (!sb) return;
  const add = (m: Message) => ui(s => (s.captions.some(x => x.id === m.id) ? s : { captions: [...s.captions, m] }));
  // One subscription per call: the captions, and the handoff stage the assistant reports (requestTransfer
  // acts only while the AI is on the call).
  S.msgCh = watchCall(callId, {
    message: add,
    state: st => { if (st?.stage === 'handoff') requestTransfer(); },
  });
  (await loadCall(callId)).messages.forEach(add);
}

/* ---------- Start and end ---------- */

async function finish(reason: string | null) {
  if (S.phase === 'idle') return;
  if (S.timer) clearTimeout(S.timer);
  if (S.callId) {
    if (S.phase === 'ringing' || S.phase === 'transfer-ring') send('cancel');
    if (S.pc) send('hangup');
  }
  const vapi = S.vapi;
  S.vapi = null;
  S.phase = 'idle';
  vapi?.stop();
  FakeCall.close(S.pc, S.mic);
  FakeCall.stopAudio('caller');
  S.pc = null; S.mic = null;
  const sb = customerClient();
  if (sb && S.stateCh) { sb.removeChannel(S.stateCh); S.stateCh = null; }
  if (sb && S.msgCh) { const ch = S.msgCh; S.msgCh = null; setTimeout(() => sb.removeChannel(ch), 4000); }
  if (reason) log(reason);
  const id = S.callId;
  S.callId = null;
  sameDevice.callerCallId = null;
  ui({ view: 'ended', endedAt: Date.now(), volume: 0, speaking: false });
  if (id) await callFn('fake-call', { action: 'end', call_id: id }).catch(e => console.error(e));
}

export const Caller = {
  /** The business the caller calls (the desk's business, or the one picked on the phone screen). */
  setBusiness(id: string) {
    if (S.business !== id && S.phase !== 'idle') finish(null);
    S.business = id;
  },

  busy: () => S.phase !== 'idle',

  async start() {
    const sb = ensureChannel();
    if (!sb) { toast.error(t('phone.err.notConfigured')); return; }
    if (!CFG.enableFakeCall) { toast.error(t('phone.err.noFake')); return; }
    if (S.phase !== 'idle' || !useApp.getState().config) return;
    ui({ log: [], captions: [], view: 'connecting', startedAt: Date.now(), endedAt: null, volume: 0, speaking: false });
    try {
      S.mic = await openMic();
    } catch (e) {
      console.error(e);
      ui({ view: 'idle', startedAt: null });
      toast.error(t('phone.err.mic'));
      return;
    }
    if (useCaller.getState().muted) S.mic.getAudioTracks().forEach(tr => { tr.enabled = false; });
    try {
      S.phase = 'ringing';
      const out = await callFn<{ call_id: string }>('fake-call', { action: 'start', phone: useCaller.getState().phone.trim(), business: S.business });
      S.callId = out.call_id;
      sameDevice.callerCallId = out.call_id;
      ui({ callId: out.call_id });
      S.transferPending = false;
      loadVapiSdk().catch(e => console.error(e));
      watchMessages(out.call_id).catch(e => console.error(e));
      ring(false);
    } catch (e) {
      console.error(e);
      toast.error((e as Error).message);
      finish(t('phone.log.startFail'));
    }
  },

  hangup() { finish(t('phone.log.youHungUp')); },

  toggleMute() {
    const muted = !useCaller.getState().muted;
    ui({ muted });
    if (S.vapi) S.vapi.setMuted(muted);
    if (S.mic && sameDevice.deskCallId !== S.callId) S.mic.getAudioTracks().forEach(tr => { tr.enabled = !muted; });
  },

  reset() { if (S.phase === 'idle') ui({ view: 'idle', log: [], captions: [], callId: null, startedAt: null, endedAt: null }); },

  /** Prepare the signalling channel early, so the first ring reaches the desk at once. */
  warmUp() { ensureChannel(); },
};
