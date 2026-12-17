/* Customer side of a call: the built-in caller (rings the desk, then the Vapi AI assistant). */
import { Waveform } from '@/components/effects';
import { AnimatePresence, motion } from 'motion/react';
import { Bot, CalendarCheck, ChevronUp, Headset, LoaderCircle, Mic, MicOff, Phone, PhoneOff, PlayCircle, Radio, RotateCcw, ScrollText } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { switchMode } from '@/store/actions';
import { Caller, useCaller, type CallerView } from '@/sim/caller';
import { useI18n } from '@/i18n';
import { useLabels } from '@/hooks';
import { isLiveConfigured } from '@/config';
import { lower } from '@/lib/labels';
import { fmtDuration } from '@/lib/time';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui';
import { BizIcon } from '@/components/BizIcon';
import { Bubble, Dots, Timer, useAutoScroll, VoiceBars } from './parts';

/** Demo mode: real calls and chats need the backend. */
export function DemoNotice({ standalone }: { standalone?: boolean }) {
  const { t } = useI18n();
  const setTab = useUi(s => s.setPhoneTab);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid grid-cols-1 size-14 place-items-center rounded-2xl bg-violet-500/12 text-violet-600 dark:text-violet-300"><PlayCircle className="size-7" /></span>
      <p className="text-[13.5px] leading-relaxed text-fg-2">{t('phone.demoMode')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {isLiveConfigured() && <Button variant="primary" size="sm" onClick={() => switchMode('live')}><Radio />{t('phone.switchToLive')}</Button>}
        {!standalone && <Button size="sm" onClick={() => setTab('demo')}><PlayCircle />{t('phone.tab.demo')}</Button>}
      </div>
    </div>
  );
}

function RoundButton({ onClick, tone, label, children, disabled, big }: {
  onClick: () => void; tone: 'green' | 'red' | 'gray' | 'active'; label: string; children: ReactNode; disabled?: boolean; big?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className={cn(
          'grid grid-cols-1 place-items-center rounded-full shadow-lg transition active:scale-95 disabled:opacity-40 [&_svg]:size-6',
          big ? 'size-[68px]' : 'size-14',
          tone === 'green' && 'bg-emerald-500 text-white shadow-[0_10px_30px_-6px_rgb(16_185_129/0.6)] hover:bg-emerald-400',
          tone === 'red' && 'bg-rose-500 text-white shadow-rose-500/30 hover:bg-rose-400',
          tone === 'gray' && 'bg-surface-3 text-fg hover:bg-line',
          tone === 'active' && 'bg-fg text-bg',
        )}
      >
        {children}
      </button>
      <span className="text-[11px] font-medium text-muted">{label}</span>
    </div>
  );
}

