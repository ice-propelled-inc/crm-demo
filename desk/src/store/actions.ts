/* High-level desk actions: business and mode switching, settings, statuses, takeover, chat, business data. */
import { shortError } from '@/lib/errors';
import { toast } from 'sonner';
import { create } from 'zustand';
import { CFG, demoEnabled, isLiveConfigured } from '@/config';
import { Store, useApp, onNewCall, setHandoffNotifier } from '@/store/app';
import { storage, useUi } from '@/store/ui';
import { Live } from '@/live/engine';
import { callFn, liveClient } from '@/live/api';
import { authClient, initAuth, refreshMe } from '@/live/auth';
import { Replay } from '@/demo/replay';
import { Caller } from '@/sim/caller';
import { WebChat } from '@/sim/chat';
import { t } from '@/i18n';
import { label, reasonLabel } from '@/lib/labels';
import { normalizeData } from '@/lib/schedule';
import { clone, defaultSettings } from '@/lib/settings';
import { currentView, navigate } from '@/lib/router';
import type { AgentConfig, Appointment, BusinessEntry, DataMode, Harness, HistoryVersion, Schedule, Settings } from '@/types';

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
    if (!standalone) await initAuth(() => { afterSignIn().catch(e => console.error(e)); });
    const list = await loadBusinessList();
    const want = new URLSearchParams(location.search).get('biz') || CFG.defaultBusiness || 'dental';
    await openBusiness((list.find(b => b.id === want) || list[0]).id);
  } catch (e) {
    console.error(e);
    set({ loadError: (e as Error).message });
  }
}

/**
 * The business list: the seed sets published with the page (index.json), then the businesses table of the
 * backend (Live), which adds the businesses created on the desk, their Vapi assistants and archived flags.
 */
async function loadBusinessList(): Promise<BusinessEntry[]> {
  let list: BusinessEntry[] = [{ id: 'dental', label: 'Dental clinic', path: 'data/businesses/dental' }];
  if (CFG.businessSets !== false) list = await fetchJson('data/businesses/index.json');
  let archived: BusinessEntry[] = [];
  if (isLiveConfigured()) {
    try {
      const { data: rows, error } = await liveClient().from('businesses').select('*').order('sort').order('created_at');
      if (error) throw new Error(error.message);
      const seed = new Map(list.map(b => [b.id, b]));
      const all: BusinessEntry[] = (rows as BusinessEntry[]).map(r => ({ ...seed.get(r.id), ...r, label_ru: r.label_ru || seed.get(r.id)?.label_ru, icon: r.icon || seed.get(r.id)?.icon }));
      // The businesses the user may read. None (signed out, data closed to outsiders): the seed list stays
      // for Demo, and Live asks to sign in.
      if (all.some(b => !b.archived)) {
        list = all.filter(b => !b.archived);
        archived = all.filter(b => b.archived);
      }
    } catch (e) {
      console.warn('Business list from the backend:', (e as Error).message);
    }
  }
  if (!list.length) list = [{ id: 'dental', label: 'Dental clinic', path: 'data/businesses/dental' }];
  set({ businesses: list, archived });
  return list;
}

/** Sign-in or sign-out: the businesses the user may read change; reopen the business with the new rights. */
async function afterSignIn() {
  const list = await loadBusinessList();
  const current = get().business?.id;
  await openBusiness((list.find(b => b.id === current) || list[0]).id);
}

function preferredMode(): DataMode {
  if (standalone) return 'live';
  // A link can open the desk in a given mode: ?mode=demo or ?mode=live.
  const asked = new URLSearchParams(location.search).get('mode');
  if (asked === 'demo' && demoEnabled()) return 'demo';
  if (asked === 'live' && isLiveConfigured()) return 'live';
  // The desk has no mode switch: without the link parameter it opens in the default mode (a saved mode is not used).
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
  let seed: { config: AgentConfig; schedule: Schedule }, replay = null;
  if (biz.path) {
    const base = biz.path.replace(/\/$/, '');
    const [config, schedule, rp] = await Promise.all([
      fetchJson(`${base}/agent-config.json`), fetchJson(`${base}/schedule.json`), biz.replay ? fetchJson(`${base}/replay.json`) : null,
    ]);
    seed = { config, schedule };
    replay = rp;
  } else {
    // Added on the desk: no files, the data is in business_data (Demo works on a copy of it, without scenarios).
    const { data: row, error } = await liveClient().from('business_data').select('config,schedule').eq('business', id).maybeSingle<{ config: AgentConfig; schedule: Schedule }>();
    if (error) throw new Error(error.message);
    if (!row) throw new Error(`No data for ${id}`);
    seed = { config: row.config, schedule: row.schedule };
  }
  set({ business: biz, seed, replay, loadError: null });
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
  set({ mode, config, schedule, settings: defaultSettings(config), dataDirty: false, dataDraft: null, faqResolved: [], replayRunning: null });
  if (mode === 'demo') set({ liveStatus: { text: 'status.demo', tone: 'violet' } });
  if (mode === 'live' && !standalone) await Live.start();
}

