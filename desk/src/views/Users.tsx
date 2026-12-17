/* Users of the business: the owner adds and removes admins and sets their 2FA flag; a platform administrator sets
   the owner and the platform toggles (mandatory OAuth sign-in, 2FA, outsiders can read the data). Live only. */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { emailForm } from '@/lib/forms';
import { errorText } from '@/lib/query';
import { Crown, KeyRound, Lock, Plus, ShieldCheck, Trash2, UserPlus, Users as UsersIcon } from 'lucide-react';
import { useApp } from '@/store/app';
import { changeUser, loadUsers, setAuthToggle, setUserMfa, usePending, type AuthToggle, type BizUser } from '@/store/actions';
import { useAuth } from '@/live/auth';
import { useI18n } from '@/i18n';
import { usePlatformAdmin, useRole } from '@/hooks';
import { initials } from '@/lib/labels';
import { Avatar, Badge, Button, Card, CardHeader, Empty, Field, Input, LiveDot, Modal, PageHead, Switch } from '@/components/ui';

const TOGGLES: AuthToggle[] = ['oauth_required', 'mfa_enabled', 'public_read'];
// The value of each toggle that can lock people out: ask first.
const RISKY: Record<AuthToggle, boolean> = { oauth_required: true, mfa_enabled: true, public_read: false };

/** "Active now" (last 5 min, green dot), "Active 3 h ago", or "Never signed in". */
function Activity({ at }: { at?: string | null }) {
  const { t, fmt } = useI18n();
  const now = at && Date.now() - Date.parse(at) < 6 * 60_000;
  return (
    <span className="hidden w-36 shrink-0 items-center gap-1.5 text-xs text-muted sm:flex" title={at ? fmt.stamp(at) : undefined}>
      {now && <LiveDot tone="green" />}
      {now ? <span className="font-medium text-emerald-700 dark:text-emerald-400">{t('users.activeNow')}</span>
        : at ? t('users.activeAgo', { when: fmt.relative(at) }) : t('users.neverSeen')}
    </span>
  );
}

