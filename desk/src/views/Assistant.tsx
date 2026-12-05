/* AI assistant: operation mode, routing, guardrails and customer notifications. */
import { useState } from 'react';
import { Bell, Check, Route, ShieldCheck, Sparkles, Timer as TimerIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useApp, canHandOff, firstResponder } from '@/store/app';
import { saveSettings } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels } from '@/hooks';
import { lower } from '@/lib/labels';
import { clone } from '@/lib/settings';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader, Input, PageHead, Segmented, Select, Switch, Textarea } from '@/components/ui';
import type { Availability, NotificationSettings, OperationMode } from '@/types';

const MODES: OperationMode[] = ['copilot', 'overflow', 'autonomous'];
const EVENTS = ['booked', 'rescheduled', 'cancelled', 'reminder'] as const;

export function Assistant() {
  const { t, lang } = useI18n();
  const L = useLabels();
  const config = useApp(s => s.config)!;
  const settings = useApp(s => s.settings)!;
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
  const rules = Object.values(config.rules).flatMap(v => (Array.isArray(v) ? v : [v]));
  const modeInfo = (id: OperationMode) => config.settings?.operation_modes?.find(m => m.id === id);

  const save = async () => {
    if (!draft) return;
    if (await saveSettings({ notifications: clone(draft) })) {
      setDraft(null);
      toast.success(t('asst.notifSaved'));
    }
  };

  return (
    <div className="grid gap-4">
      <PageHead title={t('asst.title')} sub={t('asst.sub', { customer: lower(L('customer')) })} />

      <Card>
        <CardHeader icon={<Sparkles />} title={t('asst.mode')} right={<Badge tone="teal">{t(`opmode.${settings.operation_mode}` as 'opmode.copilot')}</Badge>} />
        <div role="radiogroup" aria-label={t('asst.mode')} className="grid gap-3 px-4 pb-4 @4xl:grid-cols-3">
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
                className={cn('relative rounded-xl border p-4 text-left transition focus-visible:ring-2 focus-visible:ring-teal-500/40 focus-visible:outline-none',
                  on ? 'border-teal-500/60 bg-teal-500/6 shadow-card ring-1 ring-teal-500/30' : 'border-line bg-surface hover:border-line-strong')}
              >
                <div className="flex items-center gap-2.5">
                  <span className={cn('grid size-5 shrink-0 place-items-center rounded-full border-2 transition', on ? 'border-teal-600 bg-teal-600 text-white' : 'border-line-strong')}>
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

      <div className="grid gap-4 @4xl:grid-cols-2">
        <div className="grid content-start gap-4">
          <Card>
            <CardHeader icon={<Route />} title={t('asst.routing')}
              right={<Badge tone={canHandOff(settings) ? 'green' : 'amber'} dot pulse={false}>{t(`avail.${settings.admin_availability}` as 'avail.busy')}</Badge>} />
            <div className="grid gap-4 px-4 pb-4">
              <div className="grid gap-1.5">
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

          <Card>
            <CardHeader icon={<ShieldCheck />} title={t('asst.guardrails')} right={<Badge tone="violet">{t('asst.readOnly')}</Badge>} />
            <div className="grid gap-4 px-4 pb-4">
              <div>
                <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t('asst.triggers')}</div>
                <ul className="grid gap-1.5">
                  {config.handoff.triggers.map(tr => (
                    <li key={tr.id} className="flex items-start gap-2 text-[13px] leading-relaxed text-fg-2">
                      <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', tr.urgent ? 'bg-rose-500' : 'bg-amber-500')} />
                      <span>{tr.description}{tr.urgent && <Badge tone="red" className="ml-1.5 align-middle">{t('asst.urgent')}</Badge>}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t('asst.rules')}</div>
                <ul className="grid gap-1.5">
                  {rules.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-fg-2">
                      <Check className="mt-1 size-3.5 shrink-0 text-teal-600 dark:text-teal-400" />{r}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader icon={<Bell />} title={t('asst.notifications')}
            right={<Badge tone={n.channel === 'off' ? 'gray' : 'green'}>{n.channel === 'off' ? t('asst.off') : n.channel.toUpperCase()}</Badge>} />
          <div className="grid gap-4 px-4 pb-4">
            <label className="grid max-w-[220px] gap-1.5">
              <span className="text-xs font-medium text-muted">{t('asst.channel')}</span>
              <Select value={n.channel} onChange={e => edit(d => { d.channel = e.target.value; })}>
                {['off', 'sms', 'email'].map(c => <option key={c} value={c}>{c === 'off' ? t('asst.off') : c.toUpperCase()}</option>)}
              </Select>
            </label>
            <p className="text-xs leading-relaxed text-muted">{t('asst.templateHelp')}</p>
            <div className={cn('grid gap-3', n.channel === 'off' && 'opacity-60')}>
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
      </div>
    </div>
  );
}
