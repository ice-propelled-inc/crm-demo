/* Shared parts of the data editors: the save bar, the version history and the prompt preview. */
import { useEffect, useState } from 'react';
import { History, RotateCcw, Save } from 'lucide-react';
import { useApp } from '@/store/app';
import { loadHistory, previewPrompt, restoreVersion, saveBusinessData } from '@/store/actions';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { usePhoneOpen } from '@/hooks';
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
        <Button variant="ghost" onClick={() => useApp.setState({ dataDraft: null, dataDirty: false })}>{t('data.discard')}</Button>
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
  const [list, setList] = useState<HistoryVersion[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    setList(null); setError('');
    loadHistory(business).then(setList, e => setError((e as Error).message));
  }, [open, business]);
  const note = (n: string | null) => {
    const m = n?.match(/^restored #(\d+)$/);
    if (m) return t('hist.note.restored', { id: m[1] });
    return n && ['saved', 'created', 'reset'].includes(n) ? t(`hist.note.${n}` as 'hist.note.saved') : n || '';
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('hist.title')} description={t('hist.help')} className="max-w-lg">
      {error && <p className="text-[13px] text-rose-600">{error}</p>}
      {!list && !error && <p className="text-[13px] text-muted">{t('common.loading')}</p>}
      {list && !list.length && <p className="text-[13px] text-muted">{t('hist.empty')}</p>}
      {list && list.length > 0 && (
        <ul className="grid max-h-[60vh] gap-1 overflow-y-auto">
          {list.map((v, i) => (
            <li key={v.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-surface-2">
              <span className="font-mono text-xs text-muted tnum">#{v.id}</span>
              <span className="min-w-0 flex-1 text-[13px] text-fg">
                {fmt.stamp(v.created_at)} <span className="text-muted">· {note(v.note)}</span>
              </span>
              {i === 0
                ? <Badge tone="teal">{t('hist.current')}</Badge>
                : (
                  <Button size="sm" variant="ghost" disabled={busy !== null} onClick={async () => {
                    setBusy(v.id);
                    const ok = await restoreVersion(business, v.id);
                    setBusy(null);
                    if (ok) { onOpenChange(false); onRestored?.(); }
                  }}><RotateCcw />{busy === v.id ? t('data.saving') : t('hist.restore')}</Button>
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
  const [out, setOut] = useState<{ phone: string; chat: string } | null>(null);
  const [error, setError] = useState('');
  const [ch, setCh] = useState<'phone' | 'chat'>('phone');
  useEffect(() => {
    if (!open) return;
    setOut(null); setError('');
    previewPrompt(d, shared).then(setOut, e => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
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