/** Result card after a call: duration and the booking the AI made (if any). */
function CallResult({ callId, start, end }: { callId: string | null; start: number | null; end: number | null }) {
  const { t, fmt } = useI18n();
  const L = useLabels();
  const appt = useApp(s => (callId ? Object.values(s.appointments).find(a => a.call_id === callId && a.status === 'filled') : undefined));
  const outcome = useApp(s => (callId ? s.calls[callId]?.outcome : null));
  return (
    <motion.div initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', bounce: 0.3, duration: 0.5 }}
      className="mx-4 mb-3 rounded-2xl border border-line bg-surface-2 p-3.5">
      <div className="flex items-center gap-2.5">
        <span className={cn('grid grid-cols-1 size-9 place-items-center rounded-xl [&_svg]:size-[18px]', appt ? 'bg-mint/15 text-emerald-600 dark:text-emerald-400' : 'bg-surface-3 text-fg-2')}>
          {appt ? <CalendarCheck /> : <PhoneOff />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-fg">{appt ? t('phone.result.booked', { booking: L('booking') }) : t('phone.result.ended')}</div>
          <div className="truncate text-[11.5px] text-muted">
            {start ? <span className="font-mono">{fmtDuration((end || Date.now()) - start)}</span> : null}
            {appt?.start ? ` · ${fmt.shortDateTime(appt.start)}` : outcome ? ` · ${outcome}` : ''}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

const RINGING: CallerView[] = ['connecting', 'ringing', 'transfer'];

export function CallScreen({ standalone }: { standalone?: boolean }) {
  const { t } = useI18n();
  const L = useLabels();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business);
  const config = useApp(s => s.config);
  const c = useCaller();
  const [showLog, setShowLog] = useState(false);
  const captionsRef = useAutoScroll<HTMLDivElement>(c.captions.length);

  if (mode !== 'live') return <DemoNotice standalone={standalone} />;
  if (!business || !config) return null;

  const admin = lower(L('admin'));
  const status = t(`phone.status.${c.view}` as 'phone.status.idle', { admin });
  const inCall = c.view !== 'idle' && c.view !== 'ended';

  if (c.view === 'idle') {
    return (
      <div className="flex flex-1 flex-col items-center px-6 pt-8 pb-8 text-center">
        <BizIcon id={business.id} icon={business.icon} image={business.app_icon} size={76} className="rounded-[1.4rem] shadow-lg" />
        <div className="mt-4 text-xl font-semibold tracking-tight text-fg">{config.clinic.name}</div>
        <div className="mt-1 flex items-center gap-1.5 text-[13px] text-muted"><Bot className="size-4 text-violet-500" />{t('phone.status.idle')}</div>
        <label className="mt-7 grid grid-cols-1 w-full max-w-[260px] gap-1.5 text-left">
          <span className="text-[11.5px] font-medium text-muted">{t('phone.callerId')}</span>
          <input
            value={c.phone}
            onChange={e => useCaller.setState({ phone: e.target.value })}
            inputMode="tel"
            className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-center font-mono text-[16px] tracking-wide text-fg outline-none focus:border-teal-500/60 focus:ring-3 focus:ring-teal-500/15"
          />
        </label>
        <div className="flex-1" />
        <div className="relative grid grid-cols-1 size-[168px] place-items-center">
          <Waveform level={0.35} color="#10b981" bars={40} gap={2} hole={0.5} className="absolute inset-x-0 top-1/2 h-16 w-full -translate-y-[60%]" />
          <span className="vm-call-ring absolute top-[30px] size-[68px] rounded-full bg-emerald-500/35" />
          <span className="vm-call-ring r2 absolute top-[30px] size-[68px] rounded-full bg-emerald-500/25" />
          <span className="vm-call-ring r3 absolute top-[30px] size-[68px] rounded-full bg-emerald-500/15" />
          <div className="relative -mt-3"><RoundButton big tone="green" label={t('phone.callBtn')} onClick={() => Caller.start()}><Phone /></RoundButton></div>
        </div>
        <p className="mt-5 max-w-[260px] text-[11.5px] leading-relaxed text-muted">{t('phone.idleHint')}</p>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Who and status */}
      <div className="flex flex-col items-center px-6 pt-6 text-center">
        <div className="relative grid grid-cols-1 size-24 place-items-center">
          {RINGING.includes(c.view) && (
            <>
              <span className="vm-halo absolute inset-0 rounded-full bg-teal-500/30" />
              <span className="vm-halo absolute inset-0 rounded-full bg-teal-500/20 [animation-delay:.9s]" />
            </>
          )}
          {c.view === 'ai' ? (
            <span className="relative grid grid-cols-1 size-24 place-items-center rounded-full vm-gradient text-white shadow-xl shadow-violet-500/25">
              <VoiceBars volume={c.volume} active={c.speaking} />
            </span>
          ) : c.view === 'admin' ? (
            <span className="relative grid grid-cols-1 size-24 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 text-white shadow-xl"><Headset className="size-10" /></span>
          ) : (
            <BizIcon id={business.id} icon={business.icon} image={business.app_icon} size={96} className="relative rounded-full" />
          )}
        </div>
        <div className="mt-4 text-lg leading-tight font-semibold tracking-tight text-fg">{config.clinic.name}</div>
        <div className={cn('mt-1 flex items-center gap-1.5 text-[13px] font-medium',
          c.view === 'ai' ? 'text-violet-600 dark:text-violet-400' : c.view === 'admin' ? 'text-sky-600 dark:text-sky-400' : c.view === 'ended' ? 'text-muted' : 'text-teal-700 dark:text-teal-400')}>
          {c.view === 'connecting' && <LoaderCircle className="size-4 animate-spin" />}
          {status}
          {(c.view === 'ringing' || c.view === 'transfer') && <Dots />}
        </div>
        <Timer start={c.startedAt} end={c.endedAt} className="mt-1 font-mono text-[13px] text-muted" />
        {inCall && <Waveform level={c.speaking ? Math.max(0.3, Math.min(1, c.volume * 2.5)) : 0.12} color={c.view === 'admin' ? '#34d399' : '#818cf8'} bars={36} className="mt-3 h-10 w-56" />}
      </div>

      {/* Live captions */}
      <div ref={captionsRef} className="mt-4 min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        {c.captions.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <div className="mb-1 text-center text-[10.5px] font-semibold tracking-wider text-muted uppercase">{t('phone.captions')}</div>
            {c.captions.map((m, i) => (
              <Bubble key={m.id ?? i} m={m} mine={m.speaker === 'caller'} reveal={inCall && i === c.captions.length - 1} who={m.speaker === 'ai' ? t('chat.who.ai') : m.speaker === 'admin' ? L('admin') : undefined} />
            ))}
          </div>
        ) : c.view === 'ai' ? (
          <div className="mt-6 flex justify-center text-muted"><Dots /></div>
        ) : null}
      </div>

      {c.view === 'ended' && <CallResult callId={c.callId} start={c.startedAt} end={c.endedAt} />}

      {/* Controls */}
      <div className="flex items-start justify-center gap-8 px-6 pt-2 pb-6">
        {inCall ? (
          <>
            <RoundButton tone={c.muted ? 'active' : 'gray'} label={c.muted ? t('phone.unmute') : t('phone.mute')} onClick={() => Caller.toggleMute()}>
              {c.muted ? <MicOff /> : <Mic />}
            </RoundButton>
            <RoundButton tone="red" label={t('phone.hangup')} onClick={() => Caller.hangup()}><PhoneOff /></RoundButton>
          </>
        ) : (
          <RoundButton tone="green" label={t('phone.again')} onClick={() => { Caller.reset(); Caller.start(); }}><RotateCcw /></RoundButton>
        )}
      </div>

      {/* Call log */}
      {c.log.length > 0 && (
        <div className="border-t border-line">
          <button type="button" onClick={() => setShowLog(v => !v)} className="flex w-full items-center gap-2 px-4 py-2 text-[11.5px] font-medium text-muted hover:text-fg">
            <ScrollText className="size-3.5" />{t('phone.log')} · {c.log.length}
            <ChevronUp className={cn('ml-auto size-3.5 transition', !showLog && 'rotate-180')} />
          </button>
          <AnimatePresence initial={false}>
            {showLog && (
              <motion.ol
                initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
                className="max-h-40 overflow-y-auto px-4 text-[11px] leading-relaxed text-fg-2"
              >
                {c.log.map((l, i) => <li key={i} className="flex gap-2 pb-1"><span className="shrink-0 text-muted tnum">{l.at}</span>{l.text}</li>)}
              </motion.ol>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
