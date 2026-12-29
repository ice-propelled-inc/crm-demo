/* Business data → catalog (the breeder's puppies): photo, sex, colour, age, price, status. The owner edits it in the
   data draft; saving rebuilds the AI prompt, which lists the items that are not sold. Photos: Live only. */
import { useRef, useState } from 'react';
import { ImagePlus, PawPrint, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/store/app';
import { uploadPhoto } from '@/store/actions';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, Segmented, Select, Textarea, type Tone } from '@/components/ui';
import type { CatalogItem, CatalogStatus } from '@/types';
import { update, useDraft } from './dataTools';

export const CATALOG_STATUSES: CatalogStatus[] = ['available', 'reserved', 'coming', 'sold'];
export const CATALOG_TONE: Record<CatalogStatus, Tone> = { available: 'green', reserved: 'amber', coming: 'sky', sold: 'gray' };

/** "10 weeks" from the birth date (days below 2 weeks, months from 6 months). */
export function useAge() {
  const { t } = useI18n();
  return (birth?: string) => {
    if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return '';
    const days = Math.floor((Date.now() - Date.parse(`${birth}T00:00:00`)) / 86_400_000);
    if (days < 0) return t('catalog.age.unborn');
    if (days < 14) return t('catalog.age.days', { n: days });
    if (days < 182) return t('catalog.age.weeks', { n: Math.floor(days / 7) });
    return t('catalog.age.months', { n: Math.floor(days / 30.4) });
  };
}

function Photo({ src, className }: { src?: string; className?: string }) {
  return src
    ? <img src={src} alt="" loading="lazy" className={cn('object-cover', className)} />
    : <span className={cn('grid place-items-center bg-surface-3 text-muted', className)}><PawPrint className="size-8 opacity-50" /></span>;
}

function ItemEditor({ index, onClose }: { index: number; onClose: () => void }) {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const d = useDraft();
  const item = d.config.catalog?.[index];
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!item) return null;
  const set = (fn: (x: CatalogItem) => void) => update(x => { fn(x.config.catalog![index]); });
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const url = await uploadPhoto(f);
      set(x => { x.photo = url; });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  };
  return (
    <Modal open onOpenChange={v => { if (!v) onClose(); }} title={item.name || t('catalog.new')} className="max-w-lg">
      <div className="grid gap-3">
        <div className="flex items-center gap-3">
          <Photo src={item.photo} className="size-24 shrink-0 rounded-xl" />
          <div className="grid gap-1.5">
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => pick(e.target.files?.[0])} />
            <Button size="sm" disabled={mode !== 'live' || busy} onClick={() => file.current?.click()}><ImagePlus />{busy ? t('common.loading') : t('catalog.photo')}</Button>
            {item.photo && <Button size="sm" variant="ghost" onClick={() => set(x => { delete x.photo; })}>{t('catalog.photoRemove')}</Button>}
            <span className="text-xs text-muted">{mode === 'live' ? t('catalog.photoHelp') : t('catalog.photoLive')}</span>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('catalog.name')}><Input value={item.name} onChange={e => set(x => { x.name = e.target.value; })} /></Field>
          <Field label={t('catalog.breed')}><Input value={item.breed || ''} onChange={e => set(x => { x.breed = e.target.value; })} /></Field>
          <Field label={t('catalog.sex')}>
            <Select value={item.sex || ''} onChange={e => set(x => { x.sex = e.target.value as CatalogItem['sex']; })}>
              <option value="">—</option>
              <option value="male">{t('catalog.sex.male')}</option>
              <option value="female">{t('catalog.sex.female')}</option>
            </Select>
          </Field>
          <Field label={t('catalog.colour')}><Input value={item.colour || ''} onChange={e => set(x => { x.colour = e.target.value; })} /></Field>
          <Field label={t('catalog.birth')}><Input type="date" value={item.birth_date || ''} onChange={e => set(x => { x.birth_date = e.target.value; })} /></Field>
          <Field label={t('catalog.price')}><Input type="number" min={0} value={item.price ?? ''} onChange={e => set(x => { x.price = e.target.value === '' ? undefined : Number(e.target.value); })} /></Field>
        </div>
        <Field group label={t('catalog.status')}>
          <Segmented<CatalogStatus> value={item.status} onChange={v => set(x => { x.status = v; })}
            className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
            options={CATALOG_STATUSES.map(s => ({ value: s, label: t(`catalog.status.${s}`) }))} />
        </Field>
        <Field label={t('catalog.note')} hint={t('catalog.noteHelp')}>
          <Textarea rows={2} value={item.note || ''} onChange={e => set(x => { x.note = e.target.value; })} className="text-[12.5px]" />
        </Field>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" className="text-rose-600" onClick={() => { update(x => { x.config.catalog!.splice(index, 1); }); onClose(); }}><Trash2 />{t('data.remove')}</Button>
          <Button variant="primary" onClick={onClose}>{t('catalog.done')}</Button>
        </div>
      </div>
    </Modal>
  );
}

export function Catalog({ title, owner }: { title: string; owner: boolean }) {
  const { t } = useI18n();
  const d = useDraft();
  const age = useAge();
  const items = d.config.catalog || [];
  const [open, setOpen] = useState<number | null>(null);
  const add = () => {
    update(x => { (x.config.catalog ||= []).push({ id: `p${Date.now().toString(36)}`, name: '', status: 'available' }); });
    setOpen(items.length);
  };
  return (
    <Card>
      <CardHeader icon={<PawPrint />} title={title} sub={t('catalog.sub')} right={owner ? <Button size="sm" onClick={add}><Plus />{t('data.add')}</Button> : undefined} />
      {items.length ? (
        <div className="grid gap-3 border-t border-line p-4 [grid-template-columns:repeat(auto-fill,minmax(180px,1fr))]">
          {items.map((x, i) => (
            <button key={x.id || i} type="button" disabled={!owner} onClick={() => setOpen(i)}
              className={cn('overflow-hidden rounded-xl border border-line bg-surface-2 text-left transition hover:-translate-y-px hover:border-line-strong hover:shadow-pop focus-visible:ring-2 focus-visible:ring-teal-500/40 focus-visible:outline-none', x.status === 'sold' && 'opacity-60')}>
              <Photo src={x.photo} className="aspect-[4/3] w-full" />
              <div className="grid gap-1 p-3">
                <span className="truncate text-[14px] font-semibold text-fg">{x.name || <span className="text-muted italic">{t('catalog.new')}</span>}</span>
                <span className="truncate text-xs text-muted">{[x.sex && t(`catalog.sex.${x.sex}`), x.colour, age(x.birth_date)].filter(Boolean).join(' · ') || '—'}</span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <Badge tone={CATALOG_TONE[x.status]} dot pulse={false}>{t(`catalog.status.${x.status}`)}</Badge>
                  {x.price !== undefined && <span className="text-[13px] font-semibold text-fg tnum">{x.price}</span>}
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <Empty className="border-t border-line py-10" icon={<PawPrint />} title={t('catalog.empty')}>{t('catalog.emptyText')}</Empty>
      )}
      {open !== null && <ItemEditor index={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