export function Users() {
  const { t } = useI18n();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business)!;
  const config = useApp(s => s.config)!;
  const me = useAuth(s => s.me);
  const role = useRole();
  const platform = usePlatformAdmin();
  const pending = usePending();
  const usersQ = useQuery({ queryKey: ['users', business.id], queryFn: () => loadUsers(business.id), enabled: mode === 'live' && role === 'owner' });
  const users = usersQ.data;
  const error = errorText(usersQ.error);
  const addForm = useForm({ resolver: zodResolver(emailForm), mode: 'onChange', defaultValues: { email: '' } });
  const ownerForm = useForm({ resolver: zodResolver(emailForm), mode: 'onChange', defaultValues: { email: '' } });
  const [remove, setRemove] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<AuthToggle | null>(null);

  const load = () => void usersQ.refetch();
  const client = useQueryClient();

  if (mode !== 'live') return <Card><Empty icon={<UsersIcon />} title={t('harness.liveOnly')}>{t('users.liveOnly')}</Empty></Card>;
  if (role !== 'owner') return <Card><Empty icon={<UsersIcon />} title={t('users.ownerOnly')}>{t('users.ownerOnlyText')}</Empty></Card>;

  const owner = users?.find(u => u.role === 'owner');
  const run = async (action: 'user-add' | 'user-remove' | 'owner-set', who: string) => {
    if (await changeUser(action, business.id, who)) { addForm.reset(); ownerForm.reset(); load(); }
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHead title={t('users.title')} sub={t('users.sub', { name: config.clinic.name })} />

      <Card>
        <CardHeader icon={<UsersIcon />} title={t('users.list')} sub={t('users.roles')} />
        <div className="border-t border-line">
          {error && <p className="p-4 text-[13px] text-rose-600">{error}</p>}
          {!users && !error && <p className="p-4 text-[13px] text-muted">{t('common.loading')}</p>}
          {users && !owner && <p className="px-4 pt-3 text-[13px] text-amber-700 dark:text-amber-300">{t('users.noOwner')}</p>}
          <ul className="divide-y divide-line">
            {users?.map(u => (
              <li key={u.email} className="flex items-center gap-3 px-4 py-2.5">
                <span className="relative shrink-0">
                  <Avatar text={initials(u.email.split('@')[0].replace(/[._-]+/g, ' '))} seed={u.email} size={32} />
                  {u.role === 'owner' && <Crown className="absolute -top-1.5 -right-1.5 size-3.5 rounded-full bg-surface p-[1px] text-amber-500" />}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] text-fg">{u.email}{u.email === me?.email && <span className="ml-1.5 text-xs text-muted">· {t('users.you')}</span>}</span>
                <Activity at={u.last_seen_at} />
                <span className="flex items-center gap-1.5 text-xs text-muted" title={me?.mfa_enabled ? '' : t('users.mfaGlobalOff')}>
                  <Switch checked={Boolean(pending[`mfa:${business.id}:${u.email}`] ?? u.mfa_required)} disabled={`mfa:${business.id}:${u.email}` in pending}
                    label={t('users.mfaUser', { email: u.email })}
                    onCheckedChange={async v => {
                      if (v === Boolean(u.mfa_required)) return;
                      // Show the new value at once, then read the list again.
                      if (await setUserMfa(business.id, u.email, v)) { client.setQueryData<BizUser[]>(['users', business.id], us => us?.map(x => (x.email === u.email ? { ...x, mfa_required: v } : x))); load(); }
                    }} />
                  2FA
                </span>
                <Badge tone={u.role === 'owner' ? 'amber' : 'teal'} className="font-semibold">{u.role === 'owner' ? <Crown /> : <ShieldCheck />}{t(`role.${u.role}`)}</Badge>
                {u.role === 'admin' && u.email !== me?.email && (
                  <Button variant="ghost" size="icon-sm" className="text-rose-600" aria-label={t('data.remove')} title={t('data.remove')}
                    onClick={() => setRemove(u.email)}><Trash2 /></Button>
                )}
              </li>
            ))}
          </ul>
          <form className="flex flex-wrap items-end gap-2 border-t border-line p-4"
            onSubmit={addForm.handleSubmit(v => run('user-add', v.email))}>
            <Field label={t('users.addAdmin')} hint={t('users.addHelp')} className="min-w-64 flex-1">
              <Input type="email" placeholder="name@example.com" {...addForm.register('email')} />
            </Field>
            <Button type="submit" variant="primary" disabled={!addForm.formState.isValid || addForm.formState.isSubmitting}><UserPlus />{t('users.add')}</Button>
          </form>
        </div>
      </Card>

      {platform && (
        <Card>
          <CardHeader icon={<Crown />} title={t('users.owner')} sub={t('users.ownerHelp')} />
          <form className="flex flex-wrap items-end gap-2 border-t border-line p-4"
            onSubmit={ownerForm.handleSubmit(v => run('owner-set', v.email))}>
            <Field label={t('users.ownerEmail')} className="min-w-64 flex-1">
              <Input type="email" placeholder={owner?.email || 'owner@example.com'} {...ownerForm.register('email')} />
            </Field>
            <Button type="submit" disabled={!ownerForm.formState.isValid || ownerForm.formState.isSubmitting}><Plus />{t('users.setOwner')}</Button>
          </form>
        </Card>
      )}

      {platform && (
        <Card>
          <CardHeader icon={<ShieldCheck />} title={t('users.platform')} sub={t('users.platformHelp')} />
          <div className="grid grid-cols-1 gap-4 border-t border-line p-4">
            {TOGGLES.map(key => {
              const saved = key === 'public_read' ? Boolean(me?.public_read) : Boolean(me?.[key]);
              const on = Boolean(pending[`toggle:${key}`] ?? saved);
              const needsOauth = key !== 'oauth_required' && !me?.oauth_required;
              const disabled = needsOauth || `toggle:${key}` in pending;
              return (
                <div key={key} className="flex items-start gap-3">
                  <Switch checked={on} disabled={disabled} label={t(`users.toggle.${key}`)}
                    onCheckedChange={v => { if (v === saved) return; if (RISKY[key] === v) setConfirm(key); else setAuthToggle(key, v); }} />
                  <div>
                    <div className="text-[13.5px] font-medium text-fg">{t(`users.toggle.${key}`)}</div>
                    <p className="text-[12.5px] leading-relaxed text-muted">
                      {needsOauth ? t('users.toggle.needsOauth') : t(`users.toggle.${key}.${on ? 'onText' : 'offText'}`)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Modal open={remove !== null} onOpenChange={v => { if (!v) setRemove(null); }} title={t('users.remove')}
        description={t('users.removeConfirm', { email: remove || '' })}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemove(null)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={() => { const who = remove!; setRemove(null); run('user-remove', who); }}><Trash2 />{t('users.remove')}</Button>
        </div>
      </Modal>

      <Modal open={confirm !== null} onOpenChange={v => { if (!v) setConfirm(null); }}
        title={confirm ? t(`users.toggle.${confirm}.confirmTitle`) : ''} description={confirm ? t(`users.toggle.${confirm}.confirm`) : ''}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={() => { const k = confirm!; setConfirm(null); setAuthToggle(k, RISKY[k]); }}>
            {confirm === 'public_read' ? <Lock /> : <KeyRound />}{confirm ? t(`users.toggle.${confirm}.confirmTitle`) : ''}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
