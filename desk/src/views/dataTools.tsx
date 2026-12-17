/* Shared parts of the data editors: the save bar, the version history and the prompt preview. */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorText } from '@/lib/query';
import { FileText, History, RotateCcw, Save } from 'lucide-react';
import { useApp } from '@/store/app';
import { loadHistory, previewPrompt, restoreVersion, saveBusinessData } from '@/store/actions';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { usePhoneOpen, usePlatformAdmin, useRole } from '@/hooks';
import { Badge, Button, Modal, Segmented } from '@/components/ui';
import type { AgentConfig, Harness, HistoryVersion, Schedule } from '@/types';

export type Draft = { config: AgentConfig; schedule: Schedule };

/** Change the business data draft (created from the current data on the first change). */
export function update(fn: (d: Draft) => void) {
  const s = useApp.getState();
  const next = structuredClone(s.dataDraft || { config: s.config!, schedule: s.schedule! });
  fn(next);
  useApp.setState({ dataDraft: next, dataDirty: true });
}

/** The current draft or the saved data. */
export function useDraft(): Draft {
  const config = useApp(s => s.config)!;
  const schedule = useApp(s => s.schedule)!;
  const draft = useApp(s => s.dataDraft);
  return draft || { config, schedule };
}

/** Sticky bar: unsaved changes of the business data draft. */
export function DataSaveBar() {
  const { t } = useI18n();
  const draft = useApp(s => s.dataDraft);
  const phoneOpen = usePhoneOpen();
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try { await saveBusinessData(draft); } finally { setSaving(false); }
  };
  return (
    // Above the floating phone button while the phone panel is closed.
    <div className={cn('pointer-events-none sticky z-20 mt-5 flex justify-end', phoneOpen ? 'bottom-4' : 'bottom-20')}>
      <div className={cn('pointer-events-auto flex items-center gap-2 rounded-2xl border border-line bg-surface/95 p-2 pl-4 shadow-pop backdrop-blur transition',
        draft ? 'opacity-100' : 'opacity-0 translate-y-2 pointer-events-none')}>
        <Badge tone="amber" dot pulse>{t('data.unsaved')}</Badge>
        <Button variant="ghost" onClick={() => useApp.setState({ dataDraft: null, dataDirty: false, faqResolved: [] })}>{t('data.discard')}</Button>
        <Button variant="primary" onClick={save} disabled={saving}><Save />{saving ? t('data.saving') : t('data.save')}</Button>
      </div>
    </div>
  );
}

