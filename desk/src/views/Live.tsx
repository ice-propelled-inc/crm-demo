/* Live conversation: the call or chat in progress — funnel, intake, transcript, AI suggestions and the script. */
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRightLeft, AudioLines, BookOpen, Bot, CalendarClock, Check, ChevronDown, ClipboardList, Hand, Headset, Lightbulb,
  ListChecks, MessageSquareText, Phone, PhoneOff, PlayCircle, ScrollText, SendHorizontal, Square, TriangleAlert, UserRound,
} from 'lucide-react';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { chatReply, endChat, startScenario, stopScenario, takeOver } from '@/store/actions';
import { Live } from '@/live/engine';
import { Replay, scenarioLabel } from '@/demo/replay';
import { useI18n } from '@/i18n';
import { translateSystem } from '@/i18n/system';
import { useLabels, useSchedCtx } from '@/hooks';
import { fieldValue, isChat, isUrgentReason, lower, reasonLabel, resourceField, statusLabel, taskTypeLabel } from '@/lib/labels';
import { nearestSlots, serviceById, type SchedCtx } from '@/lib/schedule';
import { cn } from '@/lib/cn';
import { Avatar, Badge, Button, Card, CardHeader, Empty, LiveDot, PageHead, ProgressRing, Select, Tip, type Tone } from '@/components/ui';
import { Dots, Timer, useAutoScroll } from '@/components/phone/parts';
import { Waveform } from '@/components/effects';
import { STATUS_TONE } from './Overview';
import type { AgentConfig, Call, CallState, Message, ScriptStep } from '@/types';

const EMPTY_STATE = (id: string): CallState => ({ call_id: id, fields: {}, visitedStages: [], visitedSteps: [], suggestions: {} });
const MODE_TONE: Record<string, Tone> = { ringing: 'amber', ai: 'violet', admin: 'sky', transferring: 'red' };

const stepText = (s: ScriptStep, call: Call) =>
  ((isChat(call) && s.chat_say) || s.say || s.goal || '').replace('{caller_phone}', call.phone || 'this number');

export function Turn({ m, names }: { m: Message; names: Record<string, string> }) {
  const { fmt, lang } = useI18n();
  if (m.speaker === 'system') {
    return <div className="flex justify-center py-0.5"><span className="max-w-[90%] rounded-full border border-dashed border-line-strong px-3 py-1 text-center text-[11.5px] leading-snug text-muted">{translateSystem(lang, m.text)}</span></div>;
  }
  // Design: the customer on the right in peach; the AI (indigo) and the administrator (mint) on the left.
  const ours = m.speaker === 'caller';
  return (
    <div className={cn('flex items-end gap-2', ours && 'flex-row-reverse')}>
      <Avatar
        text="" size={26} seed={m.speaker}
        icon={m.speaker === 'ai' ? <Bot /> : m.speaker === 'admin' ? <Headset /> : <UserRound />}
        className={m.speaker === 'ai' ? 'from-indigo-400 to-violet-500' : m.speaker === 'admin' ? 'from-emerald-400 to-teal-600' : 'from-orange-300 to-rose-400'}
      />
      <div className={cn('flex max-w-[80%] flex-col', ours ? 'items-end' : 'items-start')}>
        <span className="mb-0.5 px-1 text-[11px] text-muted">{names[m.speaker]} · {fmt.clock(m.created_at)}</span>
        <div className={cn('rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-fg',
          m.speaker === 'caller' && 'rounded-br-md bg-peach/20 ring-1 ring-peach/30',
          m.speaker === 'ai' && 'rounded-bl-md bg-indigo/12 ring-1 ring-indigo/20',
          m.speaker === 'admin' && 'rounded-bl-md bg-mint/12 ring-1 ring-mint/25')}>
          {m.text}
        </div>
      </div>
    </div>
  );
}

