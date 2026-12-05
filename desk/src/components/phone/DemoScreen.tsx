/* Demo scenarios: pick a scripted conversation; while it plays, the phone shows it from the customer's side. */
import { MessageSquareText, Phone, Play, PlayCircle, Square } from 'lucide-react';
import { useApp } from '@/store/app';
import { startScenario, stopScenario, switchMode } from '@/store/actions';
import { Replay, scenarioDescription, scenarioLabel } from '@/demo/replay';
import { useI18n } from '@/i18n';
import { useLabels } from '@/hooks';
import { demoEnabled } from '@/config';
import { lower } from '@/lib/labels';
import { cn } from '@/lib/cn';
import { Badge, Button, LiveDot, Segmented } from '@/components/ui';
import { BizIcon } from '@/components/BizIcon';
import { Bubble, Dots, Timer, useAutoScroll } from './parts';

const SPEEDS = ['1', '2', '4'] as const;

function SpeedControl() {
  const { t } = useI18n();
  const speed = useApp(s => s.replaySpeed);
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-medium text-muted">{t('phone.demo.speed')}</span>
      <Segmented
        size="sm"
        value={String(speed) as (typeof SPEEDS)[number]}
        onChange={v => useApp.setState({ replaySpeed: Number(v) })}
        options={SPEEDS.map(v => ({ value: v, label: `${v}×` }))}
      />
    </div>
  );
}

function Playing({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const L = useLabels();
  const business = useApp(s => s.business)!;
  const config = useApp(s => s.config)!;
  const call = useApp(s => (s.activeCallId ? s.calls[s.activeCallId] : null));
  const msgs = useApp(s => (s.activeCallId ? s.messages[s.activeCallId] : undefined)) || [];
  const listRef = useAutoScroll<HTMLDivElement>(msgs.length);
  const sc = Replay.scenarios().find(s => s.id === id);
  const chat = call?.channel === 'chat';
  const admin = lower(L('admin'));
  const status = !call ? t('phone.status.connecting')
    : call.status === 'ended' ? t(chat ? 'live.chatEnded' : 'live.callEnded')
    : call.mode === 'ringing' ? t('phone.status.ringing')
    : call.mode === 'transferring' ? t('phone.status.transfer', { admin })
    : call.mode === 'admin' ? t('phone.status.admin', { admin })
    : t('phone.status.ai');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
        <BizIcon id={business.id} icon={business.icon} size={34} className="rounded-full" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-semibold text-fg">{config.clinic.name}</div>
          <div className={cn('flex items-center gap-1.5 truncate text-[11px] font-medium',
            call?.mode === 'admin' ? 'text-sky-600 dark:text-sky-400' : call?.mode === 'ai' ? 'text-violet-600 dark:text-violet-400' : 'text-teal-700 dark:text-teal-400')}>
            {chat ? <MessageSquareText className="size-3" /> : <Phone className="size-3" />}{status}
          </div>
        </div>
        {call && <Timer start={call.started_at} end={call.ended_at} className="text-xs font-medium text-muted" />}
      </div>
      <div className="flex items-center gap-2 bg-violet-500/8 px-4 py-2 text-[11.5px] text-violet-700 dark:text-violet-300">
        <LiveDot tone="violet" /><span className="font-semibold">{t('phone.demo.playing')}</span>
        <span className="truncate">{sc ? scenarioLabel(sc, lang) : id}</span>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div className="flex flex-col gap-1.5">
          {msgs.map((m, i) => (
            <Bubble key={m.id ?? i} m={m} mine={m.speaker === 'caller'} who={m.speaker === 'ai' ? t('chat.who.ai') : m.speaker === 'admin' ? L('admin') : undefined} />
          ))}
          {call && call.status !== 'ended' && <div className="w-fit rounded-2xl bg-surface-3 px-3 py-2.5 text-muted"><Dots /></div>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
        <SpeedControl />
        <Button variant="danger" size="sm" onClick={stopScenario}><Square className="fill-current" />{t('phone.demo.stop')}</Button>
      </div>
    </div>
  );
}

export function DemoScreen() {
  const { t, lang } = useI18n();
  const mode = useApp(s => s.mode);
  const running = useApp(s => s.replayRunning);
  useApp(s => s.replay);   // re-render when the business (and its scenarios) changes

  if (mode !== 'demo') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-violet-500/12 text-violet-600 dark:text-violet-300"><PlayCircle className="size-7" /></span>
        <p className="text-[13.5px] leading-relaxed text-fg-2">{t('phone.demo.needsDemo')}</p>
        {demoEnabled() && <Button variant="primary" size="sm" onClick={() => switchMode('demo')}><PlayCircle />{t('phone.switchToDemo')}</Button>}
      </div>
    );
  }
  if (running) return <Playing id={running} />;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pt-3 pb-2">
        <div className="text-[15px] font-semibold tracking-tight text-fg">{t('phone.demo.title')}</div>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{t('phone.demo.hint')}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <div className="grid gap-2">
          {Replay.scenarios().map(sc => {
            const chat = sc.channel === 'chat' || sc.id === 'chat';
            const needs = sc.needs || {};
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => startScenario(sc.id)}
                className="group rounded-xl border border-line bg-surface p-3 text-left transition hover:border-teal-500/50 hover:shadow-card focus-visible:ring-2 focus-visible:ring-teal-500/40 focus-visible:outline-none"
              >
                <div className="flex items-center gap-2">
                  <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg [&_svg]:size-3.5',
                    chat ? 'bg-violet-500/12 text-violet-600 dark:text-violet-300' : 'bg-teal-500/12 text-teal-700 dark:text-teal-300')}>
                    {chat ? <MessageSquareText /> : <Phone />}
                  </span>
                  <span className="min-w-0 flex-1 text-[13px] leading-tight font-semibold text-fg">{scenarioLabel(sc, lang)}</span>
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 text-fg-2 transition group-hover:bg-teal-600 group-hover:text-white">
                    <Play className="size-3.5 fill-current" />
                  </span>
                </div>
                {scenarioDescription(sc.id, lang) && <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">{scenarioDescription(sc.id, lang)}</p>}
                {(needs.operation_mode || needs.admin_availability) && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {needs.operation_mode && <Badge tone="violet" className="text-[10.5px]">{t(`opmode.${needs.operation_mode}` as 'opmode.copilot')}</Badge>}
                    {needs.admin_availability && <Badge className="text-[10.5px]">{t(`avail.${needs.admin_availability}` as 'avail.busy')}</Badge>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-center border-t border-line px-4 py-2.5"><SpeedControl /></div>
    </div>
  );
}
