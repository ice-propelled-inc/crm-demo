/* Sign-in (OAuth through Supabase Auth): the dialog, the 2FA confirmation (authenticator app), the user menu of
   the top bar and the screen shown when the data is closed to outsiders. In PIN mode the desk shows none of them. */
import { useEffect, useState } from 'react';
import { DropdownMenu } from 'radix-ui';
import { KeyRound, LogIn, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import type { Provider } from '@supabase/supabase-js';
import { useApp } from '@/store/app';
import { enabledProviders, mfaEnroll, mfaFactor, mfaVerify, signIn, signOut, useAuth } from '@/live/auth';
import { useI18n } from '@/i18n';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

// 6 to 8 digits; spaces are allowed and removed.
const codeForm = z.object({ code: z.string().transform(s => s.replace(/\s/g, '')).pipe(z.string().min(6)) });
import { useRole } from '@/hooks';
import { Avatar, Badge, Button, Card, Field, Input, Modal } from '@/components/ui';
import { initials } from '@/lib/labels';

function ProviderButtons() {
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const go = async (p: Provider) => {
    setBusy(p);
    try { await signIn(p); } catch (e) { setBusy(null); toast.error(t('auth.failed', { e: (e as Error).message })); }
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      {enabledProviders().map(p => (
        <Button key={p.id} variant="soft" className="justify-center" disabled={busy !== null} onClick={() => go(p.id)}>
          <LogIn />{busy === p.id ? t('auth.redirecting') : t('auth.with', { provider: p.label })}
        </Button>
      ))}
    </div>
  );
}

export function LoginDialog() {
  const { t } = useI18n();
  const open = useAuth(s => s.loginOpen);
  return (
    <Modal open={open} onOpenChange={v => useAuth.setState({ loginOpen: v })} title={t('auth.title')} description={t('auth.text')}>
      <ProviderButtons />
    </Modal>
  );
}

/** Live without access: sign in, or (signed in) ask the owner for access. */
export function LoginGate() {
  const { t } = useI18n();
  const me = useAuth(s => s.me);
  return (
    <Card className="mx-auto mt-10 max-w-md p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid grid-cols-1 size-10 place-items-center rounded-xl bg-teal-500/10 text-teal-700 dark:text-teal-300"><ShieldCheck /></span>
        <div>
          <div className="text-base font-semibold text-fg">{me?.signed_in ? t('auth.noAccess') : t('auth.title')}</div>
          <div className="text-[13px] text-muted">{me?.signed_in ? t('auth.noAccessText', { email: me.email || '' }) : t('auth.closedText')}</div>
        </div>
      </div>
      {me?.signed_in
        ? <Button variant="ghost" onClick={() => signOut()}><LogOut />{t('auth.signOut')}</Button>
        : <ProviderButtons />}
    </Card>
  );
}

/** Top bar: the signed-in user and their role, or the sign-in button (Live only). */
export function UserMenu() {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const me = useAuth(s => s.me);
  const role = useRole();
  if (mode !== 'live' || me?.pin_mode) return null;
  if (!me?.signed_in) {
    return <Button variant="ghost" size="sm" onClick={() => useAuth.setState({ loginOpen: true })}><LogIn />{t('auth.signIn')}</Button>;
  }
  const email = me.email || '';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-teal-500/50 focus-visible:outline-none" aria-label={email}>
          <Avatar text={initials(email)} seed={email} size={30} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-64 rounded-xl border border-line bg-surface p-2 shadow-pop">
          <div className="flex items-center gap-2.5 px-1.5 pt-1 pb-2">
            <UserRound className="size-4 shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">{email}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 px-1.5 pb-2">
            {me.platform_admin && <Badge tone="violet">{t('role.platform')}</Badge>}
            <Badge tone={role ? 'teal' : 'gray'}>{role ? t(`role.${role}`) : t('role.none')}</Badge>
          </div>
          <DropdownMenu.Item onSelect={() => signOut()}
            className="flex cursor-pointer items-center gap-2 rounded-lg p-1.5 text-[13px] outline-none data-[highlighted]:bg-surface-3">
            <LogOut className="size-4" />{t('auth.signOut')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** OAuth mode with 2FA for this user: confirm the session with the authenticator app (add one the first time). */
export function MfaDialog() {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const pending = useAuth(s => Boolean(s.me?.mfa_pending));
  const open = mode === 'live' && pending;
  const [factor, setFactor] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const { register, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(codeForm), mode: 'onChange', defaultValues: { code: '' } });
  const error = formState.errors.root?.message;

  useEffect(() => {
    if (!open) { setFactor(null); setEnroll(null); reset(); return; }
    mfaFactor()
      .then(async id => { if (id) setFactor(id); else setEnroll(await mfaEnroll()); })
      .catch(e => setError('root', { message: (e as Error).message }));
  }, [open, reset, setError]);

  const id = factor || enroll?.id;
  const confirm = handleSubmit(async v => {
    if (!id) return;
    try { await mfaVerify(id, v.code); } catch (e) { setError('root', { message: t('mfa.wrong', { e: (e as Error).message }) }); }
  });

  return (
    <Modal open={open} onOpenChange={() => { /* stays open until the code is confirmed or the user signs out */ }}
      title={t('mfa.title')} description={enroll ? t('mfa.enrollText') : t('mfa.text')}>
      <form className="grid grid-cols-1 gap-3" onSubmit={confirm}>
        {enroll && (
          <div className="grid grid-cols-1 justify-items-center gap-2">
            <img src={enroll.qr} alt={t('mfa.qr')} className="size-44 rounded-lg bg-white p-2" />
            <code className="text-xs break-all text-muted">{enroll.secret}</code>
          </div>
        )}
        <Field label={t('mfa.code')}>
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={8} autoFocus
            {...register('code')} placeholder="123456" className="font-mono tracking-widest" />
        </Field>
        {error && <p className="text-[13px] text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => signOut()}><LogOut />{t('auth.signOut')}</Button>
          <Button type="submit" variant="primary" disabled={formState.isSubmitting || !id || !formState.isValid}>
            <KeyRound />{formState.isSubmitting ? t('mfa.checking') : t('mfa.confirm')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