// Suggestions for the administrator: next question, matching free slots, knowledge-base answer, handoff warning.
function suggestionsFor(ctx: SchedCtx, call: Call, st: CallState, booked: boolean, allCollected: string) {
  const cfg = ctx.config;
  const f = st.fields;
  const missing = cfg.appointment_fields.filter(x => x.required && !f[x.id]).map(x => x.id);
  const ended = call.status === 'ended';
  let next = booked || ended ? '' : st.suggestions?.next_question || '';
  if (!next && !booked && !ended) {
    const step = cfg.script.find(s => (s.collects || []).some(id => missing.includes(id)));
    next = step ? stepText(step, call) : missing.length ? '' : allCollected;
  }
  const svc = serviceById(ctx, f.service);
  const slots = svc && !f.datetime && !booked && !ended ? nearestSlots(ctx, svc, f[resourceField(cfg)], 3, 0) : [];
  const warn = st.handoff_reason || call.handoff_reason || st.suggestions?.handoff_warning;
  return { next, slots, kb: st.suggestions?.kb_answer, warn, missing };
}

function funnel(cfg: AgentConfig, st: CallState, booked: boolean) {
  // A stage is done when the AI reported it, or when its data is collected: callers often answer out of order.
  // Stages without fields (greeting, intent) are done once a later stage is reached.
  const list = cfg.funnel_stages.filter(s => s.id !== 'handoff');
  const byData = (id: string) => {
    if (id === 'confirmation' || id === 'closing') return id === 'confirmation' && booked;
    const ids = [...new Set(cfg.script.filter(x => x.stage === id).flatMap(x => x.collects || []))];
    if (!ids.length) return false;
    const req = ids.filter(fid => cfg.appointment_fields.find(f => f.id === fid)?.required);
    return (req.length ? req : ids).every(fid => st.fields[fid]);
  };
  const reached = list.map(s => s.id === st.stage || st.visitedStages.includes(s.id) || byData(s.id));
  const last = reached.lastIndexOf(true);
  return list.map((s, i) => {
    const hasFields = cfg.script.some(x => x.stage === s.id && (x.collects || []).length);
    const done = st.visitedStages.includes(s.id) || byData(s.id) || (!hasFields && i < last && s.id !== 'closing');
    return { ...s, state: s.id === st.stage ? 'current' : done ? 'done' : 'todo' } as const;
  });
}

