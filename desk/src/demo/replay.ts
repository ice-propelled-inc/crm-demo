/*
 * Demo mode: scripted calls and chats that emit the same events as Live mode
 * (calls, call_messages, call_state, appointments, tasks, notifications) through the Store.
 * Every scenario first sets the operation mode and availability it demonstrates (in memory only).
 * Port of crm-demo replay.js.
 */
import { toast } from 'sonner';
import { Store, useApp, canHandOff, firstResponder, notifyOn, schedCtx } from '@/store/app';
import { t } from '@/i18n';
import { navigate } from '@/lib/router';
import { isUrgentReason, reasonLabel, resourceField, labelRaw, taskTypeLabel } from '@/lib/labels';
import { doctorById, doctorsFor, firstFree, freeSlots, isFree, serviceById, type SchedCtx } from '@/lib/schedule';
import { addDays, localIso, nowMin, parseDate, speech, startOfDay, toMin } from '@/lib/time';
import { uid } from '@/lib/settings';
import type { Channel, ReplayScenario, Resource, Service } from '@/types';
import { DENTAL_SCENARIOS, runDental } from './dental';

const get = useApp.getState;
const ctx = () => schedCtx() as SchedCtx;
const AVAIL_EN: Record<string, string> = { available: 'Available', busy: 'Busy', offline: 'Offline' };

export const Replay = {
  run: 0,

  scenarios(): ReplayScenario[] { return get().replay?.scenarios || DENTAL_SCENARIOS; },

  stop() {
    this.run++;
    Store.setIncoming(null);
    const { calls, activeCallId, replayRunning } = get();
    const call = activeCallId ? calls[activeCallId] : null;
    if (replayRunning && call && call.status !== 'ended') {
      Store.upsertCall({ id: call.id, status: 'ended', ended_at: new Date().toISOString() });
      Store.addMessage({ call_id: call.id, speaker: 'system', text: 'Scenario stopped' });
    }
    useApp.setState({ replayRunning: null });
  },

  // Take over button in Demo mode: the scenario stops and the administrator leads the conversation.
  takeover(callId: string) {
    const call = get().calls[callId];
    if (!call || call.status === 'ended') return;
    this.run++;
    Store.setIncoming(null);
    useApp.setState({ replayRunning: null });
    Store.upsertCall({ id: callId, status: 'active', mode: 'admin' });
    const adminName = labelRaw(get().config, 'admin');
    Store.addMessage({
      call_id: callId, speaker: 'system',
      text: call.channel === 'chat'
        ? `${adminName} took over the chat. The AI assistant stopped replying; the scenario stops here.`
        : `${adminName} took over the call. The AI assistant keeps intake and suggestions; the scenario stops here.`,
    });
  },

  async start(id: string) {
    if (get().mode !== 'demo') return;
    this.stop();
    const run = this.run;
    const sc = this.scenarios().find(s => s.id === id);
    if (!sc) return;
    const needs = sc.needs || { operation_mode: 'overflow', admin_availability: 'available' };
    const settings = get().settings!;
    if (Object.entries(needs).some(([k, v]) => settings[k as keyof typeof needs] !== v)) {
      const next = { ...settings, ...needs };
      useApp.setState({ settings: next });
      toast(t('toast.scenarioSetting', {
        mode: t(`opmode.${next.operation_mode}` as 'opmode.copilot'),
        avail: t(`avail.${next.admin_availability}` as 'avail.busy'),
      }));
    }
    useApp.setState({ replayRunning: id });
    navigate('live');
    try {
      const channel: Channel = sc.channel || (id === 'chat' ? 'chat' : 'phone');
      if (get().replay) await runScripted(sc, makeCtx(run, channel));
      else await runDental(id, makeCtx(run, channel));
    } catch (e) {
      if ((e as Error).message !== 'replay-stopped') { console.error(e); toast.error(t('toast.replayError', { e: (e as Error).message })); }
    } finally {
      if (run === this.run) useApp.setState({ replayRunning: null });
    }
  },
};

/* ---------- Scenario context: the actions a scenario performs ---------- */

