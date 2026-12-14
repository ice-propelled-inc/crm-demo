/* Conversations: call recordings, transcripts, chat histories and the notifications sent. */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AudioLines, Bell, ChevronDown, Download, Mail, MessageSquareText, MessagesSquare, Phone, Smartphone } from 'lucide-react';
import { useApp } from '@/store/app';
import { useI18n } from '@/i18n';
import { useLabels, useRole } from '@/hooks';
import { MAX_SCORE, QualityPanel } from './Quality';
import { navigate } from '@/lib/router';
import { callFn } from '@/live/api';
import { saveBlob } from '@/lib/transcripts';
import { toast } from 'sonner';
import { actorOf, isChat, reasonLabel, statusLabel } from '@/lib/labels';
import { fmtDuration } from '@/lib/time';
import { cn } from '@/lib/cn';
import { Avatar, Badge, Button, Card, CardHeader, Empty, PageHead, Segmented, Tip } from '@/components/ui';
import { OUTCOME_TONE, STATUS_TONE } from './Overview';
import { Turn } from './Live';
import { FilterBar, ListGrid, ListHead, SearchInput, listBody, listRow, rowAction, rowFull, rowMeta } from './common';

type ChannelF = 'all' | 'phone' | 'chat';
type ActorF = 'all' | 'ai' | 'staff';
const COLS = '@3xl:grid-cols-[minmax(7rem,1.5fr)_auto_minmax(5rem,0.8fr)_minmax(6rem,1.2fr)_auto_auto]';
const NOTIF_COLS = '@3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]';

// Vapi keeps its recordings in a private bucket: the stored URL does not open. The backend gives a signed URL
// that expires soon, so the page asks for it when the row opens and again before a download or after an error.
const PRIVATE_VAPI = /\.r2\.cloudflarestorage\.com\//;
const AUDIO_EXT: Record<string, string> = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mpeg': 'mp3', 'audio/webm': 'webm', 'audio/mp4': 'm4a' };

