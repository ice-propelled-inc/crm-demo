/* Add a business (Live): a copy of an existing business's data with a new name, and its own Vapi assistant. */
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArchiveRestore, Plus } from 'lucide-react';
import { useApp } from '@/store/app';
import { archiveBusiness, createBusiness } from '@/store/actions';
import { useI18n } from '@/i18n';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { BizIcon, BIZ_ICONS } from '@/components/BizIcon';

const schema = z.object({
  label: z.string().trim().min(1),
  label_ru: z.string().trim(),
  id: z.string().regex(/^[a-z0-9_-]{1,32}$/),
  icon: z.string(),
  owner_email: z.string().trim().toLowerCase().pipe(z.email()),
  from: z.string(),
});
const EMPTY = { label: '', label_ru: '', id: '', icon: '', owner_email: '', from: '' };

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);

export function NewBusinessDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t, lang } = useI18n();
  const businesses = useApp(s => s.businesses);
  const archived = useApp(s => s.archived);
  const current = useApp(s => s.business);
  const { register, handleSubmit, setValue, getFieldState, reset, watch, formState } = useForm({
    resolver: zodResolver(schema), mode: 'onChange', defaultValues: EMPTY,
  });
  const name = (b: { label: string; label_ru?: string | null }) => (lang === 'ru' && b.label_ru) || b.label;
  const template = watch('from') || current?.id || businesses[0]?.id || 'dental';

  const submit = handleSubmit(async v => {
    const ok = await createBusiness({
      id: v.id, label: v.label, label_ru: v.label_ru || undefined, icon: v.icon || undefined, from: v.from || template, owner_email: v.owner_email,
    });
    if (ok) { onOpenChange(false); reset(EMPTY); }
  });

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t('biz.add')} description={t('biz.addHelp')} className="max-w-lg">
      <div className="grid gap-3">
        <form className="grid gap-3" onSubmit={submit}>
        <Field label={t('biz.name')}>
          {/* The id follows the name until the user changes the id. */}
          <Input {...register('label', { onChange: e => { if (!getFieldState('id').isDirty) setValue('id', slug(e.target.value), { shouldValidate: true }); } })}
            placeholder="Green Leaf Cleaning" autoFocus />
        </Field>
        <Field label={t('biz.nameRu')}><Input {...register('label_ru')} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('biz.id')} hint={t('biz.idHelp')}>
            <Input {...register('id', { onChange: e => setValue('id', e.target.value.toLowerCase(), { shouldDirty: true, shouldValidate: true }) })} className="font-mono text-[12.5px]" />
          </Field>
          <Field label={t('biz.icon')}>
            <Select {...register('icon')}>
              <option value="">{t('biz.iconDefault')}</option>
              {Object.keys(BIZ_ICONS).map(k => <option key={k} value={k}>{k}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={t('biz.ownerEmail')} hint={t('biz.ownerHelp')}>
          <Input type="email" placeholder="owner@example.com" {...register('owner_email')} />
        </Field>
        <Field label={t('biz.template')} hint={t('biz.templateHelp')}>
          <Select {...register('from')} value={template}>
            {businesses.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={formState.isSubmitting || !formState.isValid}>
            <Plus />{formState.isSubmitting ? t('biz.creating') : t('biz.create')}
          </Button>
        </div>
        </form>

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