export function makeCtx(run: number, channel: Channel = 'phone') {
  const callId = uid('rp');
  const apptId = uid('ap');
  let apptCreated = false;
  let phone: string | null = null;
  const chat = channel === 'chat';

  const check = () => { if (run !== Replay.run) throw new Error('replay-stopped'); };
  const wait = async (ms: number) => { await new Promise(r => setTimeout(r, ms / get().replaySpeed)); check(); };

  // Mirror collected fields into the appointment, as the backend does: Draft while collecting.
  const syncAppointment = (fields: Record<string, string>) => {
    const map: Record<string, string | null> = { service: 'service_id', [resourceField(get().config)]: 'doctor_id', datetime: null };
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      const col = k in map ? map[k] : k;
      if (col) patch[col] = v;
    }
    if (!apptCreated && !patch.service_id) return;
    if (!apptCreated) { apptCreated = true; patch.status = 'draft'; patch.call_id = callId; patch.phone = patch.phone || phone; }
    Store.upsertAppointment({ id: apptId, ...patch });
  };
  const fields = () => get().states[callId]?.fields || {};
  const system = (text: string) => Store.addMessage({ call_id: callId, speaker: 'system', text });
  const adminName = () => labelRaw(get().config, 'admin');

  const c = {
    callId, apptId, wait, system, chat,
    mode(mode: 'ringing' | 'ai' | 'admin' | 'transferring', extra = {}) { Store.upsertCall({ id: callId, status: 'active', mode, ...extra }); },
    // The AI reports a handoff trigger (as update_call_state does in the backend): reason on the call and a message.
    askHandoff(reason: string) {
      Store.upsertCall({ id: callId, handoff_reason: reason });
      system(`AI assistant asks for a handoff: ${reasonLabel(get().config!, reason)}`);
    },

    // A new call or chat: the operation mode decides who answers. adminAnswers: the administrator picks up.
    async open(callerPhone: string | null, adminAnswers = false) {
      phone = chat ? null : callerPhone;
      Store.upsertCall({ id: callId, phone, channel, started_at: new Date().toISOString(), status: 'ringing', mode: 'ringing' });
      const s = get().settings!;
      const cfg = get().config!;
      if (firstResponder(s) === 'ai') {
        c.mode('ai');
        system(s.operation_mode === 'autonomous' ? `Autonomous mode: the AI assistant ${chat ? 'replies' : 'answered at once'}`
          : `Administrator is ${AVAIL_EN[s.admin_availability]}: the AI assistant ${chat ? 'replies' : 'answered at once'}`);
        return 'ai';
      }
      const sec = chat ? (cfg.clinic.chat_timeout_sec ?? 30) : cfg.clinic.admin_ring_timeout_sec;
      const copilot = s.operation_mode === 'copilot';
      Store.setIncoming({
        phone: chat ? null : callerPhone, label: chat ? t('inc.chat') : t('inc.call'),
        ringUntil: adminAnswers ? null : Date.now() + sec * 1000 / get().replaySpeed, canAnswer: false,
        timeoutText: copilot ? t('inc.aiTakesMessage') : chat ? t('inc.aiReplies') : t('inc.aiAnswers'),
      });
      if (chat) system(`Waiting ${sec} s for the administrator`);
      await wait(adminAnswers ? 2000 : sec * 1000);
      Store.setIncoming(null);
      if (adminAnswers) {
        c.mode('admin');
        system(`${adminName()} answered. The AI assistant is listening and transcribing.`);
        return 'admin';
      }
      c.mode('ai');
      system((chat ? `No reply in ${sec} s, the AI assistant replied` : `No answer in ${sec} s, the AI assistant answered`) + (copilot ? ' (Copilot: it takes a message)' : ''));
      return 'ai';
    },

    async say(speaker: 'ai' | 'caller' | 'admin', text: string) {
      await wait(500 + text.length * (chat ? 18 : 30));
      Store.addMessage({ call_id: callId, speaker, text });
    },

    state(stage: string, script_step: string, f: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
      Store.setState({ call_id: callId, stage, script_step, fields: f, ...extra });
      syncAppointment(f);
    },

    task(type: string, reason: string) {
      const f = fields();
      const appt = get().appointments[apptId];
      const minutes = type === 'urgent_callback' ? 15 : type === 'callback' ? 120 : 24 * 60;
      Store.upsertTask({
        id: uid('tk'), type, status: 'pending', name: f.name || null, phone: f.phone || phone, reason,
        call_id: callId, appointment_id: appt ? apptId : null, created_at: new Date().toISOString(),
        due_at: new Date(Date.now() + minutes * 60000).toISOString(),
      });
      system(`Task created: ${taskTypeLabel(get().config!, type, 'en').toLowerCase()}`);
    },

    notify(event: string) {
      const s = get().settings!;
      if (!notifyOn(s, event)) return false;
      const n = s.notifications;
      const a = get().appointments[apptId];
      const start = a?.start || undefined;
      const sc = ctx();
      const text = (n.events[event].template || '').replace(/\{([\w.]+)\}/g, (all: string, k: string) => (({
        name: a?.name || '', service: serviceById(sc, a?.service_id)?.name || '', doctor: doctorById(sc, a?.doctor_id)?.name || '',
        date: start ? speech.date(parseDate(start)) : '', time: start ? speech.time(toMin(start.slice(11, 16))) : '',
        'clinic.name': get().config!.clinic.name,
      } as Record<string, string>)[k] ?? all));
      Store.addNotification({
        id: uid('nt'), appointment_id: apptId, event, channel: n.channel,
        recipient: n.channel === 'sms' ? a?.phone : (a?.email as string | undefined), text, status: 'simulated',
      });
      system(`${n.channel.toUpperCase()} ${event} message sent (simulated)`);
      return true;
    },

    // Book with status Filled; a coverage check task when the patient has insurance; the notification if turned on.
    book(doctorId: string, date: Date, startMin: number, durMin: number) {
      Store.upsertAppointment({
        id: apptId, call_id: callId, doctor_id: doctorId, status: 'filled', phone: fields().phone || phone,
        start: localIso(date, startMin), end: localIso(date, startMin + durMin),
      });
      const a = get().appointments[apptId];
      if (a.insurance_type === 'private' || a.insurance_type === 'cdcp') {
        c.task('coverage_check', a.insurance_type === 'cdcp' ? `CDCP${a.insurance_member_id ? ' · member ID ' + a.insurance_member_id : ''}`
          : `${a.insurance_company || 'Private plan'}${a.insurance_member_id ? ' · member ID ' + a.insurance_member_id : ''}`);
      }
      return c.notify('booked');
    },

    // Keep a Draft with everything collected so far (as ensureDraft does in the backend).
    saveDraft() {
      if (!apptCreated) { apptCreated = true; Store.upsertAppointment({ id: apptId, call_id: callId, status: 'draft', phone: fields().phone || phone }); }
      syncAppointment(fields());
    },

    // Handoff to the administrator. Returns true when the administrator joined.
    async handoff(answers: boolean, lbl?: string) {
      const cfg = get().config!;
      const s = get().settings!;
      const urgent = () => isUrgentReason(cfg, get().states[callId]?.handoff_reason);
      if (!canHandOff(s)) {
        system(`${adminName()} is ${AVAIL_EN[s.admin_availability]}: no live ${chat ? 'invite' : 'transfer'}`);
        await c.say('ai', cfg.handoff.admin_no_answer.say);
        c.saveDraft();
        c.task(urgent() ? 'urgent_callback' : 'callback', fields().complaint || fields().problem || 'Call back');
        return false;
      }
      c.mode('transferring');
      system(chat ? 'Inviting the administrator to the chat' : `Transferring the call to the ${adminName().toLowerCase()}`);
      Store.setIncoming({ phone: phone || null, label: lbl || t('inc.handoff'), ringUntil: null, canAnswer: false, transfer: true });
      if (answers) {
        await wait(3000);
        Store.setIncoming(null);
        c.mode('admin');
        system(`${adminName()} joined. Collected data and transcript are on this page.`);
        return true;
      }
      await wait(8000);
      Store.setIncoming(null);
      c.mode('ai');
      system(`The ${adminName().toLowerCase()} did not pick up`);
      await c.say('ai', cfg.handoff.admin_no_answer.say);
      c.saveDraft();
      c.task(urgent() ? 'urgent_callback' : 'callback', fields().complaint || fields().problem || 'Call back');
      return false;
    },

    async end(outcome: string, extra = {}) {
      await wait(800);
      Store.upsertCall({ id: callId, status: 'ended', ended_at: new Date().toISOString(), outcome, ...extra });
      system(chat ? 'Chat ended' : 'Call ended');
    },
  };
  return c;
}
export type Ctx = ReturnType<typeof makeCtx>;