function EmptyLive() {
  const { t, lang } = useI18n();
  const mode = useApp(s => s.mode);
  useApp(s => s.replay);
  const { setPhoneOpen, setPhoneTab } = useUi();
  const open = (tab: 'call' | 'chat') => {
    setPhoneTab(tab);
    setPhoneOpen(true);
  };
  return (
    <Card>
      <Empty
        icon={(
          <span className="relative grid size-full place-items-center">
            <span className="vm-halo absolute inset-0 rounded-full bg-indigo/40" />
            <span className="vm-halo absolute inset-0 rounded-full bg-peach/30 [animation-delay:.9s]" />
            <span className="relative grid size-full place-items-center rounded-full vm-gradient text-white"><AudioLines /></span>
          </span>
        )}
        title={t('live.empty.title')}
        action={mode === 'live' ? (
          <>
            <Button variant="primary" onClick={() => open('call')}><Phone />{t('live.empty.call')}</Button>
            <Button onClick={() => open('chat')}><MessageSquareText />{t('nav.webChat')}</Button>
          </>
        ) : undefined}
      >
        {mode === 'demo' ? t('live.empty.demo') : t('live.empty.live')}
      </Empty>
      {mode === 'demo' && (
        <div className="grid gap-2 px-4 pb-5 @2xl:grid-cols-2 @5xl:grid-cols-4">
          {Replay.scenarios().map(sc => (
            <button
              key={sc.id}
              type="button"
              onClick={() => startScenario(sc.id)}
              className="group flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-left text-[13px] font-medium text-fg transition hover:border-teal-500/50 hover:bg-surface"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 text-fg-2 transition group-hover:bg-teal-600 group-hover:text-white">
                {sc.channel === 'chat' || sc.id === 'chat' ? <MessageSquareText className="size-3.5" /> : <PlayCircle className="size-3.5" />}
              </span>
              <span className="min-w-0 flex-1 leading-snug">{scenarioLabel(sc, lang)}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

export function LiveView() {
  const { t, tk, td, lang, fmt } = useI18n();
  const L = useLabels();
  const ctx = useSchedCtx();
  const calls = useApp(s => s.calls);
  const activeCallId = useApp(s => s.activeCallId);
  const settings = useApp(s => s.settings);
  const mode = useApp(s => s.mode);
  const deskCall = useApp(s => s.deskCall);
  const replayRunning = useApp(s => s.replayRunning);
  const tasks = useApp(s => s.tasks);
  const call = activeCallId ? calls[activeCallId] : null;
  const msgs = useApp(s => (activeCallId ? s.messages[activeCallId] : undefined));
  const stRaw = useApp(s => (activeCallId ? s.states[activeCallId] : undefined));
  const [reply, setReply] = useState('');
  const [scriptOpen, setScriptOpen] = useState(true);
  const listRef = useAutoScroll<HTMLDivElement>((msgs?.length || 0) + (call?.mode || ''));

  const others = useMemo(() => Object.values(calls).filter(c => c.status !== 'ended' && c.id !== activeCallId), [calls, activeCallId]);

  const head = (
    <PageHead
      title={t('live.title')}
      sub={t('live.sub')}
      actions={call && others.length > 0 ? (
        <label className="flex items-center gap-2 text-xs font-medium text-muted">
          {t('live.switch')}
          <Select className="h-8 w-auto min-w-44 text-[13px]" value={call.id} onChange={e => useApp.setState({ activeCallId: e.target.value })}>
            <option value={call.id}>{call.phone || t('live.chatVisitor')}</option>
            {others.map(c => <option key={c.id} value={c.id}>{c.phone || t('live.chatVisitor')} · {isChat(c) ? t('conv.chat') : t('conv.call')}</option>)}
          </Select>
        </label>
      ) : undefined}
    />
  );
  if (!call || !ctx || !settings) return <>{head}<EmptyLive /></>;

  const cfg = ctx.config;
  const st = stRaw || EMPTY_STATE(call.id);
  const chat = isChat(call);
  const ended = call.status === 'ended';
  const appt = Object.values(ctx.appointments).find(a => a.call_id === call.id);
  const booked = Boolean(appt && appt.status !== 'draft' && appt.status !== 'cancelled');
  const filled = Object.values(ctx.appointments).some(a => a.call_id === call.id && a.status === 'filled');
  const sg = suggestionsFor(ctx, call, st, filled, t('live.sg.allCollected', { booking: lower(L('booking')) }));
  const stages = funnel(cfg, st, booked);
  const callTasks = Object.values(tasks).filter(tk => tk.call_id === call.id);
  const admin = L('admin');
  const names: Record<string, string> = { ai: t('phone.status.ai'), admin, caller: L('customer'), system: '' };
  const required = cfg.appointment_fields.filter(f => f.required);
  const reqDone = required.filter(f => st.fields[f.id]).length;

  const modeText = ended ? t(chat ? 'live.chatEnded' : 'live.callEnded')
    : tk(`${chat ? 'live.chatMode' : 'live.mode'}.${call.mode}`, call.mode, { admin: lower(admin) });
  const reason = call.handoff_reason || st.handoff_reason;
  const handingOff = !ended && call.mode !== 'admin' && (reason || call.mode === 'transferring');
  const urgent = isUrgentReason(cfg, reason);
  const canTake = !ended && (call.mode === 'ai' || (chat && (call.mode === 'ringing' || call.mode === 'transferring')));
  const canWrite = chat && !ended && mode === 'live' && call.mode === 'admin';
  const composerHint = ended ? t('live.composer.ended') : mode !== 'live' ? t('live.composer.demo')
    : call.mode !== 'admin' ? t('live.composer.takeover') : t('live.composer.write');
  const who = st.fields.name || call.phone || t('live.chatVisitor');

  const send = () => {
    const v = reply.trim();
    if (!v || !canWrite) return;
    setReply('');
    chatReply(call.id, v);
  };

  return (
    <div className="grid gap-4">
      {head}

      {/* Conversation header */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <span className="relative">
            <Avatar text="" size={44} seed={call.id} icon={chat ? <MessageSquareText /> : <Phone />}
              className={chat ? 'from-violet-400 to-indigo-500' : 'from-teal-400 to-emerald-500'} />
            {!ended && <LiveDot tone="green" className="absolute -right-0.5 -bottom-0.5 size-3 ring-2 ring-surface [&>span]:size-3" />}
          </span>
          {/* A real basis (not 0) lets the actions wrap to their own line on narrow screens instead of squeezing this. */}
          <div className="min-w-0 flex-[1_1_15rem]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 truncate text-[17px] font-semibold tracking-tight text-fg">{who}</span>
              {st.fields.name && call.phone && <span className="font-mono text-[13px] whitespace-nowrap text-muted">{call.phone}</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge>{chat ? <MessageSquareText /> : <Phone />}{chat ? t('live.webChat') : t('live.phoneCall')}</Badge>
              <Badge tone={ended ? 'gray' : MODE_TONE[call.mode] || 'gray'} dot={!ended} pulse={!ended}>{modeText}</Badge>
              {appt && <Badge tone={STATUS_TONE[appt.status] || 'gray'}><CalendarClock />{L('booking')}: {statusLabel(cfg, appt.status, lang)}</Badge>}
              <Badge tone="violet" title={t('asst.mode')}>{t(`opmode.${settings.operation_mode}` as 'opmode.copilot')} · {t(`avail.${settings.admin_availability}` as 'avail.busy')}</Badge>
            </div>
          </div>
          {!chat && <Waveform level={ended ? 0.05 : call.mode === 'ai' || call.mode === 'admin' ? 0.55 : 0.25} color={call.mode === 'admin' ? '#34d399' : '#818cf8'} bars={34} className="hidden h-11 w-44 @3xl:block" />}
          <Timer start={call.started_at} end={call.ended_at} className="font-mono text-[24px] leading-none font-medium text-fg" />
          <div className="flex flex-wrap items-center gap-2">
            {replayRunning && (
              <Button variant="outline" size="sm" onClick={stopScenario}><Square className="fill-current" />{t('phone.demo.stop')}</Button>
            )}
            {deskCall === call.id && (
              <Tip content={t('live.hangup.hint')}><Button variant="danger" size="sm" onClick={() => Live.hangupFake()}><PhoneOff />{t('live.hangup')}</Button></Tip>
            )}
            <Tip content={canTake ? t('live.takeover.hint') : ended ? t('live.takeover.ended') : t('live.takeover.notAi')}>
              <span>
                <Button variant="primary" size="sm" disabled={!canTake} onClick={() => takeOver(call.id)}><Hand />{t('live.takeover')}</Button>
              </span>
            </Tip>
          </div>
        </div>
        <AnimatePresence initial={false}>
          {handingOff && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className={cn('flex items-start gap-3 border-t px-4 py-3',
                urgent || call.mode === 'transferring' ? 'border-rose-500/20 bg-rose-500/8 text-rose-800 dark:text-rose-200' : 'border-amber-500/20 bg-amber-500/10 text-amber-900 dark:text-amber-100')}>
                {call.mode === 'transferring' ? <ArrowRightLeft className="mt-0.5 size-4 shrink-0" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" />}
                <div className="text-[13px] leading-relaxed">
                  <div className="font-semibold">
                    {call.mode === 'transferring' ? (chat ? t('live.handoff.inviteChat') : t('live.handoff.transferCall')) : t('live.handoff.asks')}
                  </div>
                  {reason && <div className="opacity-85">{reasonLabel(cfg, reason)}</div>}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Funnel */}
        <div className="border-t border-line px-4 py-3">
          <ol className="flex flex-wrap items-center gap-y-1.5" aria-label={t('live.funnel')}>
            {stages.map((s, i) => (
              <li key={s.id} className="flex items-center gap-1">
                {i > 0 && <span className={cn('mx-0.5 h-px w-4', s.state === 'todo' ? 'bg-line-strong' : 'bg-mint/60')} />}
                <span className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                  s.state === 'current' && 'bg-peach text-brand-fg shadow-[var(--glow-peach)]',
                  s.state === 'done' && 'bg-mint/12 text-emerald-700 dark:text-emerald-300',
                  s.state === 'todo' && 'bg-surface-2 text-muted ring-1 ring-line')}>
                  {s.state === 'done' ? <Check className="size-3.5" /> : s.state === 'current' ? <span className="relative flex size-1.5"><span className="vm-ping absolute inset-0 rounded-full bg-brand-fg/60" /><span className="relative size-1.5 rounded-full bg-brand-fg" /></span> : <span className="size-1.5 rounded-full bg-current opacity-50" />}
                  {td(s.label)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </Card>

      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_300px] @6xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Transcript */}
        <Card className="flex min-h-0 flex-col">
          <CardHeader
            icon={chat ? <MessageSquareText /> : <AudioLines />}
            title={chat ? t('live.chat') : t('live.transcript')}
            right={<Badge>{chat ? t('live.messages') : t('live.stt')}</Badge>}
          />
          <div ref={listRef} className="h-[min(62vh,620px)] min-h-[320px] overflow-y-auto border-t border-line px-4 py-4">
            {msgs?.length ? (
              <div className="flex flex-col gap-3">
                <AnimatePresence initial={false}>
                  {msgs.map((m, i) => (
                    <motion.div key={m.id ?? `${i}-${m.created_at}`} initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', bounce: 0.35, duration: 0.45 }}>
                      <Turn m={m} names={names} />
                    </motion.div>
                  ))}
                </AnimatePresence>
                {!ended && call.mode === 'ai' && (
                  <div className="flex items-center gap-2 pl-9 text-xs text-violet-600 dark:text-violet-400"><Dots />{t('live.aiTyping')}</div>
                )}
              </div>
            ) : (
              <div className="grid h-full place-items-center text-[13px] text-muted">{t('live.noMessages')}</div>
            )}
          </div>
          {chat && (
            <div className="border-t border-line p-3">
              <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); send(); }}>
                <textarea
                  value={reply}
                  onChange={e => setReply(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  disabled={!canWrite}
                  rows={1}
                  placeholder={composerHint}
                  className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[13.5px] text-fg outline-none placeholder:text-muted focus:border-teal-500/60 disabled:cursor-not-allowed disabled:opacity-60"
                />
                <Button type="submit" variant="primary" size="icon" disabled={!canWrite || !reply.trim()} aria-label={t('common.send')}><SendHorizontal /></Button>
              </form>
              <div className="mt-2 flex justify-end">
                <Tip content={ended ? t('live.takeover.ended') : call.mode === 'admin' ? t('live.endChat.hint') : t('live.endChat.after')}>
                  <span><Button variant="ghost" size="xs" className="text-rose-600 dark:text-rose-400" disabled={ended || call.mode !== 'admin'} onClick={() => endChat(call.id)}>{t('live.endChat')}</Button></span>
                </Tip>
              </div>
            </div>
          )}
        </Card>

        {/* Right column */}
        <div className="grid content-start gap-4">
          <Card>
            <CardHeader
              icon={<ClipboardList />}
              title={t('live.intake')}
              right={
                <span className="flex items-center gap-2">
                  <Badge tone={sg.missing.length ? 'amber' : 'green'}>{sg.missing.length ? t('live.missing', { n: sg.missing.length }) : t('live.complete')}</Badge>
                  <ProgressRing value={required.length ? reqDone / required.length : 1} size={34} stroke={3.5} tone={sg.missing.length ? 'amber' : 'green'}>
                    <span className="text-[9.5px]">{reqDone}/{required.length}</span>
                  </ProgressRing>
                </span>
              }
            />
            <dl className="grid gap-px border-t border-line">
              {cfg.appointment_fields.map(f => {
                const v = fieldValue(ctx, f.id, st.fields[f.id], lang);
                return (
                  <div key={f.id} className="grid grid-cols-[18px_minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-2 px-4 py-2">
                    <span className={cn('mt-0.5 grid size-[18px] place-items-center rounded-full',
                      v ? 'bg-mint text-white' : f.required ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'bg-surface-3 text-muted')}>
                      {v ? <Check className="size-3" strokeWidth={3} /> : <span className="text-[10px] font-bold">{f.required ? '!' : '–'}</span>}
                    </span>
                    <dt className="text-[12.5px] leading-snug break-words text-muted">{td(f.label)}</dt>
                    <motion.dd
                      key={v || 'empty'}
                      initial={v ? { backgroundColor: 'rgba(16,185,129,0.18)' } : false}
                      animate={{ backgroundColor: 'rgba(16,185,129,0)' }}
                      transition={{ duration: 1.4 }}
                      className={cn('-mx-1 rounded px-1 text-[12.5px] break-words', v ? 'font-medium text-fg' : 'text-muted/80 italic')}
                    >
                      {v || (f.required ? t('live.value.missing') : t('live.value.optional'))}
                    </motion.dd>
                  </div>
                );
              })}
            </dl>
          </Card>

          <Card>
            <CardHeader icon={<Lightbulb />} title={t('live.suggestions')} right={<Badge tone="violet"><Bot />{t('live.aiAssist')}</Badge>} />
            <div className="grid gap-2 border-t border-line p-3">
              {sg.warn && (
                <div className="rounded-xl bg-coral/10 p-3 ring-1 ring-coral/25">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-rose-700 uppercase dark:text-rose-300"><TriangleAlert className="size-3.5" />{t('live.sg.handoff')}</div>
                  <div className="text-[13px] leading-relaxed text-fg">{reasonLabel(cfg, sg.warn)}</div>
                </div>
              )}
              {sg.next && (
                <div className="rounded-xl bg-indigo/10 p-3 ring-1 ring-indigo/25">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-indigo-700 uppercase dark:text-indigo-300"><Lightbulb className="size-3.5" />{t('live.sg.next')}</div>
                  <div className="text-[13px] leading-relaxed text-fg">{sg.next}</div>
                </div>
              )}
              {sg.slots.length > 0 && (
                <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-line">
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase"><CalendarClock className="size-3.5" />{t('live.sg.slots')}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {sg.slots.map((x, i) => (
                      <span key={i} title={x.doc.name} className="rounded-lg border border-line bg-surface px-2 py-1 text-xs font-medium text-fg tnum">
                        {fmt.shortDate(x.d)} · {fmt.time(x.m)} <span className="text-muted">· {x.doc.name.replace(/^Dr\. /, '')}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {sg.kb && (
                <div className="rounded-xl bg-mint/10 p-3 ring-1 ring-mint/25">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-300"><BookOpen className="size-3.5" />{t('live.sg.kb')}</div>
                  <div className="text-[13px] leading-relaxed text-fg">{sg.kb}</div>
                </div>
              )}
              {callTasks.map(tk => (
                <div key={tk.id} className="rounded-xl bg-amber-500/8 p-3 ring-1 ring-amber-500/20">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-300"><ListChecks className="size-3.5" />{t('live.sg.task')}</div>
                  <div className="text-[13px] leading-relaxed text-fg">{taskTypeLabel(cfg, tk.type, lang)}{tk.reason ? ` · ${tk.reason}` : ''}</div>
                </div>
              ))}
              {!sg.warn && !sg.next && !sg.slots.length && !sg.kb && !callTasks.length && (
                <div className="px-1 py-3 text-center text-[12.5px] text-muted">{t('live.sg.empty')}</div>
              )}
            </div>
          </Card>

          <Card>
            <button type="button" className="w-full text-left" onClick={() => setScriptOpen(v => !v)} aria-expanded={scriptOpen}>
              <CardHeader icon={<ScrollText />} title={t('live.script')} right={<ChevronDown className={cn('size-4 text-muted transition', scriptOpen && 'rotate-180')} />} />
            </button>
            <AnimatePresence initial={false}>
              {scriptOpen && (
                <motion.ol initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden border-t border-line">
                  {cfg.script.map(s => {
                    const state = s.step === st.script_step ? 'current' : st.visitedSteps.includes(s.step) ? 'done' : 'todo';
                    const stage = cfg.funnel_stages.find(x => x.id === s.stage)?.label || s.stage;
                    return (
                      <li key={s.step} className={cn('relative border-l-2 px-4 py-2.5 text-[12.5px] leading-relaxed',
                        state === 'current' ? 'border-teal-500 bg-teal-500/6' : state === 'done' ? 'border-teal-500/30' : 'border-transparent')}>
                        <div className="mb-0.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-muted uppercase">
                          {state === 'done' && <Check className="size-3 text-teal-600" />}{td(stage)}{s.when ? ` · ${t('live.when')} ${s.when}` : ''}
                        </div>
                        <div className={cn(state === 'todo' ? 'text-fg-2' : 'text-fg', state === 'done' && 'opacity-70')}>{stepText(s, call)}</div>
                      </li>
                    );
                  })}
                </motion.ol>
              )}
            </AnimatePresence>
          </Card>
        </div>
      </div>
    </div>
  );
}
