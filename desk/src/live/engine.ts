/*
 * Live mode of the desk: Supabase tables over Realtime, the admin softphone (Twilio or Telnyx), Deepgram
 * transcription of the administrator's calls, recordings and the built-in caller (fake call) — the same backend
 * contract as crm-demo/docs/crm-demo-local/app.js.
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { authClient, roleIn, useAuth } from '@/live/auth';
import { toast } from 'sonner';
import { CFG, isLiveConfigured } from '@/config';
import { Store, useApp, canHandOff, firstResponder } from '@/store/app';
import { t } from '@/i18n';
import { label } from '@/lib/labels';
import { normalizeData } from '@/lib/schedule';
import { clone, defaultSettings, sameDevice } from '@/lib/settings';
import { navigate } from '@/lib/router';
import { useUi } from '@/store/ui';
import type { AgentConfig, Call, CallState, Schedule, Settings, StatusBadge } from '@/types';
import { callFn, loadScript } from './api';
import { FakeCall, openMic, type FakeEvent, type FakePayload } from './fakecall';
import { businessLanguages, sttLanguage } from '@/lib/languages';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Window { TelnyxWebRTC?: any }
}

const get = useApp.getState;
const setLiveStatus = (s: StatusBadge | null) => useApp.setState({ liveStatus: s });

interface Recorder { stop: () => Promise<Blob> }
interface FakeAnswered { callId: string; mic: MediaStream; pc: RTCPeerConnection | null; rec?: Recorder; same: boolean }
interface Stt { ws: WebSocket; ctx: AudioContext; keep: ReturnType<typeof setInterval> }
type SoftphoneHandle = { destroy: () => void };

/* ---------- Softphones ---------- */

// Twilio: incoming calls carry call_id / transfer parameters.
// Telnyx: the SDK registers as the SIP user of a credential connection; the call has no custom parameters,
// so the desk takes the call id from the newest ringing / transferring row of the calls table.
const Softphones: Record<'twilio' | 'telnyx', { init: (live: typeof Live) => Promise<SoftphoneHandle> }> = {
  twilio: {
    async init(live) {
      // npm package @twilio/voice-sdk, loaded as a separate chunk only when the softphone starts.
      const { Device, Call } = await import('@twilio/voice-sdk');
      const { token } = await callFn<{ token: string }>('twilio-token', { identity: 'admin' });
      const device = new Device(token, { codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU] });
      device.on('incoming', (call: InstanceType<typeof Call>) => {
        const callId = call.customParameters.get('call_id');
        const transfer = call.customParameters.get('transfer') === '1';
        live.ringing(call.parameters.From, callId, transfer, () => {
          call.on('accept', () => {
            const mic = call.getLocalStream();   // set when the call is accepted
            if (!mic || !callId) return;
            live.startTranscription(mic, call.getRemoteStream() ?? null, callId)
              .catch((e: Error) => { console.error(e); toast.error(t('toast.transcription', { e: e.message })); });
          });
          call.accept();
        }, () => call.reject());
        const clear = () => Store.setIncoming(null);
        call.on('cancel', clear);   // timeout: Twilio routes the call to the AI assistant
        call.on('disconnect', () => { clear(); live.stopTranscription(); });
      });
      device.on('tokenWillExpire', async () => device.updateToken((await callFn<{ token: string }>('twilio-token', { identity: 'admin' })).token));
      device.on('error', (e: Error) => toast.error(t('toast.softphoneError', { e: e.message })));
      await device.register();
      return { destroy: () => device.destroy() };
    },
  },
  telnyx: {
    async init(live) {
      if (!window.TelnyxWebRTC?.TelnyxRTC) await loadScript('https://unpkg.com/@telnyx/webrtc@2.27.10/lib/bundle.js');
      if (!document.getElementById('remoteAudio')) document.body.insertAdjacentHTML('beforeend', '<audio id="remoteAudio" autoplay></audio>');
      const { token } = await callFn<{ token: string }>('telnyx-token', {});
      const client = new window.TelnyxWebRTC.TelnyxRTC({ login_token: token });
      client.remoteElement = 'remoteAudio';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let active: { call: any; callId?: string } | null = null;
      const clear = () => Store.setIncoming(null);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      client.on('telnyx.error', (e: any) => toast.error(t('toast.softphoneError', { e: e?.error?.message || e?.message || 'unknown' })));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      client.on('telnyx.notification', (n: any) => {
        if (n.type !== 'callUpdate') return;
        const call = n.call;
        const cur = active as { call: unknown; callId?: string } | null;
        if (call.state === 'ringing' && call.direction === 'inbound') {
          const row = Object.values(get().calls)
            .filter(c => c.status !== 'ended' && c.channel !== 'chat' && (c.mode === 'ringing' || c.mode === 'transferring'))
            .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
          live.ringing(call.options.remoteCallerNumber || row?.phone, row?.id, row?.mode === 'transferring',
            () => { active = { call, callId: row?.id }; call.answer(); }, () => call.hangup());
        } else if (call.state === 'active' && cur && cur.call === call && !live.stt) {
          live.startTranscription(call.localStream, call.remoteStream, cur.callId!)
            .catch((e: Error) => { console.error(e); toast.error(t('toast.transcription', { e: e.message })); });
        } else if (call.state === 'hangup' || call.state === 'destroy') {
          // Timeout: TeXML routes the call to the AI assistant. Or the call ended.
          if (cur?.call === call) { active = null; live.stopTranscription(); }
          clear();
        }
      });
      client.connect();
      return { destroy: () => client.disconnect() };
    },
  },
};