/* ---------- Slot planning from schedule.json ---------- */

export const at = (s: { d: Date; m: number }) => `${speech.date(s.d)} at ${speech.time(s.m)}`;

// Preferred day, a rejected first time, then the three alternatives from rules.slot_selection.
export function planSlotSelection(doc: Resource, dur: number) {
  const sc = ctx();
  let pref: { d: Date; all: number[] } | null = null;
  for (let i = 3; i < 24 && !pref; i++) {
    const d = addDays(new Date(), i);
    const fs = freeSlots(sc, doc, d, dur);
    if (fs.length >= 2) pref = { d, all: fs };
  }
  if (!pref) throw new Error('No free days for the scenario');
  const t1 = pref.all[0];
  const t2 = pref.all.find(m => m >= t1 + 120) ?? pref.all[1];
  let sameTime: { d: Date; m: number } | null = null;
  for (let i = 1; i < 21 && !sameTime; i++) {
    const d = addDays(pref.d, i);
    if (isFree(sc, doc, d, t1, dur)) sameTime = { d, m: t1 };
  }
  const soon = [1, 2].flatMap(i => { const d = addDays(new Date(), i); return freeSlots(sc, doc, d, dur).map(m => ({ d, m })); });
  const random = soon.length ? soon[Math.floor(Math.random() * soon.length)] : firstFree(sc, doc, 1, dur)!;
  return { day: pref.d, first: t1, alternatives: [{ d: pref.d, m: t2 }, sameTime || random, random] };
}

