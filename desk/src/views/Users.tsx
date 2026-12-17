/* Users of the business: the owner adds and removes admins and sets their 2FA flag; a platform administrator sets
   the owner and the platform toggles (mandatory OAuth sign-in, 2FA, outsiders can read the data). Live only. */
import { useCallback, useEffect, useState } from 'react';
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
  const [users, setUsers] = useState<BizUser[] | null>(null);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [remove, setRemove] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<AuthToggle | null>(null);

  const load = useCallback(() => {
    setError('');
    loadUsers(business.id).then(setUsers, e => setError((e as Error).message));
  }, [business.id]);
  useEffect(() => { if (mode === 'live' && role === 'owner') load(); }, [mode, role, load]);

  if (mode !== 'live') return <Card><Empty icon={<UsersIcon />} title={t('harness.liveOnly')}>{t('users.liveOnly')}</Empty></Card>;
  if (role !== 'owner') return <Card><Empty icon={<UsersIcon />} title={t('users.ownerOnly')}>{t('users.ownerOnlyText')}</Empty></Card>;

  const owner = users?.find(u => u.role === 'owner');
  const run = async (action: 'user-add' | 'user-remove' | 'owner-set', who: string) => {
    if (await changeUser(action, business.id, who)) { setEmail(''); setOwnerEmail(''); load(); }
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
                      if (await setUserMfa(business.id, u.email, v)) { setUsers(us => us && us.map(x => (x.email === u.email ? { ...x, mfa_required: v } : x))); load(); }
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
            onSubmit={e => { e.preventDefault(); run('user-add', email); }}>
            <Field label={t('users.addAdmin')} hint={t('users.addHelp')} className="min-w-64 flex-1">
              <Input type="email" value={email} placeholder="name@example.com" onChange={e => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary" disabled={!email.includes('@')}><UserPlus />{t('users.add')}</Button>
          </form>
        </div>
      </Card>

      {platform && (
        <Card>
          <CardHeader icon={<Crown />} title={t('users.owner')} sub={t('users.ownerHelp')} />
          <form className="flex flex-wrap items-end gap-2 border-t border-line p-4"
            onSubmit={e => { e.preventDefault(); run('owner-set', ownerEmail); }}>
            <Field label={t('users.ownerEmail')} className="min-w-64 flex-1">
              <Input type="email" value={ownerEmail} placeholder={owner?.email || 'owner@example.com'} onChange={e => setOwnerEmail(e.target.value)} />
            </Field>
            <Button type="submit" disabled={!ownerEmail.includes('@')}><Plus />{t('users.setOwner')}</Button>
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