/* ---------- Recording of a browser-to-browser call ---------- */

// Record both voices (administrator's microphone + caller) into one audio file.
function startRecording(local: MediaStream, remote: MediaStream | null): Recorder {
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  ctx.createMediaStreamSource(local).connect(dest);
  if (remote) ctx.createMediaStreamSource(remote).connect(dest);
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(x => MediaRecorder.isTypeSupported(x));
  const rec = new MediaRecorder(dest.stream, mimeType ? { mimeType } : {});
  const chunks: Blob[] = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  rec.start(1000);
  return {
    stop: () => new Promise(resolve => {
      const finish = () => { ctx.close().catch(() => {}); resolve(new Blob(chunks, { type: rec.mimeType || mimeType || 'audio/webm' })); };
      if (rec.state === 'inactive') finish(); else { rec.onstop = finish; rec.stop(); }
    }),
  };
}

/* ---------- Live ---------- */

export const Live = {
  sb: null as SupabaseClient | null,
  channel: null as RealtimeChannel | null,
  device: null as SoftphoneHandle | null,
  stt: null as Stt | null,
  fake: null as RealtimeChannel | null,
  fakeRing: null as string | null,
  fakeCall: null as FakeAnswered | null,
  takeover: null as string | null,
  gen: 0,
  // Settings as the backend has them (initial load, realtime, save answers) and the time of that row. The desk
  // keeps the value the user clicked for the keys in settingsBusy (a save is waiting or running).
  savedSettings: null as Settings | null,
  savedAt: '' as string,
  settingsBusy: new Set<keyof Settings>(),

  biz: () => get().business?.id || 'dental',
  running() { return Boolean(this.sb); },

  async start() {
    if (!isLiveConfigured()) { setLiveStatus({ text: 'status.notConfigured', tone: 'amber' }); return; }
    const gen = ++this.gen;
    // The client with the user's session: the read rules of the database see who reads.
    this.sb = authClient();
    setLiveStatus({ text: 'status.connecting', tone: 'amber' });
    try {
      await this.loadInitial();
      if (gen !== this.gen) return;
      this.subscribe(gen);
    } catch (e) {
      if (gen !== this.gen) return;
      console.error(e);
      setLiveStatus({ text: 'status.error', tone: 'red', detail: (e as Error).message });
      toast.error((e as Error).message);
      return;
    }
    if (CFG.enableFakeCall) {
      this.fake = FakeCall.join(this.sb!, (ev, p) => this.onFake(ev, p).catch(e => { console.error(e); toast.error(t('toast.fakeCall', { e: e.message })); }));
    }
    // The softphone and the phone line are for the users of the business.
    const member = Boolean(roleIn(useAuth.getState().me, this.biz()));
    if (CFG.enableSoftphone && member) {
      useApp.setState({ softphone: 'connecting' });
      Softphones[CFG.softphone || 'twilio'].init(this)
        .then(d => {
          if (gen !== this.gen) { d.destroy(); return; }
          this.device = d;
          useApp.setState({ softphone: 'ready' });
        })
        .catch(e => {
          if (gen !== this.gen) return;
          console.error(e);
          useApp.setState({ softphone: 'error' });
          toast.error(t('toast.softphoneError', { e: e.message }));
        });
    }
    if (CFG.syncPhoneLine !== false && member) this.syncPhoneLine();
  },

  async stop() {
    this.gen++;
    this.stopTranscription();
    if (this.device) { this.device.destroy(); this.device = null; }
    this.endFake();
    const sb = this.sb;
    if (sb && this.fake) await sb.removeChannel(this.fake);
    if (sb && this.channel) await sb.removeChannel(this.channel);
    this.fake = null; this.channel = null; this.sb = null; this.fakeRing = null; this.takeover = null;
    useApp.setState({ liveStatus: null, lineStatus: null, softphone: 'off' });
  },

  // The Vapi phone line answers as the business opened on the desk: the admin function points the
  // Vapi SIP number at this business's assistant. The badge shows the result.
  lineSyncing: false,
  async syncPhoneLine() {
    if (this.lineSyncing) return;   // a second click while the line switches sends nothing
    this.lineSyncing = true;
    try { await this.syncPhoneLineOnce(); } finally { this.lineSyncing = false; }
  },

  async syncPhoneLineOnce() {
    const gen = this.gen;
    const name = get().config?.clinic.name || this.biz();
    const show = (s: StatusBadge) => { if (gen === this.gen) useApp.setState({ lineStatus: s }); };
    show({ text: 'line.switching', tone: 'amber', hint: 'line.switchingHint' });
    try {
      const out = await callFn<{ ok: boolean; changed?: boolean; message?: string }>('admin', { action: 'phone-line', business: this.biz() });
      if (!out.ok) { show({ text: 'line.fail', tone: 'red', detail: out.message }); return; }
      show({ text: 'line.ok', vars: { name }, tone: 'green', detail: out.message });
      if (out.changed && gen === this.gen) toast.success(t('line.switched', { name }));
    } catch (e) {
      console.error(e);
      show({ text: 'line.error', tone: 'red', detail: (e as Error).message });
    }
  },

  async loadInitial() {
    const sb = this.sb!;
    const biz = this.biz();
    const [data, settings, calls, states, appts, tasks, notes] = await Promise.all([
      sb.from('business_data').select('*').eq('business', biz).maybeSingle(),
      sb.from('business_settings').select('*').eq('business', biz).maybeSingle(),
      sb.from('calls').select('*').eq('business', biz).order('started_at', { ascending: false }).limit(50),
      sb.from('call_state').select('*, calls!inner(business)').eq('calls.business', biz),
      sb.from('appointments').select('*').eq('business', biz).order('start'),
      sb.from('tasks').select('*').eq('business', biz).order('created_at', { ascending: false }).limit(200),
      sb.from('notifications').select('*').eq('business', biz).order('created_at', { ascending: false }).limit(100),
    ]);
    for (const r of [data, settings, calls, states, appts, tasks, notes]) if (r.error) throw new Error(r.error.message);
    this.applyData(data.data);
    this.savedAt = '';
    this.applySettings(settings.data);
    (states.data || []).forEach((s: Record<string, unknown>) => delete s.calls);
    (calls.data as Call[]).forEach(c => Store.upsertCall(c));
    (states.data as CallState[]).forEach(s => Store.setState(s));
    (appts.data || []).forEach(a => Store.upsertAppointment(a));
    (tasks.data || []).forEach(tk => Store.upsertTask(tk));
    [...(notes.data || [])].reverse().forEach(n => Store.addNotification(n));
    const ids = (calls.data as Call[]).map(c => c.id);
    if (ids.length) {
      const msgs = await sb.from('call_messages').select('*').in('call_id', ids).order('created_at');
      if (msgs.error) throw new Error(msgs.error.message);
      Store.addMessages(msgs.data || []);
    }
  },

  // Business data edited on the desk lives in business_data; without a row, the seed files are used.
  applyData(row: { config: AgentConfig; schedule: Schedule } | null) {
    const seed = get().seed;
    if (!seed) return;
    const src = row?.config ? { config: clone(row.config), schedule: clone(row.schedule) } : clone(seed);
    const { config, schedule } = normalizeData(src.config, src.schedule);
    useApp.setState({ config, schedule });
  },

  applySettings(row: (Partial<Settings> & { updated_at?: string }) | null) {
    const config = get().config;
    if (!config) return;
    // Realtime sends every save: an echo older than the row the desk already has is ignored (quick clicks).
    if (row?.updated_at && this.savedAt && row.updated_at < this.savedAt) return;
    const d = defaultSettings(config);
    if (row) {
      if (row.operation_mode) d.operation_mode = row.operation_mode;
      if (row.admin_availability) d.admin_availability = row.admin_availability;
      const n = row.notifications || ({} as Settings['notifications']);
      d.notifications = { ...d.notifications, ...n, events: { ...d.notifications.events, ...(n.events || {}) } };
    }
    this.savedSettings = clone(d);
    if (row?.updated_at) this.savedAt = row.updated_at;
    const shown = get().settings;
    if (shown) for (const k of this.settingsBusy) (d as unknown as Record<string, unknown>)[k] = shown[k];
    useApp.setState({ settings: d });
  },

  subscribe(gen: number) {
    // Business rows are filtered by business; messages and states only for conversations shown on the desk.
    const biz = `business=eq.${this.biz()}`;
    const mine = (callId: string) => Boolean(get().calls[callId]);
    const sb = this.sb!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type P = { eventType: string; new: any };
    const pg = (table: string, event: '*' | 'INSERT', filter?: string) =>
      ({ event, schema: 'public', table, ...(filter ? { filter } : {}) }) as const;
    this.channel = sb.channel('call-desk')
      .on('postgres_changes', pg('calls', '*', biz), (p: P) => p.new && Store.upsertCall(p.new, { announce: p.eventType === 'INSERT' }))
      .on('postgres_changes', pg('call_messages', 'INSERT'), (p: P) => p.new && mine(p.new.call_id) && Store.addMessage(p.new))
      .on('postgres_changes', pg('call_state', '*'), (p: P) => p.new && mine(p.new.call_id) && Store.setState(p.new))
      .on('postgres_changes', pg('appointments', '*', biz), (p: P) => p.new && Store.upsertAppointment(p.new))
      .on('postgres_changes', pg('tasks', '*', biz), (p: P) => p.new && Store.upsertTask(p.new))
      .on('postgres_changes', pg('notifications', 'INSERT', biz), (p: P) => p.new && Store.addNotification(p.new))
      .on('postgres_changes', pg('business_settings', '*', biz), (p: P) => p.new && this.applySettings(p.new))
      .on('postgres_changes', pg('business_data', '*', biz), (p: P) => { if (p.new && !get().dataDirty) this.applyData(p.new); })
      .subscribe(status => {
        if (gen !== this.gen) return;
        setLiveStatus(status === 'SUBSCRIBED'
          ? { text: 'status.live', tone: 'green' }
          : { text: status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ? 'status.error' : 'status.connecting', tone: 'amber', detail: status });
      });
  },

  // A call rings the softphone (or the built-in caller rings the desk).
  ringing(phone: string | null | undefined, callId: string | null | undefined, transfer: boolean, accept: () => void, decline: () => void) {
    const config = get().config!;
    const settings = get().settings!;
    const answer = () => {
      accept();
      Store.setIncoming(null);
      if (callId) useApp.setState({ activeCallId: callId });
      navigate('live');
    };
    Store.setIncoming({
      phone, callId, transfer,
      label: transfer ? t('inc.handoff') : t('inc.call'),
      ringUntil: transfer ? null : Date.now() + config.clinic.admin_ring_timeout_sec * 1000,
      timeoutText: settings.operation_mode === 'copilot' ? t('inc.aiTakesMessage') : t('inc.aiAnswers'),
      canAnswer: true,
      sameDevice: Boolean(callId && sameDevice.callerCallId === callId),
      onAnswer: answer,
      onDecline: () => { decline(); Store.setIncoming(null); },
    });
    // The administrator pressed Take over: answer the ring at once.
    if (transfer && callId && callId === this.takeover) {
      this.takeover = null;
      answer();
    }
  },

  async startTranscription(localStream: MediaStream, remoteStream: MediaStream | null, callId: string) {
    const { key, scheme } = await callFn<{ key: string; scheme?: string }>('deepgram-token', {});
    const config = get().config!;
    const stt = config.speech_to_text || { model: 'nova-3', keyterms: [] };
    const params = new URLSearchParams({
      model: stt.model, language: sttLanguage(businessLanguages(config)), encoding: 'linear16', sample_rate: '16000',
      channels: '2', multichannel: 'true', smart_format: 'true', punctuate: 'true',
    });
    (stt.keyterms || []).forEach(k => params.append('keyterm', k));
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, [scheme || 'token', key]);

    const ctx = new AudioContext({ sampleRate: 16000 });
    const merger = ctx.createChannelMerger(2);
    ctx.createMediaStreamSource(localStream).connect(merger, 0, 0);                  // channel 0: administrator
    if (remoteStream) ctx.createMediaStreamSource(remoteStream).connect(merger, 0, 1); // channel 1: caller
    const proc = ctx.createScriptProcessor(4096, 2, 2);
    merger.connect(proc);
    proc.connect(ctx.destination); // output stays silent; needed to keep the processor running
    proc.onaudioprocess = e => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1);
      const out = new Int16Array(l.length * 2);
      for (let i = 0; i < l.length; i++) {
        out[2 * i] = Math.max(-1, Math.min(1, l[i])) * 0x7fff;
        out[2 * i + 1] = Math.max(-1, Math.min(1, r[i])) * 0x7fff;
      }
      ws.send(out.buffer);
    };
    ws.onmessage = ev => {
      const d = JSON.parse(ev.data);
      if (d.type !== 'Results' || !d.is_final) return;
      const text = d.channel?.alternatives?.[0]?.transcript;
      if (!text) return;
      const speaker = d.channel_index?.[0] === 0 ? 'admin' : 'caller';
      // The observe function stores the message, the call state and the suggestions; Realtime brings them back.
      callFn('observe', { call_id: callId, speaker, text }).catch(e => console.error(e));
    };
    const keep = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: 'KeepAlive' })), 8000);
    this.stt = { ws, ctx, keep };
  },

  stopTranscription() {
    if (!this.stt) return;
    const { ws, ctx, keep } = this.stt;
    clearInterval(keep);
    try { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'CloseStream' })); ws.close(); } catch { /* ignore */ }
    ctx.close().catch(() => {});
    this.stt = null;
  },

  /* Built-in caller (fake call). The caller always rings the desk; the desk declines at once when the
     operation mode lets the AI answer first or no handoff is possible. */
  async onFake(ev: FakeEvent, p: FakePayload) {
    const callId = p.call_id;
    if (!callId) return;
    const fake = (event: FakeEvent, payload: FakePayload = {}) => FakeCall.send(this.fake, event, { call_id: callId, ...payload });
    const settings = get().settings;
    if (ev === 'ring' && !this.fakeCall && (p.business || 'dental') === this.biz() && settings) {
      const takingOver = p.transfer && callId === this.takeover;
      if (!takingOver && (p.transfer ? !canHandOff(settings) : firstResponder(settings) === 'ai')) {
        fake('decline');
        const lang = useUi.getState().lang;
        const avail = t(`avail.${settings.admin_availability}` as 'avail.busy');
        toast(p.transfer
          ? t('toast.declineBusy', { admin: label(get().config, 'admin', lang), avail })
          : t('toast.declineAi', { mode: t(`opmode.${settings.operation_mode}` as 'opmode.copilot'), avail }));
        return;
      }
      this.fakeRing = callId;
      this.ringing(p.phone, callId, Boolean(p.transfer),
        () => this.fakeAnswer(callId).catch(e => { console.error(e); toast.error(t('toast.fakeCall', { e: e.message })); }),
        () => { fake('decline'); this.fakeRing = null; });
    } else if (ev === 'cancel' && this.fakeRing === callId) {
      // Timeout: the caller switches to the AI assistant.
      this.fakeRing = null;
      Store.setIncoming(null);
    } else if (ev === 'offer' && this.fakeCall?.callId === callId && p.sdp) {
      const fc = this.fakeCall;
      fc.pc = FakeCall.peer(fc.mic, remote => {
        if (!fc.same) FakeCall.play('desk', remote);
        if (!this.stt) this.startTranscription(fc.mic, fc.same ? null : remote, fc.callId)
          .catch(e => { console.error(e); toast.error(t('toast.transcription', { e: e.message })); });
        if (!fc.rec) fc.rec = startRecording(fc.mic, fc.same ? null : remote);
      });
      fake('answer', { sdp: await FakeCall.answer(fc.pc, p.sdp) });
    } else if (ev === 'hangup' && this.fakeCall?.callId === callId) {
      this.endFake();
    }
  },

  async fakeAnswer(callId: string) {
    const mic = await openMic();
    this.fakeCall = { callId, mic, pc: null, same: sameDevice.callerCallId === callId };
    sameDevice.deskCallId = callId;
    useApp.setState({ deskCall: callId });
    this.fakeRing = null;
    FakeCall.send(this.fake, 'accept', { call_id: callId });
    await callFn('fake-call', { action: 'answered', call_id: callId });
  },

  /** The administrator hangs up a browser-to-browser call from the desk. */
  hangupFake() {
    if (!this.fakeCall) return;
    FakeCall.send(this.fake, 'hangup', { call_id: this.fakeCall.callId });
    this.endFake();
  },

  endFake() {
    if (!this.fakeCall) return;
    const { callId, rec } = this.fakeCall;
    const sb = this.sb;
    this.stopTranscription();
    const done = rec?.stop();   // stop before the microphone closes; the last chunk is flushed on stop
    FakeCall.close(this.fakeCall.pc, this.fakeCall.mic);
    FakeCall.stopAudio('desk');
    this.fakeCall = null;
    sameDevice.deskCallId = null;
    useApp.setState({ deskCall: null });
    if (done && sb) done.then(blob => this.saveRecording(sb, callId, blob)).catch(e => { console.error(e); toast.error(t('toast.recFailed', { e: e.message })); });
  },

  // Upload the administrator's recording of a browser call to the "recordings" bucket and link it to the call.
  async saveRecording(sb: SupabaseClient, callId: string, blob: Blob) {
    if (!blob?.size) return;
    const type = (blob.type || 'audio/webm').split(';')[0];
    const { path, token } = await callFn<{ path: string; token: string }>('admin', { action: 'recording-upload', call_id: callId, ext: type === 'audio/mp4' ? 'm4a' : 'webm' });
    const { error } = await sb.storage.from('recordings').uploadToSignedUrl(path, token, blob, { contentType: type });
    if (error) throw new Error(error.message);
    await callFn('admin', { action: 'recording-saved', call_id: callId, path });
    toast.success(t('toast.recSaved'));
  },
};