/** Requests that run now, by item ("task:<id>" → the new status). The views show the new value and disable the control. */
export const usePending = create<Record<string, unknown>>()(() => ({}));

/** One request at a time for an item: a second click while it runs sends nothing. */
async function once<T>(key: string, value: unknown, run: () => Promise<T>): Promise<T | undefined> {
  if (key in usePending.getState()) return undefined;
  usePending.setState({ [key]: value });
  try {
    return await run();
  } finally {
    usePending.setState(s => { const n = { ...s }; delete n[key]; return n; }, true);
  }
}

type SettingKey = keyof Settings;
const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// The last value the user wants for each setting, and the callers that wait for it.
const wanted: Partial<Record<SettingKey, { value: unknown; done: ((ok: boolean) => void)[] }>> = {};

/**
 * Save AI assistant settings (operation mode, availability, notifications). The desk shows the new value at once.
 * A click on the current value sends nothing. Each setting has one request at a time: quick clicks send only the
 * last value, in order, so the backend ends with the value the user clicked last.
 */
export async function saveSettings(patch: Partial<Settings>): Promise<boolean> {
  const cur = get().settings!;
  const keys = (Object.keys(patch) as SettingKey[]).filter(k => patch[k] !== undefined && !sameValue(cur[k], patch[k]));
  if (!keys.length) return true;
  set({ settings: { ...cur, ...Object.fromEntries(keys.map(k => [k, patch[k]])) } });
  if (get().mode !== 'live') return true;
  const results = await Promise.all(keys.map(k => new Promise<boolean>(done => {
    const w = wanted[k] || (wanted[k] = { value: undefined, done: [] });
    w.value = patch[k];
    w.done.push(done);
    Live.settingsBusy.add(k);
    void sendSetting(k);
  })));
  return results.every(Boolean);
}

const sendingSettings = new Set<SettingKey>();
async function sendSetting(k: SettingKey) {
  if (sendingSettings.has(k)) return;   // the running request sends the newest value when it ends
  sendingSettings.add(k);
  const biz = Live.biz();
  try {
    while (wanted[k]) {
      const { value, done } = wanted[k]!;
      delete wanted[k];
      // Clicked back to the value the backend already has: nothing to send.
      if (Live.savedSettings && sameValue(value, Live.savedSettings[k])) { done.forEach(d => d(true)); continue; }
      try {
        const out = await callFn<{ settings?: Partial<Settings> & { updated_at?: string } }>('admin', { action: 'settings', business: biz, [k]: value });
        if (out.settings && Live.biz() === biz) Live.applySettings(out.settings);
        done.forEach(d => d(true));
      } catch (e) {
        done.forEach(d => d(false));
        toast.error(t('toast.cannotSaveSettings', { e: (e as Error).message }));
      }
    }
  } finally {
    sendingSettings.delete(k);
    Live.settingsBusy.delete(k);
    // Show what the backend has: the last saved value, or the old value after an error.
    const saved = Live.savedSettings;
    if (saved && Live.biz() === biz && get().settings) set({ settings: { ...get().settings!, [k]: clone(saved[k]) } });
  }
}

export async function setAppointmentStatus(id: string, status: string) {
  if (get().appointments[id]?.status === status) return;   // the current status: nothing to send
  await once(`appt:${id}`, status, async () => {
    if (get().mode === 'live' && Live.sb) {
      const { error } = await Live.sb.from('appointments').update({ status }).eq('id', id);
      if (error) { toast.error(t('toast.cannotUpdateStatus', { e: error.message })); return; }
    }
    Store.upsertAppointment({ id, status });
  });
}