/** Saved versions with restore. business "*" = the shared harness. */
export function HistoryDialog({ business, open, onOpenChange, onRestored }: {
  business: string; open: boolean; onOpenChange: (v: boolean) => void; onRestored?: () => void;
}) {
  const { t, fmt } = useI18n();
  const histQ = useQuery({ queryKey: ['history', business], queryFn: () => loadHistory(business), enabled: open, staleTime: 0 });
  const list = histQ.data;
  const error = errorText(histQ.error);
  const [busy, setBusy] = useState<number | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [ch, setCh] = useState<'phone' | 'chat'>('phone');
  const [ask, setAsk] = useState<HistoryVersion | null>(null);
  // Owner of the business (or platform admin for the shared harness): rollback. Other users: read only.
  const role = useRole();
  const platform = usePlatformAdmin();
  const canRestore = business === '*' ? platform : role === 'owner';
  useEffect(() => {
    if (!open) return;
    setShown(null); setAsk(null);
  }, [open, business]);
  const note = (n: string | null) => {
    const m = n?.match(/^restored #(\d+)$/);
    if (m) return t('hist.note.restored', { id: m[1] });
    return n && ['saved', 'created', 'reset', 'harness', 'harness restored'].includes(n) ? t(`hist.note.${n.replace(' ', '_')}` as 'hist.note.saved') : n || '';
  };
  const restore = async (v: HistoryVersion) => {
    setAsk(null);
    setBusy(v.id);
    const ok = await restoreVersion(business, v.id);
    setBusy(null);
    if (ok) { onOpenChange(false); onRestored?.(); }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('hist.title')} description={t(business === '*' ? 'hist.help' : 'hist.helpPrompt')} className="max-w-3xl">
      {error && <p className="text-[13px] text-rose-600">{error}</p>}
      {!list && !error && <p className="text-[13px] text-muted">{t('common.loading')}</p>}
      {list && !list.length && <p className="text-[13px] text-muted">{t('hist.empty')}</p>}
      {list && list.length > 0 && (
        <ul className="grid grid-cols-1 max-h-[65vh] gap-1 overflow-y-auto">
          {list.map((v, i) => (
            <li key={v.id} className="rounded-lg px-2 py-1.5 hover:bg-surface-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs text-muted tnum">#{v.id}</span>
                <span className="min-w-0 flex-1 text-[13px] text-fg">
                  {fmt.stamp(v.created_at)} <span className="text-muted">· {note(v.note)}</span>
                </span>
                {(v.prompt_phone || v.prompt_chat) && (
                  <Button size="sm" variant="ghost" onClick={() => setShown(shown === v.id ? null : v.id)} aria-expanded={shown === v.id}>
                    <FileText />{shown === v.id ? t('hist.hidePrompt') : t('hist.showPrompt')}
                  </Button>
                )}
                {i === 0
                  ? <Badge tone="teal">{t('hist.current')}</Badge>
                  : canRestore && (
                    <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => (v.differs ? setAsk(v) : restore(v))}>
                      <RotateCcw />{busy === v.id ? t('data.saving') : t('hist.restore')}
                    </Button>
                  )}
              </div>
              {ask?.id === v.id && (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 p-2 text-[12.5px] text-amber-800 dark:text-amber-200">
                  <span className="min-w-0 flex-1">{t('hist.differs')}</span>
                  <Button size="sm" variant="ghost" onClick={() => setAsk(null)}>{t('common.cancel')}</Button>
                  <Button size="sm" onClick={() => restore(v)}><RotateCcw />{t('hist.restore')}</Button>
                </div>
              )}
              {shown === v.id && (
                <div className="mt-2">
                  <Segmented<'phone' | 'chat'> value={ch} onChange={setCh} size="sm" className="mb-2"
                    options={[{ value: 'phone', label: t('preview.phone') }, { value: 'chat', label: t('preview.chat') }]} />
                  <pre className="max-h-[45vh] overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-fg-2 ring-1 ring-line">
                    {(ch === 'phone' ? v.prompt_phone : v.prompt_chat) || t('hist.noPrompt')}
                  </pre>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function HistoryButton({ business, onRestored }: { business: string; onRestored?: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}><History />{t('hist.title')}</Button>
      <HistoryDialog business={business} open={open} onOpenChange={setOpen} onRestored={onRestored} />
    </>
  );
}

/** The prompts the current draft gives, before saving. */
export function PromptPreview({ open, onOpenChange, shared }: { open: boolean; onOpenChange: (v: boolean) => void; shared?: Partial<Harness> }) {
  const { t } = useI18n();
  const d = useDraft();
  const business = useApp(s => s.business?.id);
  const [ch, setCh] = useState<'phone' | 'chat'>('phone');
  // The same draft gives the same prompts: a new request only after a change.
  const q = useQuery({ queryKey: ['preview', business, d, shared], queryFn: () => previewPrompt(d, shared), enabled: open, staleTime: Infinity, gcTime: 60_000 });
  const out = q.data;
  const error = errorText(q.error);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('preview.title')} description={t('preview.help')} className="max-w-3xl">
      <Segmented<'phone' | 'chat'> value={ch} onChange={setCh} size="sm" className="mb-3"
        options={[{ value: 'phone', label: t('preview.phone') }, { value: 'chat', label: t('preview.chat') }]} />
      {error && <p className="text-[13px] text-rose-600">{error}</p>}
      {!out && !error && <p className="text-[13px] text-muted">{t('common.loading')}</p>}
      {out && (
        <pre className="max-h-[65vh] overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-fg-2 ring-1 ring-line">
          {out[ch]}
        </pre>
      )}
    </Modal>
  );
}
