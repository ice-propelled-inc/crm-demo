/* High-level desk actions: business and mode switching, settings, statuses, takeover, chat, business data. */
import { toast } from 'sonner';
import { CFG, demoEnabled, isLiveConfigured } from '@/config';
import { Store, useApp, onNewCall, setHandoffNotifier } from '@/store/app';
import { storage, useUi } from '@/store/ui';
import { Live } from '@/live/engine';
import { callFn } from '@/live/api';
import { Replay } from '@/demo/replay';
import { Caller } from '@/sim/caller';
import { WebChat } from '@/sim/chat';
import { t } from '@/i18n';
import { label, reasonLabel } from '@/lib/labels';
import { normalizeData } from '@/lib/schedule';
import { clone, defaultSettings } from '@/lib/settings';
import { currentView, navigate } from '@/lib/router';
import type { AgentConfig, BusinessEntry, DataMode, Schedule, Settings } from '@/types';

const get = useApp.getState;
const set = useApp.setState;

const fetchJson = async (path: string) => {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
};

let standalone = false;

/** Load the business list and open the business of ?biz= (or the default one). */
export async function initApp(opts: { standalone: boolean }) {
  standalone = opts.standalone;
  setHandoffNotifier(reason => toast.warning(t('toast.handoff', { reason: reasonLabel(get().config!, reason) })));
  onNewCall(call => {
    if (standalone || currentView() === 'live') return;
    const lang = useUi.getState().lang;
    const who = call.phone || (call.channel === 'chat' ? t('live.chatVisitor') : label(get().config, 'customer', lang));
    toast(t('toast.newConversation', { who }), {
      action: { label: t('common.open'), onClick: () => { set({ activeCallId: call.id }); navigate('live'); } },
    });
  });
  try {
    let list: BusinessEntry[] = [{ id: 'dental', label: 'Dental clinic', path: 'data/businesses/dental' }];
    if (CFG.businessSets !== false) list = await fetchJson('data/businesses/index.json');
    set({ businesses: list });
    const want = new URLSearchParams(location.search).get('biz') || CFG.defaultBusiness || 'dental';
    await openBusiness((list.find(b => b.id === want) || list[0]).id);
  } catch (e) {
    console.error(e);
    set({ loadError: (e as Error).message });
  }
}

function preferredMode(): DataMode {
  if (standalone) return 'live';
  // A link can open the desk in a given mode: ?mode=demo or ?mode=live.
  const asked = new URLSearchParams(location.search).get('mode');
  if (asked === 'demo' && demoEnabled()) return 'demo';
  if (asked === 'live' && isLiveConfigured()) return 'live';
  const saved = storage.read('vm.mode');
  if (saved === 'demo' && demoEnabled()) return 'demo';
  if (saved === 'live' && isLiveConfigured()) return 'live';
  const def = CFG.defaultMode === 'replay' ? 'demo' : CFG.defaultMode;
  if (def === 'demo' && demoEnabled()) return 'demo';
  return isLiveConfigured() ? 'live' : 'demo';
}