/** A booking the administrator makes on the desk (Schedule → free slot → form → Save). */
export async function createBooking(b: { service_id: string; doctor_id: string; start: string; end: string; name: string; phone: string }) {
  if (get().mode === 'live') {
    try {
      const out = await callFn<{ appointment?: Appointment }>('admin', { action: 'booking-create', business: Live.biz(), ...b, start: b.start.slice(0, 16) });
      if (out.appointment) Store.upsertAppointment(out.appointment);
    } catch (e) { toast.error(t('book.new.failed', { e: (e as Error).message })); return false; }
  } else {
    Store.upsertAppointment({ id: `desk-${Date.now()}`, ...b, status: 'filled', created_at: new Date().toISOString() });
  }
  return true;
}

export async function setTaskStatus(id: string, status: string) {
  if (get().tasks[id]?.status === status) return;   // the current status: nothing to send
  await once(`task:${id}`, status, async () => {
    if (get().mode === 'live') {
      try { await callFn('admin', { action: 'task', id, status }); } catch (e) { toast.error(t('toast.cannotUpdateTask', { e: (e as Error).message })); return; }
    }
    Store.upsertTask({ id, status });
  });
}

// Take over: Live — the admin function moves the call to the softphone (answered automatically) or joins the chat.
// Demo — the scenario stops and the administrator leads the conversation.
export async function takeOver(callId: string) {
  if (!get().calls[callId]) return;
  if (get().mode !== 'live') { Replay.takeover(callId); return; }
  if (Live.takeover === callId) return;   // a takeover of this conversation runs already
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
  await once(`chat-end:${callId}`, true, () => callFn('admin', { action: 'chat-end', call_id: callId }).catch(e => { toast.error((e as Error).message); }));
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
  // Lists edited one item per line: trimmed, empty lines dropped.
  const clean = (l?: string[]) => (l || []).map(x => x.trim()).filter(Boolean);
  for (const [k, v] of Object.entries(c.rules)) {
    if (Array.isArray(v)) { const l = clean(v); if (l.length) c.rules[k] = l.length > 1 ? l : l[0]; else delete c.rules[k]; }
    else if (!String(v).trim()) delete c.rules[k];
  }
  if (c.speech_to_text) c.speech_to_text.keyterms = clean(c.speech_to_text.keyterms);
  for (const k of ['urgent_case_steps', 'handoff_steps'] as const) if (Array.isArray(c.handoff[k])) c.handoff[k] = clean(c.handoff[k]);
  // The general rules are only in the shared harness.
  if (c.harness) {
    for (const k of ['rules', 'phone_rules']) delete c.harness[k];
    if (!Object.keys(c.harness).length) delete c.harness;
    else {
      const err = tidyHarness(c.harness);
      if (err) return err;
    }
  }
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
      const out = await callFn<{ vapi: string }>('admin', { action: 'data', business: Live.biz(), config: d.config, schedule: d.schedule,
        resolve_questions: get().faqResolved });
      vapiToast(t('data.saved', { vapi: out.vapi }), out.vapi);
    } catch (e) { toast.error(t('data.cannotSave', { e: (e as Error).message })); return false; }
  } else {
    toast.success(t('data.savedDemo'));
  }
  const { config, schedule } = normalizeData(d.config, d.schedule);
  set({ config, schedule, dataDirty: false, dataDraft: null, faqResolved: [] });
  return true;
}

/* ---------- Open FAQ questions (Live, owner) ---------- */

export interface FaqQuestion {
  id: number; question: string; call_id: string | null; source: 'rule' | 'llm'; reason: string | null;
  hits: number; created_at: string; updated_at: string;
}

/** The open questions of the business (the backend runs the free rule scan first). */
export async function loadFaqQuestions() {
  return (await callFn<{ questions: FaqQuestion[] }>('admin', { action: 'faq-questions', business: Live.biz() })).questions;
}

/** The LLM finds open questions in the conversations of the last days. */
export async function scanFaqQuestions(days: number) {
  return callFn<{ scanned: number; total: number; added: number }>('admin', { action: 'faq-scan', business: Live.biz(), days });
}

/** Put the answer into the FAQ of the draft; the question is marked "answered" when the draft is saved. */
export function answerFaqQuestion(q: FaqQuestion, question: string, answer: string) {
  const s = get();
  const next = clone(s.dataDraft || { config: s.config!, schedule: s.schedule! });
  next.config.knowledge_base.faq.push({ q: question.trim(), a: answer.trim() });
  set({ dataDraft: next, dataDirty: true, faqResolved: [...s.faqResolved, q.id] });
}