interface FoundSlot { d: Date; m: number; doc: Resource; svc: Service }

function findSlot(o: { service: string; resource?: string; from_day?: number; time?: string; asap_min?: number }): FoundSlot {
  const sc = ctx();
  const svc = serviceById(sc, o.service);
  if (!svc) throw new Error(`Unknown service ${o.service}`);
  const docs = o.resource ? [doctorById(sc, o.resource)!] : doctorsFor(sc, svc.speciality);
  if (o.asap_min != null) {
    const step = sc.schedule.slot_step_min;
    const m = Math.ceil((nowMin() + o.asap_min) / step) * step;
    return { d: startOfDay(new Date()), m: Math.min(m, 24 * 60 - svc.duration_min), doc: docs[0], svc };
  }
  // With "time": the first day from from_day where that time is free.
  const atTime = (doc: Resource, from: number) => {
    for (let i = from; i < from + 21; i++) {
      const d = addDays(new Date(), i);
      if (isFree(sc, doc, d, toMin(o.time!), svc.duration_min)) return { d, m: toMin(o.time!) };
    }
    return null;
  };
  let best: FoundSlot | null = null;
  for (const doc of docs) {
    const s = o.time ? atTime(doc, o.from_day ?? 1) : firstFree(sc, doc, o.from_day ?? 1, svc.duration_min);
    if (s && (!best || s.d < best.d || (+s.d === +best.d && s.m < best.m))) best = { d: s.d, m: s.m, doc, svc };
  }
  if (!best) throw new Error(`No free slot for ${o.service}`);
  return best;
}

/* ---------- Scripted scenarios from replay.json (non-dental business sets) ---------- */

