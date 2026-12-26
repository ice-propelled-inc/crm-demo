/* AI assistant: operation mode, routing, guardrails and customer notifications. */
import { useState } from 'react';
import { AudioLines, Bell, Check, Cpu, Eye, MessagesSquare, Route, ScrollText, Sparkles, Timer as TimerIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useApp, canHandOff, firstResponder } from '@/store/app';
import { useQuery } from '@tanstack/react-query';
import { loadVoice, saveSettings } from '@/store/actions';
import { errorText } from '@/lib/query';
import { useI18n } from '@/i18n';
import { useLabels, useRole } from '@/hooks';
import { lower } from '@/lib/labels';
import { clone } from '@/lib/settings';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader, Input, PageHead, Segmented, Select, Switch, Textarea } from '@/components/ui';
import type { Availability, NotificationSettings, OperationMode } from '@/types';
import { AgentEditor } from './AgentEditor';
import { HarnessEditor } from './HarnessEditor';
import { TranscriptExport } from './TranscriptExport';
import { DataSaveBar, HistoryButton, PromptPreview } from './dataTools';
import { ConfigTransfer } from './transferTools';

type Tab = 'mode' | 'script' | 'harness' | 'transcripts';

const MODES: OperationMode[] = ['copilot', 'overflow', 'autonomous'];
const EVENTS = ['booked', 'rescheduled', 'cancelled', 'reminder'] as const;