/** Show the saved business_data row (or the seed files when there is none) and drop the draft. */
async function reloadData() {
  const { data: row, error } = await liveClient().from('business_data').select('config,schedule').eq('business', Live.biz()).maybeSingle<{ config: AgentConfig; schedule: Schedule }>();
  if (error) throw new Error(error.message);
  set({ dataDirty: false, dataDraft: null, faqResolved: [] });
  Live.applyData(row || null);
}

/* ---------- Businesses (Live) ---------- */

export async function createBusiness(form: {
  id: string; label: string; label_ru?: string; icon?: string; from: string; owner_email: string; timezone?: string; currency?: string;
}) {
  try {
    const out = await callFn<{ id: string; vapi: string }>('admin', { action: 'business-create', ...form });
    vapiToast(t('biz.created', { vapi: out.vapi }), out.vapi);
    await loadBusinessList();
    await openBusiness(out.id);
    return true;
  } catch (e) { toast.error((e as Error).message); return false; }
}

export async function archiveBusiness(id: string, archived: boolean) {
  try {
    await callFn('admin', { action: 'business-update', business: id, archived });
    const list = await loadBusinessList();
    if (archived && get().business?.id === id) await openBusiness(list[0].id);
    if (!archived) await openBusiness(id);
    toast.success(archived ? t('biz.archivedDone') : t('biz.restoredDone'));
    return true;
  } catch (e) { toast.error((e as Error).message); return false; }
}

export async function deleteBusiness(id: string) {
  try {
    await callFn('admin', { action: 'business-delete', business: id });
    const list = await loadBusinessList();
    if (get().business?.id === id) await openBusiness(list[0].id);
    toast.success(t('biz.deleted'));
    return true;
  } catch (e) { toast.error((e as Error).message); return false; }
}

/* ---------- Users (Live) ---------- */

/** Read-only Voice card: the voice settings of the business's Vapi assistant. */
export interface VoiceSettings {
  name?: string | null; updated_at?: string | null;
  model: { provider?: string | null; model?: string | null; temperature?: number | null };
  voice: { provider?: string | null; voice_id?: string | null; speed?: number | null; model?: string | null };
  transcriber: { provider?: string | null; model?: string | null; language?: string | null };
  silence_timeout_sec?: number | null; max_duration_sec?: number | null; wait_sec?: number | null;
  stop_words?: number | null; recording?: boolean | null;
}
export const loadVoice = (business: string) =>
  callFn<{ voice: VoiceSettings }>('admin', { action: 'voice', business }).then(r => r.voice);

/** Upload a catalog photo to the "photos" bucket (owner, Live); gives its public URL. */
export async function uploadPhoto(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error(t('catalog.photoTooBig'));
  const sb = authClient();
  if (!sb) throw new Error(t('catalog.photoLive'));
  const r = await callFn<{ path: string; token: string; url: string }>('admin', { action: 'photo-upload', business: Live.biz(), type: file.type });
  const { error } = await sb.storage.from('photos').uploadToSignedUrl(r.path, r.token, file, { contentType: file.type });
  if (error) throw new Error(error.message);
  return r.url;
}

export interface BizUser { email: string; role: 'owner' | 'admin'; created_at: string; mfa_required?: boolean; last_seen_at?: string | null }

export const loadUsers = (business: string) =>
  callFn<{ users: BizUser[] }>('admin', { action: 'users-list', business }).then(r => r.users);

/** add an admin, remove an admin, or (platform administrator) set the owner. */
export async function changeUser(action: 'user-add' | 'user-remove' | 'owner-set', business: string, email: string) {
  try {
    await callFn('admin', { action, business, email });
    if (action === 'owner-set') await refreshMe();
    toast.success(t(`users.done.${action}` as 'users.done.user-add', { email }));
    return true;
  } catch (e) { toast.error((e as Error).message); return false; }
}

/** The 2FA flag of a user (applies when 2FA is on for the platform). */
export async function setUserMfa(business: string, email: string, required: boolean) {
  const ok = await once(`mfa:${business}:${email}`, required, async () => {
    try {
      await callFn('admin', { action: 'user-mfa', business, email, required });
      toast.success(t(required ? 'users.mfaOn' : 'users.mfaOff', { email }));
      return true;
    } catch (e) { toast.error((e as Error).message); return false; }
  });
  return Boolean(ok);
}

export type AuthToggle = 'public_read' | 'oauth_required' | 'mfa_enabled';