/** Switch the desk (and the built-in phone) to another business. */
export async function openBusiness(id: string) {
  const biz = get().businesses.find(b => b.id === id);
  if (!biz) return;
  Replay.stop();
  await Live.stop();
  Caller.setBusiness(id);
  WebChat.setBusiness(id);
  const base = biz.path.replace(/\/$/, '');
  const [config, schedule, replay] = await Promise.all([
    fetchJson(`${base}/agent-config.json`), fetchJson(`${base}/schedule.json`), biz.replay ? fetchJson(`${base}/replay.json`) : null,
  ]);
  set({ business: biz, seed: { config, schedule }, replay, loadError: null });
  const q = new URLSearchParams(location.search);
  if (q.get('biz') !== id) { q.set('biz', id); history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`); }
  await switchMode(get().ready ? get().mode : preferredMode(), true);
  set({ ready: true });
}

/** Live (backend) or Demo (scripted scenarios, in memory). */
export async function switchMode(mode: DataMode, force = false) {
  if (mode === 'demo' && !demoEnabled()) mode = 'live';
  if (mode === 'live' && !isLiveConfigured()) {
    if (!demoEnabled()) { set({ liveStatus: { text: 'status.notConfigured', tone: 'amber' } }); }
    else { if (!force) toast.error(t('mode.live.notConfigured')); mode = 'demo'; }
  }
  if (!force && mode === get().mode) return;
  Replay.stop();
  await Live.stop();
  if (!standalone) storage.write('vm.mode', mode);
  Store.reset();
  // Demo starts from the seed files; Live loads the database rows.
  const seed = get().seed!;
  const { config, schedule } = normalizeData(clone(seed.config), clone(seed.schedule));
  set({ mode, config, schedule, settings: defaultSettings(config), dataDirty: false, dataDraft: null, replayRunning: null });
  if (mode === 'demo') set({ liveStatus: { text: 'status.demo', tone: 'violet' } });
  if (mode === 'live' && !standalone) await Live.start();
}

export async function saveSettings(patch: Partial<Settings>) {
  const prev = get().settings!;
  set({ settings: { ...prev, ...patch } });
  if (get().mode !== 'live') return true;
  try {
    await callFn('admin', { action: 'settings', business: Live.biz(), ...patch });
    return true;
  } catch (e) {
    set({ settings: prev });
    toast.error(t('toast.cannotSaveSettings', { e: (e as Error).message }));
    return false;
  }
}

export async function setAppointmentStatus(id: string, status: string) {
  if (get().mode === 'live' && Live.sb) {
    const { error } = await Live.sb.from('appointments').update({ status }).eq('id', id);
    if (error) { toast.error(t('toast.cannotUpdateStatus', { e: error.message })); return; }
  }
  Store.upsertAppointment({ id, status });
}

export async function setTaskStatus(id: string, status: string) {
  if (get().mode === 'live') {
    try { await callFn('admin', { action: 'task', id, status }); } catch (e) { toast.error(t('toast.cannotUpdateTask', { e: (e as Error).message })); return; }
  }
  Store.upsertTask({ id, status });
}

// Take over: Live — the admin function moves the call to the softphone (answered automatically) or joins the chat.
// Demo — the scenario stops and the administrator leads the conversation.
export async function takeOver(callId: string) {
  if (!get().calls[callId]) return;
  if (get().mode !== 'live') { Replay.takeover(callId); return; }
  Live.takeover = callId;
  try {
    const out = await callFn<{ message?: string }>('admin', { action: 'takeover', call_id: callId });
    toast(out.message || 'Taking over');
  } catch (e) {
    Live.takeover = null;
    toast.error((e as Error).message);
  }
}

// End a chat the administrator took over.
export async function endChat(callId: string) {
  const call = get().calls[callId];
  if (!call || call.status === 'ended' || call.mode !== 'admin') return;
  if (get().mode !== 'live') {
    Store.upsertCall({ id: callId, status: 'ended', ended_at: new Date().toISOString() });
    Store.addMessage({ call_id: callId, speaker: 'system', text: 'The administrator ended the chat' });
    return;
  }
  try { await callFn('admin', { action: 'chat-end', call_id: callId }); } catch (e) { toast.error((e as Error).message); }
}

export async function chatReply(callId: string, text: string) {
  try { await callFn('admin', { action: 'chat-reply', call_id: callId, text }); } catch (e) { toast.error((e as Error).message); }
}

/* ---------- Business data ---------- */

const slug = (s: string) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

// Check the draft and fill ids before saving. Returns an error text or null.
function finishDraft(d: { config: AgentConfig; schedule: Schedule }): string | null {
  const c = d.config, s = d.schedule;
  const lang = useUi.getState().lang;
  if (!c.clinic.name?.trim()) return t('data.err.name');
  for (const svc of c.services) {
    if (!svc.name?.trim()) return t('data.err.svcName');
    if (!svc.id) svc.id = slug(svc.name);
    if (!(svc.duration_min > 0)) return t('data.err.duration', { name: svc.name });
  }
  for (const doc of s.doctors) {
    if (!doc.name?.trim()) return t('data.err.resName', { resource: label(c, 'resource', lang).toLowerCase() });
    if (!doc.id) doc.id = slug(doc.name);
  }
  c.knowledge_base.faq = c.knowledge_base.faq.filter(f => f.q?.trim() && f.a?.trim());
  for (const [day, v] of Object.entries(s.clinic_hours)) if (!v || !v[0] || !v[1]) delete s.clinic_hours[day];
  // Keep the generic key names of the non-dental sets in step with the dental ones the desk edits.
  if (c.business) c.business = c.clinic;
  if (s.resources) s.resources = s.doctors;
  if (s.business_hours) s.business_hours = s.clinic_hours;
  return null;
}

export async function saveBusinessData(draft: { config: AgentConfig; schedule: Schedule }) {
  const d = clone(draft);
  const err = finishDraft(d);
  if (err) { toast.error(err); return false; }
  if (get().mode === 'live') {
    try {
      const out = await callFn<{ vapi: string }>('admin', { action: 'data', business: Live.biz(), config: d.config, schedule: d.schedule });
      toast.success(t('data.saved', { vapi: out.vapi }));
    } catch (e) { toast.error(t('data.cannotSave', { e: (e as Error).message })); return false; }
  } else {
    toast.success(t('data.savedDemo'));
  }
  const { config, schedule } = normalizeData(d.config, d.schedule);
  set({ config, schedule, dataDirty: false, dataDraft: null });
  return true;
}

export async function resetBusinessData() {
  if (get().mode === 'live') {
    try {
      const out = await callFn<{ vapi: string }>('admin', { action: 'reset-data', business: Live.biz() });
      toast.success(t('data.resetDone', { vapi: out.vapi }));
    } catch (e) { toast.error(t('data.cannotReset', { e: (e as Error).message })); return false; }
  } else {
    toast.success(t('data.resetDoneDemo'));
  }
  const seed = get().seed!;
  const { config, schedule } = normalizeData(clone(seed.config), clone(seed.schedule));
  set({ config, schedule, dataDirty: false, dataDraft: null });
  return true;
}

export const startScenario = (id: string) => Replay.start(id);
export const stopScenario = () => Replay.stop();
