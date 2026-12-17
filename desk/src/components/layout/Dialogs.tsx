import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Copy, ExternalLink, KeyRound, MessageSquareText, Phone, TriangleAlert } from 'lucide-react';
import { CFG } from '@/config';
import { useApp } from '@/store/app';
import { useUi } from '@/store/ui';
import { useI18n } from '@/i18n';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { required } from '@/lib/forms';

const pinForm = z.object({ pin: required });
import { Button, Input, Modal, Segmented } from '@/components/ui';

/** The backend answered 401: ask the presenter for the admin PIN. */
export function PinDialog() {
  const { t } = useI18n();
  const req = useUi(s => s.pinRequest);
  const { register, handleSubmit, reset, formState } = useForm({ resolver: zodResolver(pinForm), mode: 'onChange', defaultValues: { pin: '' } });
  useEffect(() => { if (req) reset(); }, [req, reset]);
  return (
    <Modal open={Boolean(req)} onOpenChange={o => { if (!o) req?.resolve(null); }} title={t('pin.title')} description={t('pin.text')}>
      <form
        className="grid grid-cols-1 gap-3"
        onSubmit={handleSubmit(v => req?.resolve(v.pin))}
      >
        <div className="relative">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input autoFocus type="password" inputMode="numeric" autoComplete="off" {...register('pin')} className="pl-9" aria-label={t('pin.title')} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => req?.resolve(null)}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" disabled={!formState.isValid}>{t('pin.submit')}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Address of the customer phone page for the business on the desk. */
export function phoneUrl(biz: string, target: 'call' | 'chat') {
  let base = (CFG.publicUrl || '').trim();
  if (!base) base = location.href;
  const u = new URL(base, location.href);
  u.search = '';
  u.hash = target === 'chat' ? '#/phone/chat' : '#/phone';
  u.searchParams.set('biz', biz);
  return u.toString();
}

/** QR code: the customer (or the presenter) calls from their own phone while the desk is on the big screen. */
export function QrDialog() {
  const { t } = useI18n();
  const open = useUi(s => s.qrOpen);
  const setOpen = useUi(s => s.setQrOpen);
  const business = useApp(s => s.business);
  const name = useApp(s => s.config?.clinic.name);
  const [target, setTarget] = useState<'call' | 'chat'>('call');
  const [svg, setSvg] = useState('');
  const url = useMemo(() => (business ? phoneUrl(business.id, target) : ''), [business, target]);
  const insecure = useMemo(() => {
    if (!url) return false;
    const u = new URL(url);
    return u.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  }, [url]);

  useEffect(() => {
    if (!open || !url) return;
    let alive = true;
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0e1420', light: '#ffffff' } })
      .then(s => { if (alive) setSvg(s); })
      .catch(e => console.error(e));
    return () => { alive = false; };
  }, [open, url]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success(t('phone.qr.copied')); } catch { toast.error(url); }
  };

  return (
    <Modal open={open} onOpenChange={setOpen} title={t('phone.qr.title')} description={t('phone.qr.text')} className="max-w-[420px]">
      <div className="grid grid-cols-1 gap-4">
        <Segmented<'call' | 'chat'>
          value={target}
          onChange={setTarget}
          className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
          options={[
            { value: 'call', label: t('phone.tab.call'), icon: <Phone /> },
            { value: 'chat', label: t('phone.tab.chat'), icon: <MessageSquareText /> },
          ]}
        />
        <div className="mx-auto grid grid-cols-1 w-full max-w-[260px] place-items-center rounded-2xl border border-peach/40 bg-white p-3 shadow-[0_0_0_6px_color-mix(in_oklab,var(--peach)_12%,transparent),0_18px_50px_-10px_var(--peach)]">
          {svg
            ? <div className="aspect-square w-full [&>svg]:h-full [&>svg]:w-full" role="img" aria-label={`QR · ${name || ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
            : <div className="aspect-square w-full vm-skeleton rounded-xl" />}
        </div>
        <div className="truncate rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-[11.5px] text-muted" title={url}>{url}</div>
        {insecure && (
          <div className="flex gap-2 rounded-lg bg-amber-500/12 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            <TriangleAlert className="mt-px size-4 shrink-0" />{t('phone.qr.https')}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => window.open(url, '_blank', 'noopener')}><ExternalLink />{t('common.open')}</Button>
          <Button variant="primary" onClick={copy}><Copy />{t('phone.qr.copy')}</Button>
        </div>
      </div>
    </Modal>
  );
}