/** Platform toggles: outsiders read the data, mandatory OAuth sign-in (off = PIN mode), 2FA. */
export async function setAuthToggle(key: AuthToggle, value: boolean) {
  const ok = await once(`toggle:${key}`, value, async () => {
    try {
      await callFn('admin', { action: 'platform-settings', [key]: value });
      await refreshMe();
      toast.success(t(`users.toggle.${key}.${value ? 'on' : 'off'}` as 'users.toggle.public_read.on'));
      return true;
    } catch (e) { toast.error((e as Error).message); return false; }
  });
  return Boolean(ok);
}

/* ---------- Versions, prompt preview, shared harness (Live) ---------- */

/** Remove the spaces around the provider, model and voice names. Gives an error text when the phone model or the voice is empty. */
function tidyHarness(h: Partial<Harness>): string | null {
  for (const part of [h.phone, h.chat] as (Record<string, unknown> | undefined)[]) {
    for (const [k, v] of Object.entries(part || {})) if (typeof v === 'string') part![k] = v.trim();
  }
  if (h.phone?.model_provider === '') return t('harness.err.provider');
  if (h.phone?.model === '') return t('harness.err.model');
  if (h.phone?.voice_provider === '') return t('harness.err.voiceProvider');
  if (h.phone?.voice_id === '') return t('harness.err.voice');
  return null;
}

/** The result of a save: the data is in the database, but Vapi can refuse the settings ("failed: ..."). */
function vapiToast(ok: string, vapi: string | Record<string, string>) {
  const list = typeof vapi === 'string' ? [['', vapi]] : Object.entries(vapi || {});
  const failed = list.filter(([, v]) => v.startsWith('failed')).map(([k, v]) => (k ? `${k}: ` : '') + shortError(v));
  if (failed.length) {
    console.error('Vapi:', vapi); // the full answer
    toast.error(t('data.vapiFailed'), { description: failed.join('; '), duration: 30_000 });
  }
  else toast.success(ok);
}

/** business "*" = the shared harness. */
export const loadHistory = (business: string) =>
  callFn<{ versions: HistoryVersion[] }>('admin', { action: 'history', business }).then(r => r.versions);

export async function restoreVersion(business: string, id: number) {
  try {
    const out = await callFn<{ vapi: string | Record<string, string> }>('admin', { action: 'restore', business, id });
    if (business !== '*') await reloadData();
    vapiToast(t('hist.restored', { id }), out.vapi);
    return true;
  } catch (e) { toast.error((e as Error).message); return false; }
}

/** The prompts the draft would give (phone, chat); `shared` = a draft of the shared harness. */
export async function previewPrompt(draft: { config: AgentConfig; schedule: Schedule }, shared?: Partial<Harness>) {
  const d = clone(draft);
  const err = finishDraft(d);
  if (err) throw new Error(err);
  return callFn<{ phone: string; chat: string }>('admin', { action: 'preview', business: Live.biz(), config: d.config, schedule: d.schedule, shared });
}

export const loadHarness = () =>
  callFn<{ defaults: Harness; shared: Partial<Harness> }>('admin', { action: 'harness-get', business: Live.biz() });

export async function saveHarness(harness: Partial<Harness>) {
  const err = tidyHarness(harness);
  if (err) { toast.error(err); return false; }
  try {
    const out = await callFn<{ vapi: Record<string, string> }>('admin', { action: 'harness', harness });
    vapiToast(t('harness.saved', { n: Object.keys(out.vapi).length }), out.vapi);
    return true;
  } catch (e) { toast.error((e as Error).message); return false; }
}

export async function resetBusinessData() {
  if (get().mode === 'live') {
    try {
      const out = await callFn<{ vapi: string }>('admin', { action: 'reset-data', business: Live.biz() });
      vapiToast(t('data.resetDone', { vapi: out.vapi }), out.vapi);
    } catch (e) { toast.error(t('data.cannotReset', { e: (e as Error).message })); return false; }
  } else {
    toast.success(t('data.resetDoneDemo'));
  }
  if (get().mode === 'live') { await reloadData(); return true; }
  const seed = get().seed!;
  const { config, schedule } = normalizeData(clone(seed.config), clone(seed.schedule));
  set({ config, schedule, dataDirty: false, dataDraft: null, faqResolved: [] });
  return true;
}

export const startScenario = (id: string) => Replay.start(id);
export const stopScenario = () => Replay.stop();