/** Read-only: the voice settings in Vapi. They change only with the Vapi deploy script. */
function VoiceCard() {
  const { t, fmt } = useI18n();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business!.id);
  const q = useQuery({ queryKey: ['voice', business], queryFn: () => loadVoice(business), enabled: mode === 'live' });
  const v = q.data;
  const error = errorText(q.error);
  const join = (...x: (string | number | null | undefined)[]) => x.filter(y => y !== null && y !== undefined && y !== '').join(' · ') || '—';
  const sec = (n?: number | null) => (n === null || n === undefined ? '—' : t('asst.sec', { n }));
  const rows: [string, string][] = v ? [
    [t('voice.model'), join(v.model.provider, v.model.model)],
    [t('voice.temperature'), join(v.model.temperature)],
    [t('voice.voice'), join(v.voice.provider, v.voice.voice_id, v.voice.model, v.voice.speed != null ? `×${v.voice.speed}` : null)],
    [t('voice.stt'), join(v.transcriber.provider, v.transcriber.model, v.transcriber.language)],
    [t('voice.silence'), sec(v.silence_timeout_sec)],
    [t('voice.maxDuration'), sec(v.max_duration_sec)],
    [t('voice.wait'), sec(v.wait_sec)],
    [t('voice.recording'), v.recording === null || v.recording === undefined ? '—' : v.recording ? t('voice.on') : t('voice.off')],
  ] : [];
  return (
    <Card>
      <CardHeader icon={<AudioLines />} title={t('voice.title')} right={<Badge tone="gray">{t('voice.readOnly')}</Badge>} />
      <div className="grid grid-cols-1 gap-3 px-4 pb-4">
        {mode !== 'live' && <p className="text-[13px] text-muted">{t('voice.liveOnly')}</p>}
        {mode === 'live' && error && <p className="text-[13px] text-rose-600">{error}</p>}
        {mode === 'live' && !v && !error && <p className="text-[13px] text-muted">{t('common.loading')}</p>}
        {v && (
          <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
            {rows.map(([k, val]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="min-w-0 truncate font-mono text-[12.5px] text-fg" title={val}>{val}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-xs leading-relaxed text-muted">
          {t('voice.howToChange')}{v?.updated_at ? ` ${t('voice.updated', { when: fmt.stamp(v.updated_at) })}` : ''}
        </p>
      </div>
    </Card>
  );
}

export function Assistant() {
  const { t, lang } = useI18n();
  const L = useLabels();
  const config = useApp(s => s.config)!;
  const settings = useApp(s => s.settings)!;
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business)!;
  const [tab, setTab] = useState<Tab>('mode');
  const owner = useRole() === 'owner';
  const [preview, setPreview] = useState(false);
  const [draft, setDraft] = useState<NotificationSettings | null>(null);
  const n = draft || settings.notifications;

  const edit = (fn: (d: NotificationSettings) => void) => {
    const d = clone(draft || settings.notifications);
    d.events = d.events || {};
    fn(d);
    setDraft(d);
  };
  const ev = (id: string) => n.events?.[id] || { enabled: false, template: '' };

  const ring = config.clinic.admin_ring_timeout_sec;
  const chat = config.clinic.chat_timeout_sec ?? 30;
  const admin = lower(L('admin'));
  const route = firstResponder(settings) === 'ai'
    ? t('asst.route.ai') + (canHandOff(settings) ? '' : t('asst.route.aiNoHandoff'))
    : settings.operation_mode === 'copilot'
      ? t('asst.route.copilot', { admin, ring, chat })
      : t('asst.route.overflow', { admin, ring, chat });
  const modeInfo = (id: OperationMode) => config.settings?.operation_modes?.find(m => m.id === id);

  const save = async () => {
    if (!draft) return;
    if (await saveSettings({ notifications: clone(draft) })) {
      setDraft(null);
      toast.success(t('asst.notifSaved'));
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHead title={t('asst.title')} sub={t('asst.sub', { customer: lower(L('customer')) })} actions={tab === 'script' && (
        <>
          {!owner && <Badge tone="violet">{t('role.readOnly')}</Badge>}
          <ConfigTransfer kind="ai-settings" canImport={owner} />
          {owner && mode === 'live' && <HistoryButton business={business.id} />}
          {owner && mode === 'live' && <Button variant="ghost" onClick={() => setPreview(true)}><Eye />{t('preview.title')}</Button>}
        </>
      ) || (!owner && <Badge tone="violet">{t('role.readOnly')}</Badge>)} />

      <Segmented<Tab> value={tab} onChange={setTab} className="max-w-full overflow-x-auto" options={[
        { value: 'mode', label: t('asst.tab.mode'), icon: <Sparkles /> },
        { value: 'script', label: t('asst.tab.script'), icon: <ScrollText /> },
        { value: 'harness', label: t('asst.tab.harness'), icon: <Cpu /> },
        { value: 'transcripts', label: t('asst.tab.transcripts'), icon: <MessagesSquare /> },
      ]} />

      {tab === 'script' && <fieldset disabled={!owner} className="m-0 min-w-0 border-0 p-0"><AgentEditor /></fieldset>}
      {tab === 'harness' && <HarnessEditor />}
      {tab === 'transcripts' && <TranscriptExport />}
      <PromptPreview open={preview} onOpenChange={setPreview} />

      {tab === 'mode' && (<>

      <Card>
        <CardHeader icon={<Sparkles />} title={t('asst.mode')} right={<Badge tone="teal">{t(`opmode.${settings.operation_mode}` as 'opmode.copilot')}</Badge>} />
        <div role="radiogroup" aria-label={t('asst.mode')} className="grid grid-cols-1 gap-3 px-4 pb-4 @4xl:grid-cols-3">
          {MODES.map(id => {
            const on = settings.operation_mode === id;
            const info = modeInfo(id);
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => saveSettings({ operation_mode: id })}
                disabled={!owner}
                className={cn('relative rounded-xl border p-4 text-left transition focus-visible:ring-2 focus-visible:ring-teal-500/40 focus-visible:outline-none',
                  on ? 'border-teal-500/60 bg-teal-500/6 shadow-card ring-1 ring-teal-500/30' : 'border-line bg-surface hover:border-line-strong')}
              >
                <div className="flex items-center gap-2.5">
                  <span className={cn('grid grid-cols-1 size-5 shrink-0 place-items-center rounded-full border-2 transition', on ? 'border-teal-600 bg-teal-600 text-white' : 'border-line-strong')}>
                    {on && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="text-[14px] font-semibold text-fg">{t(`opmode.${id}` as 'opmode.copilot')}</span>
                  <Badge tone={on ? 'teal' : 'gray'} className="ml-auto">{t(`asst.mode.${id}.tag` as 'asst.mode.copilot.tag')}</Badge>
                </div>
                <p className="mt-2.5 text-[12.5px] leading-relaxed text-fg-2">{t(`asst.mode.${id}.text` as 'asst.mode.copilot.text')}</p>
                {lang === 'en' && info?.chat && <p className="mt-2 text-[12px] leading-relaxed text-muted"><b className="font-semibold">{t('asst.chat')}:</b> {info.chat}</p>}
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <div className="grid grid-cols-1 content-start gap-4">
          <Card>
            <CardHeader icon={<Route />} title={t('asst.routing')}
              right={<Badge tone={canHandOff(settings) ? 'green' : 'amber'} dot pulse={false}>{t(`avail.${settings.admin_availability}` as 'avail.busy')}</Badge>} />
            <div className="grid grid-cols-1 gap-4 px-4 pb-4">
              <div className="grid grid-cols-1 gap-1.5">
                <span className="text-xs font-medium text-muted">{t('avail.label', { admin: L('admin') })}</span>
                <Segmented<Availability>
                  value={settings.admin_availability}
                  onChange={v => saveSettings({ admin_availability: v })}
                  className="flex w-full max-w-sm [&>button]:flex-1 [&>button]:justify-center"
                  options={(['available', 'busy', 'offline'] as Availability[]).map(v => ({ value: v, label: t(`avail.${v}` as 'avail.busy') }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-line">
                  <div className="flex items-center gap-1.5 text-xs text-muted"><TimerIcon className="size-3.5" />{t('asst.ringTimeout')}</div>
                  <div className="mt-1 text-lg font-semibold text-fg">{t('asst.sec', { n: ring })}</div>
                </div>
                <div className="rounded-xl bg-surface-2 p-3 ring-1 ring-line">
                  <div className="flex items-center gap-1.5 text-xs text-muted"><TimerIcon className="size-3.5" />{t('asst.chatTimeout')}</div>
                  <div className="mt-1 text-lg font-semibold text-fg">{t('asst.sec', { n: chat })}</div>
                </div>
              </div>
              <div className="flex gap-2.5 rounded-xl bg-violet-500/8 p-3 text-[13px] leading-relaxed text-fg ring-1 ring-violet-500/15">
                <Route className="mt-0.5 size-4 shrink-0 text-violet-500" />{route}
              </div>
            </div>
          </Card>
          <VoiceCard />
        </div>

        <fieldset disabled={!owner} className="m-0 min-w-0 self-start border-0 p-0">
        <Card>
          <CardHeader icon={<Bell />} title={t('asst.notifications')}
            right={<Badge tone={n.channel === 'off' ? 'gray' : 'green'}>{n.channel === 'off' ? t('asst.off') : n.channel.toUpperCase()}</Badge>} />
          <div className="grid grid-cols-1 gap-4 px-4 pb-4">
            <label className="grid grid-cols-1 max-w-[220px] gap-1.5">
              <span className="text-xs font-medium text-muted">{t('asst.channel')}</span>
              <Select value={n.channel} onChange={e => edit(d => { d.channel = e.target.value; })}>
                {['off', 'sms', 'email'].map(c => <option key={c} value={c}>{c === 'off' ? t('asst.off') : c.toUpperCase()}</option>)}
              </Select>
            </label>
            <p className="text-xs leading-relaxed text-muted">{t('asst.templateHelp')}</p>
            <div className={cn('grid grid-cols-1 gap-3', n.channel === 'off' && 'opacity-60')}>
              {EVENTS.map(id => {
                const e = ev(id);
                return (
                  <div key={id} className="rounded-xl border border-line bg-surface-2 p-3">
                    <div className="mb-2 flex items-center gap-2.5">
                      <Switch checked={e.enabled} label={t(`event.${id}`)} onCheckedChange={v => edit(d => { d.events[id] = { ...ev(id), ...d.events[id], enabled: v }; })} />
                      <span className="text-[13px] font-medium text-fg">{t(`event.${id}`)}</span>
                    </div>
                    <Textarea
                      rows={2}
                      value={e.template || ''}
                      onChange={x => edit(d => { d.events[id] = { ...ev(id), ...d.events[id], template: x.target.value }; })}
                      className="bg-surface text-[12.5px]"
                    />
                    {id === 'reminder' && (
                      <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                        {t('asst.hoursBefore')}
                        <Input type="number" min={1} max={168} value={e.hours_before ?? 24} className="h-8 w-20"
                          onChange={x => edit(d => { d.events[id] = { ...ev(id), ...d.events[id], hours_before: Number(x.target.value) }; })} />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-2">
              {draft && <Badge tone="amber">{t('data.unsaved')}</Badge>}
              <Button variant="ghost" disabled={!draft} onClick={() => setDraft(null)}>{t('asst.discard')}</Button>
              <Button variant="primary" disabled={!draft} onClick={save}>{t('asst.saveNotif')}</Button>
            </div>
          </div>
        </Card>
        </fieldset>
      </div>
      </>)}
      {(tab === 'script' || tab === 'harness') && owner && <DataSaveBar />}
    </div>
  );
}