async function runScripted(sc: ReplayScenario, c: Ctx) {
  const cfg = get().config!;
  const slots: Record<string, FoundSlot> = {};
  const fill = (v: unknown) => typeof v !== 'string' ? v : v.replace(/\{([\w.:]+)\}/g, (all, key: string) => {
    if (key === 'phone') return sc.phone || '';
    if (key === 'say_before_transfer') return cfg.handoff.say_before_transfer;
    if (key === 'admin_no_answer') return cfg.handoff.admin_no_answer.say;
    if (key.startsWith('script:')) return (cfg.script.find(s => s.step === key.slice(7))?.say || '').replace('{caller_phone}', sc.phone || '');
    const [name, part] = key.split('.');
    const s = slots[name];
    if (!s) return all;
    if (!part) return at(s);
    return ({ date: speech.date(s.d), time: speech.time(s.m), iso: localIso(s.d, s.m), resource: s.doc.name, resource_id: s.doc.id } as Record<string, string>)[part] ?? all;
  });
  const fillObj = (o?: Record<string, unknown>) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, fill(v) as string]));

  for (const st of sc.steps) {
    if (st.ring === 'ai') {
      await c.open(sc.phone || null);
    } else if (st.ring === 'admin') {
      await c.open(sc.phone || null, true);
    } else if (st.ai || st.caller || st.admin) {
      const speaker = st.ai ? 'ai' : st.caller ? 'caller' : 'admin';
      await c.say(speaker, fill(st[speaker]) as string);
    } else if (st.system) {
      c.system(fill(st.system) as string);
    } else if (st.state) {
      const [stage, step] = String(st.state).split('/');
      const extra = st.handoff_reason ? { handoff_reason: st.handoff_reason } : {};
      c.state(stage, step, fillObj(st.fields), extra);
      if (st.handoff_reason) c.askHandoff(st.handoff_reason);
    } else if (st.slot) {
      slots[st.slot.name] = findSlot(st.slot);
    } else if (st.book) {
      const s = slots[st.book];
      c.book(s.doc.id, s.d, s.m, s.svc.duration_min);
    } else if (st.transfer) {
      await c.handoff(st.transfer === 'answer', st.label);
    } else if (st.task) {
      c.saveDraft();
      c.task(st.task, fill(st.reason || '') as string);
    } else if (st.end) {
      await c.end(st.end);
    }
  }
}

/* ---------- Scenario descriptions for the scenario picker ---------- */

const DESCRIPTIONS: Record<string, { en: string; ru: string }> = {
  uc1: { en: 'Nobody picks up: the AI answers, collects the details and books by itself.', ru: 'Никто не берёт трубку: ИИ отвечает, собирает данные и сам оформляет запись.' },
  uc2: { en: 'A staff member answers; the AI listens, fills in the intake and suggests.', ru: 'Отвечает сотрудник; ИИ слушает, заполняет анкету и подсказывает.' },
  uc3: { en: 'Urgent case: the AI hands the call over and a staff member picks up.', ru: 'Срочный случай: ИИ передаёт звонок, сотрудник берёт трубку.' },
  uc3noanswer: { en: 'Urgent case, nobody picks up: apology, draft and an urgent callback task.', ru: 'Срочный случай, никто не взял трубку: извинение, черновик и срочная задача на перезвон.' },
  cdcp: { en: 'Government dental plan: the AI never confirms coverage; coverage check task.', ru: 'Гос. страховка CDCP: ИИ не обещает покрытие, создаётся задача на проверку.' },
  busy: { en: 'Staff busy: the AI answers at once; a request for a person becomes a callback.', ru: 'Сотрудник занят: ИИ отвечает сразу, просьба позвать человека — задача на перезвон.' },
  copilot: { en: 'Copilot mode: nobody answers, the AI only takes a message — no booking.', ru: 'Режим «Копилот»: никто не ответил, ИИ только принимает сообщение — без записи.' },
  chat: { en: 'Web chat: no reply in time, the AI books right in the chat.', ru: 'Веб-чат: сотрудник не ответил вовремя — ИИ записывает прямо в чате.' },
};
export const scenarioDescription = (id: string, lang: 'en' | 'ru') => DESCRIPTIONS[id]?.[lang] || '';
export const scenarioLabel = (sc: ReplayScenario, lang: 'en' | 'ru') => (lang === 'ru' && sc.label_ru) || sc.label;