function Recording({ callId, url, label, file }: { callId: string; url: string; label: string; file: string }) {
  const { t } = useI18n();
  const vapi = PRIVATE_VAPI.test(url);
  const twilio = url.includes('api.twilio.com');
  const [src, setSrc] = useState(vapi ? '' : url);
  const [retried, setRetried] = useState(false);
  const [busy, setBusy] = useState(false);
  const link = async () => (vapi ? (await callFn<{ url: string }>('admin', { action: 'recording-link', call_id: callId })).url : url);

  useEffect(() => {
    if (vapi) link().then(setSrc, e => toast.error((e as Error).message));
  }, [callId, url]); // eslint-disable-line react-hooks/exhaustive-deps

  const onError = () => {
    if (!vapi || retried) return;
    setRetried(true);
    link().then(setSrc, () => undefined);
  };

  const save = async () => {
    setBusy(true);
    let target = '';
    try {
      target = await link();
      // no-store: the player may have the same file cached without the CORS header.
      const res = await fetch(target, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const ext = AUDIO_EXT[blob.type.split(';')[0]] || target.split('?')[0].split('.').pop() || 'audio';
      saveBlob(`${file}.${ext}`, blob);
    } catch (e) {
      // The file host may not allow a read from the page: open the file in a new tab, the browser saves or plays it.
      if (target) window.open(target, '_blank', 'noopener');
      else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted">{label}</span>
      <div className="flex items-center gap-1">
        <audio controls preload="none" src={src || undefined} onError={onError} className="h-9 max-w-full" />
        {!twilio && (
          <Tip content={t('conv.rec.download')}>
            <Button variant="ghost" size="icon-sm" onClick={save} disabled={busy} aria-label={t('conv.rec.download')}><Download /></Button>
          </Tip>
        )}
      </div>
    </div>
  );
}

export function Conversations() {
  const { t, tk, lang, fmt } = useI18n();
  const L = useLabels();
  const config = useApp(s => s.config)!;
  const calls = useApp(s => s.calls);
  const messages = useApp(s => s.messages);
  const states = useApp(s => s.states);
  const appointments = useApp(s => s.appointments);
  const notifications = useApp(s => s.notifications);
  const settings = useApp(s => s.settings)!;
  const [q, setQ] = useState('');
  const [channel, setChannel] = useState<ChannelF>('all');
  const [actor, setActor] = useState<ActorF>('all');
  const [open, setOpen] = useState<string | null>(null);
  const dataMode = useApp(s => s.mode);
  const role = useRole();
  const canScore = dataMode === 'live' && role === 'owner';
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSel(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else if (next.size < MAX_SCORE) next.add(id);
    return next;
  });

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return Object.values(calls)
      .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))
      .filter(c => channel === 'all' || (c.channel || 'phone') === channel)
      .filter(c => actor === 'all' || actorOf(messages[c.id]) === actor)
      .filter(c => !needle || [c.phone, states[c.id]?.fields?.name].some(v => String(v || '').toLowerCase().includes(needle)));
  }, [calls, messages, states, q, channel, actor]);

  const names: Record<string, string> = { ai: t('phone.status.ai'), admin: L('admin'), caller: L('customer'), system: '' };
  const notifOff = settings.notifications.channel === 'off';

  return (
    <div>
      <PageHead title={t('conv.title')} sub={t('conv.sub')} />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder={t('conv.search')} />
        <Segmented<ChannelF> value={channel} onChange={setChannel} options={[
          { value: 'all', label: t('conv.all') },
          { value: 'phone', label: t('conv.calls'), icon: <Phone /> },
          { value: 'chat', label: t('conv.chats'), icon: <MessageSquareText /> },
        ]} />
        <Segmented<ActorF> value={actor} onChange={setActor} options={[
          { value: 'all', label: t('conv.all') },
          { value: 'ai', label: t('conv.aiLed') },
          { value: 'staff', label: t('conv.staffLed') },
        ]} />
      </FilterBar>

      {canScore && <QualityPanel calls={calls} selected={sel} visible={list.map(c => c.id)} onSelect={setSel} />}

      <Card className="mb-5 overflow-hidden">
        <CardHeader icon={<MessagesSquare />} title={t('conv.history')} right={<Badge>{list.length}</Badge>} />
        <ListGrid cols={COLS}>
          <ListHead>
            <span>{L('customer')}</span><span>{t('conv.col.actor')}</span><span>{t('conv.col.status')}</span>
            <span>{t('conv.col.outcome')}</span><span>{L('booking')}</span><span />
          </ListHead>
          {list.length === 0 && <Empty className={rowFull} icon={<MessagesSquare />} title={t('conv.empty')}>{t('ov.noData')}</Empty>}
          <ul className={listBody}>
            {list.map(c => {
              const name = states[c.id]?.fields?.name;
              const appt = Object.values(appointments).find(a => a.call_id === c.id);
              const isOpen = open === c.id;
              const ai = actorOf(messages[c.id]) === 'ai';
              return (
                <Fragment key={c.id}>
                  <li className={cn(listRow, 'transition-colors', isOpen ? 'bg-surface-2' : 'hover:bg-surface-2/60')}>
                    <div className="flex min-w-0 items-center gap-3">
                      {canScore && (
                        <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggle(c.id)} aria-label={t('q.select')}
                          className="size-4 shrink-0 cursor-pointer accent-violet-600" />
                      )}
                      <Avatar text="" size={34} seed={c.id} icon={isChat(c) ? <MessageSquareText /> : <Phone />}
                        className={isChat(c) ? 'from-violet-400 to-indigo-500' : 'from-teal-400 to-emerald-500'} />
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-medium text-fg">{name || c.phone || t('live.chatVisitor')}</div>
                        <div className="truncate text-xs text-muted tnum">{name && c.phone ? `${c.phone} · ` : ''}{fmt.stamp(c.started_at)}</div>
                      </div>
                    </div>
                    <div className={rowMeta}>
                      <div><Badge tone={ai ? 'violet' : 'sky'}>{ai ? t('conv.aiLed') : t('conv.staffLed')}</Badge></div>
                      <div className="text-[13px] text-fg-2 tnum">
                      {c.status === 'ended'
                        ? t('conv.ended', { d: c.ended_at ? fmtDuration(new Date(c.ended_at).getTime() - new Date(c.started_at).getTime()) : '—' })
                        : <Badge tone="green" dot>{t('conv.active')}</Badge>}
                      </div>
                      <div className="min-w-0">
                      {c.outcome ? <Badge tone={OUTCOME_TONE[c.outcome] || 'gray'}>{tk(`outcome.${c.outcome}`, c.outcome)}</Badge> : <span className="text-muted">—</span>}
                      {c.handoff_reason && <div className="mt-1 truncate text-xs text-muted" title={reasonLabel(config, c.handoff_reason)}>{reasonLabel(config, c.handoff_reason)}</div>}
                      </div>
                      <div>{appt ? <Badge tone={STATUS_TONE[appt.status] || 'gray'}>{statusLabel(config, appt.status, lang)}</Badge> : <span className="text-muted">—</span>}</div>
                    </div>
                    <div className={cn('flex items-center gap-1 @3xl:justify-end', rowAction)}>
                      <Button variant="ghost" size="xs" onClick={() => { useApp.setState({ activeCallId: c.id }); navigate('live'); }}>
                        <AudioLines />{t('conv.open')}
                      </Button>
                      <Tip content={isOpen ? t('conv.hide') : t('conv.transcript')}>
                        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}
                          aria-label={isOpen ? t('conv.hide') : t('conv.transcript')}>
                          <ChevronDown className={cn('transition', isOpen && 'rotate-180')} />
                        </Button>
                      </Tip>
                    </div>
                  </li>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.li initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className={cn('overflow-hidden bg-surface-2', rowFull)}>
                        <div className="grid gap-3 px-4 pt-1 pb-4">
                          {(c.recording_url || c.admin_recording_url) && (
                            <div className="flex flex-wrap gap-3">
                              {c.recording_url && (
                                <Recording callId={c.id} url={c.recording_url} file={`${c.business || 'call'}-${c.started_at.slice(0, 16).replace(/[T:]/g, '-')}-ai`}
                                  label={c.twilio_call_sid ? t('conv.rec.call') : t('conv.rec.ai')} />
                              )}
                              {c.admin_recording_url && (
                                <Recording callId={c.id} url={c.admin_recording_url} file={`${c.business || 'call'}-${c.started_at.slice(0, 16).replace(/[T:]/g, '-')}-admin`}
                                  label={t('conv.rec.admin', { admin: L('admin') })} />
                              )}
                            </div>
                          )}
                          <div className="max-h-[420px] overflow-y-auto rounded-xl border border-line bg-surface p-4">
                            {messages[c.id]?.length
                              ? <div className="flex flex-col gap-3">{messages[c.id].map((m, i) => <Turn key={m.id ?? i} m={m} names={names} />)}</div>
                              : <div className="text-center text-[13px] text-muted">{t('live.noMessages')}</div>}
                          </div>
                        </div>
                      </motion.li>
                    )}
                  </AnimatePresence>
                </Fragment>
              );
            })}
          </ul>
        </ListGrid>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader icon={<Bell />} title={t('notif.title')}
          right={<Badge tone={notifOff ? 'gray' : 'green'}>{notifOff ? t('notif.off') : settings.notifications.channel.toUpperCase()}</Badge>} />
        {notifications.length === 0 ? (
          <div className="border-t border-line px-4 py-8 text-center text-[13px] text-muted">{t('notif.empty')}</div>
        ) : (
          <ListGrid cols={NOTIF_COLS}>
            <ul className={cn(listBody, 'border-t border-line')}>
              {notifications.map((n, i) => {
                const a = n.appointment_id ? appointments[n.appointment_id] : undefined;
                const tone = n.status === 'sent' ? 'green' : n.status === 'failed' ? 'red' : 'violet';
                return (
                  <li key={n.id ?? i} className="grid gap-x-4 gap-y-1.5 px-4 py-3 @3xl:col-span-full @3xl:grid-cols-subgrid @3xl:items-center">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-3 text-fg-2 [&_svg]:size-3.5">{n.channel === 'email' ? <Mail /> : <Smartphone />}</span>
                        <span className="text-[13px] font-medium text-fg">{tk(`event.${n.event}`, n.event)}</span>
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{n.text}</p>
                    </div>
                    <div className="text-[12.5px] text-fg-2">
                      <div className="truncate">{a?.name || '—'}</div>
                      <div className="truncate text-xs text-muted">{a?.start ? fmt.shortDateTime(a.start) : ''}</div>
                    </div>
                    <div className="truncate text-[12.5px] text-fg-2">{n.channel.toUpperCase()} · {n.recipient || '—'}</div>
                    <div className="flex flex-col items-start gap-1 @3xl:items-end">
                      <Badge tone={tone}>{tk(`notif.status.${n.status}`, n.status)}</Badge>
                      <span className="text-[11px] text-muted tnum">{fmt.stamp(n.created_at)}</span>
                      {n.error && <span className="text-[11px] text-rose-600 dark:text-rose-400">{n.error}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </ListGrid>
        )}
      </Card>
    </div>
  );
}
