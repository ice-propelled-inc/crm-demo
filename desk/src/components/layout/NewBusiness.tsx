/* Add a business (Live): a copy of an existing business's data with a new name, and its own Vapi assistant. */
import { useState } from 'react';
import { ArchiveRestore, Plus } from 'lucide-react';
import { useApp } from '@/store/app';
import { archiveBusiness, createBusiness } from '@/store/actions';
import { useI18n } from '@/i18n';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { BizIcon, BIZ_ICONS } from '@/components/BizIcon';

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);

export function NewBusinessDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t, lang } = useI18n();
  const businesses = useApp(s => s.businesses);
  const archived = useApp(s => s.archived);
  const current = useApp(s => s.business);
  const [label, setLabel] = useState('');
  const [labelRu, setLabelRu] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [from, setFrom] = useState('');
  const [icon, setIcon] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const name = (b: { label: string; label_ru?: string | null }) => (lang === 'ru' && b.label_ru) || b.label;
  const theId = idTouched ? id : slug(label);
  const template = from || current?.id || businesses[0]?.id || 'dental';

  const submit = async () => {
    setBusy(true);
    const ok = await createBusiness({
      id: theId, label: label.trim(), label_ru: labelRu.trim() || undefined, icon: icon || undefined, from: template,
      owner_email: ownerEmail.trim().toLowerCase(),
    });
    setBusy(false);
    if (ok) {
      onOpenChange(false);
      setLabel(''); setLabelRu(''); setId(''); setIdTouched(false); setIcon(''); setOwnerEmail('');
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('biz.add')} description={t('biz.addHelp')} className="max-w-lg">
      <div className="grid gap-3">
        <Field label={t('biz.name')}>
          <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="Green Leaf Cleaning" autoFocus />
        </Field>
        <Field label={t('biz.nameRu')}><Input value={labelRu} onChange={e => setLabelRu(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('biz.id')} hint={t('biz.idHelp')}>
            <Input value={theId} onChange={e => { setIdTouched(true); setId(e.target.value.toLowerCase()); }} className="font-mono text-[12.5px]" />
          </Field>
          <Field label={t('biz.icon')}>
            <Select value={icon} onChange={e => setIcon(e.target.value)}>
              <option value="">{t('biz.iconDefault')}</option>
              {Object.keys(BIZ_ICONS).map(k => <option key={k} value={k}>{k}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={t('biz.ownerEmail')} hint={t('biz.ownerHelp')}>
          <Input type="email" value={ownerEmail} placeholder="owner@example.com" onChange={e => setOwnerEmail(e.target.value)} />
        </Field>
        <Field label={t('biz.template')} hint={t('biz.templateHelp')}>
          <Select value={template} onChange={e => setFrom(e.target.value)}>
            {businesses.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={busy || !label.trim() || !/^[a-z0-9_-]{1,32}$/.test(theId) || !ownerEmail.includes('@')} onClick={submit}>
            <Plus />{busy ? t('biz.creating') : t('biz.create')}
          </Button>
        </div>

        {archived.length > 0 && (
          <div className="mt-2 border-t border-line pt-3">
            <div className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t('biz.archivedList')}</div>
            <ul className="grid gap-1.5">
              {archived.map(b => (
                <li key={b.id} className="flex items-center gap-2.5">
                  <BizIcon id={b.id} icon={b.icon} size={26} className="rounded-lg" />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-fg">{name(b)}</span>
                  <Button size="sm" variant="ghost" onClick={async () => { if (await archiveBusiness(b.id, false)) onOpenChange(false); }}>
                    <ArchiveRestore />{t('biz.unarchive')}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
