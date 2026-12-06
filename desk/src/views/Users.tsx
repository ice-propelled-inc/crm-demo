/* Users of the business: the owner adds and removes admins; a platform administrator sets the owner and
   the switch "outsiders can read the data". Live only. */
import { useCallback, useEffect, useState } from 'react';
import { Crown, Globe, Lock, Plus, Trash2, UserPlus, Users as UsersIcon } from 'lucide-react';
import { useApp } from '@/store/app';
import { changeUser, loadUsers, setPublicRead, type BizUser } from '@/store/actions';
import { useAuth } from '@/live/auth';
import { useI18n } from '@/i18n';
import { usePlatformAdmin, useRole } from '@/hooks';
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHead, Switch } from '@/components/ui';

export function Users() {
  const { t, fmt } = useI18n();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business)!;
  const config = useApp(s => s.config)!;
  const me = useAuth(s => s.me);
  const role = useRole();
  const platform = usePlatformAdmin();
  const [users, setUsers] = useState<BizUser[] | null>(null);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [remove, setRemove] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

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
    <div className="grid gap-4">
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
                {u.role === 'owner' ? <Crown className="size-4 text-amber-500" /> : <UsersIcon className="size-4 text-muted" />}
                <span className="min-w-0 flex-1 truncate text-[13.5px] text-fg">{u.email}</span>
                <span className="hidden text-xs text-muted sm:inline">{fmt.stamp(u.created_at)}</span>
                <Badge tone={u.role === 'owner' ? 'amber' : 'teal'}>{t(`role.${u.role}`)}</Badge>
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
          <CardHeader icon={me?.public_read ? <Globe /> : <Lock />} title={t('users.platform')} />
          <div className="flex items-start gap-3 border-t border-line p-4">
            <Switch checked={Boolean(me?.public_read)} label={t('users.publicRead')}
              onCheckedChange={v => { if (v) setPublicRead(true); else setClosing(true); }} />
            <div>
              <div className="text-[13.5px] font-medium text-fg">{t('users.publicRead')}</div>
              <p className="text-[12.5px] leading-relaxed text-muted">{me?.public_read ? t('users.publicReadOn') : t('users.publicReadOff')}</p>
            </div>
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

      <Modal open={closing} onOpenChange={setClosing} title={t('users.closeTitle')} description={t('users.closeConfirm')}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setClosing(false)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={() => { setClosing(false); setPublicRead(false); }}><Lock />{t('users.closeTitle')}</Button>
        </div>
      </Modal>
    </div>
  );
}
