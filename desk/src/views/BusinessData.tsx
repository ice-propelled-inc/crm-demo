/* Business data editor: profile and hours, resources, services, knowledge base. Saving rebuilds the AI prompt. */
import { useEffect, useState } from 'react';
import { Archive, BookOpen, Building2, ChevronDown, Clock, PawPrint, Plus, RotateCcw, Tags, Trash2, Users, Wrench } from 'lucide-react';
import { useApp } from '@/store/app';
import { archiveBusiness, deleteBusiness, resetBusinessData } from '@/store/actions';
import { useI18n } from '@/i18n';
import { useLabels, usePlatformAdmin, useRole } from '@/hooks';
import { LABEL_DEFAULTS } from '@/lib/labels';
import { DAYS, WEEK } from '@/lib/time';
import { cn } from '@/lib/cn';
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHead, Segmented, Select, Switch, Textarea } from '@/components/ui';
import type { Hours } from '@/types';
import { DataSaveBar, HistoryButton, update, type Draft } from './dataTools';
import { OpenQuestions } from './OpenQuestions';
import { Catalog } from './Catalog';
import { SearchInput } from './common';
import { ConfigTransfer } from './transferTools';

type Tab = 'profile' | 'resources' | 'services' | 'faq' | 'catalog';
// Wording of this business on the desk and in the AI data (resource_field stays: the tools use it).
const LABEL_KEYS = ['business', 'resource', 'resources', 'customer', 'booking', 'bookings', 'admin', 'logo', 'closed'];

// "mon 09:00-17:00; tue 09:00-17:00" <-> { mon: ["09:00", "17:00"], ... }
const fmtHours = (wh?: Record<string, Hours>) => WEEK.filter(d => wh?.[d]).map(d => `${d} ${wh![d][0]}-${wh![d][1]}`).join('; ');
function parseHours(text: string) {
  const out: Record<string, Hours> = {};
  for (const part of String(text).split(/[;,\n]/)) {
    const m = part.trim().toLowerCase().match(/^([a-z]{3})\w*\s+(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/);
    if (m && (DAYS as readonly string[]).includes(m[1])) out[m[1]] = [m[2].padStart(5, '0'), m[3].padStart(5, '0')];
  }
  return out;
}

/** Free-text working hours: the text stays as typed; the parsed value goes to the draft. */
function HoursInput({ value, onChange }: { value?: Record<string, Hours>; onChange: (v: Record<string, Hours>) => void }) {
  const [text, setText] = useState(() => fmtHours(value));
  useEffect(() => {
    // Replaced from outside (discard, reset): show the new value.
    if (JSON.stringify(parseHours(text)) !== JSON.stringify(value || {})) setText(fmtHours(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <Input value={text} onChange={e => { setText(e.target.value); onChange(parseHours(e.target.value)); }} className="min-w-[260px] font-mono text-[12.5px]" />;
}

const num = (v: string) => (v === '' ? 0 : Number(v));

export function BusinessData() {
  const { t, td, lang } = useI18n();
  const L = useLabels();
  const mode = useApp(s => s.mode);
  const config = useApp(s => s.config)!;
  const schedule = useApp(s => s.schedule)!;
  const draft = useApp(s => s.dataDraft);
  const business = useApp(s => s.business)!;
  const [tab, setTab] = useState<Tab>('profile');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);
  const [faqQ, setFaqQ] = useState('');
  const [faqOpen, setFaqOpen] = useState<number | null>(null);
  const d: Draft = draft || { config, schedule };
  const c = d.config, s = d.schedule;
  const specialities = [...new Set(s.doctors.map(x => x.speciality).filter(Boolean))];
  const live = mode === 'live';
  const owner = useRole() === 'owner';
  const platform = usePlatformAdmin();
  const catalogTitle = td(c.labels?.catalog || 'Catalog');

  return (
    <div className="pb-16">
      <PageHead
        title={t('data.title', { business: L('business') })}
        sub={mode === 'live' ? t('data.subLive') : t('data.sub')}
        actions={
          <>
            {!owner && <Badge tone="violet">{t('role.readOnly')}</Badge>}
            <ConfigTransfer kind="business-data" canImport={owner} />
            {live && <HistoryButton business={business.id} />}
            {owner && <Button variant="ghost" onClick={() => setConfirmReset(true)}><RotateCcw />{t('data.reset')}</Button>}
            {platform && business.id !== 'dental' && <Button variant="ghost" onClick={() => setConfirm('archive')}><Archive />{t('biz.archive')}</Button>}
            {platform && business.id !== 'dental' && <Button variant="ghost" className="text-rose-600" onClick={() => setConfirm('delete')}><Trash2 />{t('biz.delete')}</Button>}
          </>
        }
      />

      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        className="mb-4 max-w-full overflow-x-auto"
        options={[
          { value: 'profile', label: t('data.tab.profile'), icon: <Building2 /> },
          { value: 'resources', label: L('resources'), icon: <Users /> },
          { value: 'services', label: t('data.tab.services'), icon: <Wrench /> },
          { value: 'faq', label: t('data.tab.faq'), icon: <BookOpen /> },
          ...(c.catalog ? [{ value: 'catalog' as Tab, label: catalogTitle, icon: <PawPrint /> }] : []),
        ]}
      />

      {/* Only the owner edits: for the others every field and button below is disabled. */}
      <fieldset disabled={!owner} className="m-0 min-w-0 border-0 p-0">
      {tab === 'profile' && (
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
          <Card>
            <CardHeader icon={<Building2 />} title={t('data.profile')} />
            <div className="grid grid-cols-1 gap-3 px-4 pb-4 @xl:grid-cols-2">
              <Field label={t('data.name')} className="@xl:col-span-2">
                <Input value={c.clinic.name || ''} onChange={e => update(x => { x.config.clinic.name = e.target.value; })} />
              </Field>
              <Field label={t('data.tz')}><Input value={c.clinic.timezone || ''} onChange={e => update(x => { x.config.clinic.timezone = e.target.value; })} /></Field>
              <Field label={t('data.currency')}><Input value={c.clinic.currency || ''} onChange={e => update(x => { x.config.clinic.currency = e.target.value; })} /></Field>
              <Field label={t('data.ring')}><Input type="number" min={1} max={60} value={c.clinic.admin_ring_timeout_sec ?? ''} onChange={e => update(x => { x.config.clinic.admin_ring_timeout_sec = num(e.target.value); })} /></Field>
              <Field label={t('data.chatTimeout')}><Input type="number" min={5} max={300} value={c.clinic.chat_timeout_sec ?? 30} onChange={e => update(x => { x.config.clinic.chat_timeout_sec = num(e.target.value); })} /></Field>
            </div>
            <p className="px-4 pb-4 text-xs text-muted">{t('data.kbNote')}</p>
          </Card>
          <Card>
            <CardHeader icon={<Clock />} title={t('data.hours')} right={<Badge>{t('data.emptyClosed')}</Badge>} />
            <div className="grid grid-cols-1 gap-2 px-4 pb-4">
              {WEEK.map(day => {
                const h = s.clinic_hours[day];
                const set = (i: 0 | 1, v: string) => update(x => {
                  const cur = (x.schedule.clinic_hours[day] || ['', '']) as Hours;
                  const next: Hours = [...cur] as Hours;
                  next[i] = v;
                  x.schedule.clinic_hours[day] = next;
                });
                return (
                  <div key={day} className="grid grid-cols-[3.5rem_1fr_auto_1fr] items-center gap-2">
                    <span className={cn('text-[13px] font-medium capitalize', h?.[0] ? 'text-fg' : 'text-muted')}>
                      {new Date(2024, 0, 1 + WEEK.indexOf(day)).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-CA', { weekday: 'short' })}
                    </span>
                    <Input type="time" value={h?.[0] || ''} onChange={e => set(0, e.target.value)} className="h-8" aria-label={`${day} open`} />
                    <span className="text-muted">–</span>
                    <Input type="time" value={h?.[1] || ''} onChange={e => set(1, e.target.value)} className="h-8" aria-label={`${day} close`} />
                  </div>
                );
              })}
            </div>
          </Card>
          <Card className="@4xl:col-span-2">
            <CardHeader icon={<Tags />} title={t('data.labels')} sub={t('data.labelsHelp')} />
            <div className="grid grid-cols-1 gap-3 px-4 pb-4 @xl:grid-cols-2 @4xl:grid-cols-3">
              {LABEL_KEYS.map(k => (
                <Field key={k} label={t(`data.label.${k}` as 'data.label.admin')} className={k === 'closed' ? '@xl:col-span-2 @4xl:col-span-3' : undefined}>
                  <Input value={c.labels?.[k] ?? ''} placeholder={LABEL_DEFAULTS[k]} onChange={e => update(x => {
                    const v = e.target.value;
                    x.config.labels = { ...(x.config.labels || {}) };
                    if (v) x.config.labels[k] = v; else delete x.config.labels[k];
                  })} />
                </Field>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'resources' && (
        <Card className="overflow-hidden">
          <CardHeader icon={<Users />} title={L('resources')} right={
            <Button size="sm" onClick={() => update(x => { x.schedule.doctors.push({ id: '', name: '', speciality: specialities[0] || 'general', speciality_label: '', working_hours: {}, busy: [] }); })}>
              <Plus />{t('data.add')}
            </Button>
          } />
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-semibold">{t('data.col.name')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.specId')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.spec')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.hours')}</th>
                  <th className="w-12 px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {s.doctors.map((doc, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2"><Input value={doc.name} onChange={e => update(x => { x.schedule.doctors[i].name = e.target.value; })} className="h-8" /></td>
                    <td className="px-2 py-2"><Input value={doc.speciality} onChange={e => update(x => { x.schedule.doctors[i].speciality = e.target.value; })} className="h-8" /></td>
                    <td className="px-2 py-2"><Input value={doc.speciality_label || ''} onChange={e => update(x => { x.schedule.doctors[i].speciality_label = e.target.value; })} className="h-8" /></td>
                    <td className="px-2 py-2"><HoursInput value={doc.working_hours} onChange={v => update(x => { x.schedule.doctors[i].working_hours = v; })} /></td>
                    <td className="px-4 py-2 text-right">
                      <Button variant="ghost" size="icon-sm" className="text-rose-600" aria-label={t('data.remove')} title={t('data.remove')}
                        onClick={() => update(x => { x.schedule.doctors.splice(i, 1); })}><Trash2 /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-3 text-xs text-muted">{t('data.busyNote')}</p>
        </Card>
      )}

      {tab === 'services' && (
        <Card className="overflow-hidden">
          <CardHeader icon={<Wrench />} title={t('data.tab.services')} sub={t('data.services.count', { n: c.services.length })} right={
            <Button size="sm" onClick={() => update(x => { x.config.services.push({ id: '', name: '', urgent: false, price_min: 0, price_max: 0, duration_min: 30, speciality: specialities[0] || 'general' }); })}>
              <Plus />{t('data.add')}
            </Button>
          } />
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full min-w-[820px] text-left text-[13px]">
              <thead className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-semibold">{t('data.col.name')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.urgent')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.priceFrom')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.priceTo')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.minutes')}</th>
                  <th className="px-2 py-2 font-semibold">{t('data.col.specId')}</th>
                  <th className="w-12 px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {c.services.map((v, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2"><Input value={v.name} onChange={e => update(x => { x.config.services[i].name = e.target.value; })} className="h-8 min-w-[200px]" /></td>
                    <td className="px-2 py-2"><Switch checked={Boolean(v.urgent)} label={t('data.col.urgent')} onCheckedChange={on => update(x => { x.config.services[i].urgent = on; })} /></td>
                    <td className="px-2 py-2"><Input type="number" value={v.price_min ?? ''} onChange={e => update(x => { x.config.services[i].price_min = num(e.target.value); })} className="h-8 w-24" /></td>
                    <td className="px-2 py-2"><Input type="number" value={v.price_max ?? ''} onChange={e => update(x => { x.config.services[i].price_max = num(e.target.value); })} className="h-8 w-24" /></td>
                    <td className="px-2 py-2"><Input type="number" value={v.duration_min ?? ''} onChange={e => update(x => { x.config.services[i].duration_min = num(e.target.value); })} className="h-8 w-20" /></td>
                    <td className="px-2 py-2">
                      <Select value={v.speciality} onChange={e => update(x => { x.config.services[i].speciality = e.target.value; })} className="h-8 w-auto min-w-32">
                        {[...new Set([...specialities, v.speciality])].map(sp => <option key={sp} value={sp}>{sp}</option>)}
                      </Select>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Button variant="ghost" size="icon-sm" className="text-rose-600" aria-label={t('data.remove')} title={t('data.remove')}
                        onClick={() => update(x => { x.config.services.splice(i, 1); })}><Trash2 /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-3 text-xs text-muted">{t('data.pricesIn', { cur: c.clinic.currency })}</p>
        </Card>
      )}

      {tab === 'faq' && live && owner && <OpenQuestions />}
      {tab === 'faq' && (
        <Card>
          <CardHeader icon={<BookOpen />} title={t('data.faq')} sub={t('data.faq.count', { n: c.knowledge_base.faq.length })} right={
            <Button size="sm" onClick={() => { update(x => { x.config.knowledge_base.faq.push({ q: '', a: '' }); }); setFaqOpen(c.knowledge_base.faq.length); setFaqQ(''); }}><Plus />{t('data.add')}</Button>
          } />
          <div className="border-t border-line px-4 pt-3"><SearchInput value={faqQ} onChange={setFaqQ} placeholder={t('data.faq.search')} /></div>
          <div className="grid grid-cols-1 gap-2 p-4">
            {c.knowledge_base.faq.map((f, i) => ({ f, i }))
              .filter(({ f }) => !faqQ.trim() || `${f.q} ${f.a}`.toLowerCase().includes(faqQ.trim().toLowerCase()))
              .map(({ f, i }) => {
                const open = faqOpen === i || !f.q;
                return (
                  <div key={i} className={cn('rounded-xl border bg-surface-2 transition-colors', open ? 'border-peach/50' : 'border-line')}>
                    <button type="button" onClick={() => setFaqOpen(open ? null : i)} aria-expanded={open}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13.5px] font-medium text-fg">
                      <span className="min-w-0 flex-1 truncate">{f.q || <span className="text-muted italic">{t('data.q')}</span>}</span>
                      {f.quick && <Badge tone="teal" className="shrink-0">{t('data.faq.quickTag')}</Badge>}
                      <ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform duration-300', open && 'rotate-180')} />
                    </button>
                    <div className="grid grid-cols-1 transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ gridTemplateRows: open ? '1fr' : '0fr' }}>
                      <div className="min-h-0 overflow-hidden">
                        <div className="grid grid-cols-1 gap-2 px-3 pb-3">
                          <div className="flex items-center gap-2">
                            <Input value={f.q} placeholder={t('data.q')} onChange={e => update(x => { x.config.knowledge_base.faq[i].q = e.target.value; })} className="h-8 font-medium" />
                            <Button variant="ghost" size="icon-sm" className="text-rose-600" aria-label={t('data.remove')} title={t('data.remove')}
                              onClick={() => { update(x => { x.config.knowledge_base.faq.splice(i, 1); }); setFaqOpen(null); }}><Trash2 /></Button>
                          </div>
                          <Textarea value={f.a} placeholder={t('data.a')} rows={3} onChange={e => update(x => { x.config.knowledge_base.faq[i].a = e.target.value; })} className="bg-surface text-[12.5px]" />
                          <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
                            <Switch checked={Boolean(f.quick)} label={t('data.faq.quick')}
                              onCheckedChange={v => update(x => { if (v) x.config.knowledge_base.faq[i].quick = true; else delete x.config.knowledge_base.faq[i].quick; })} />
                            {t('data.faq.quick')}
                          </label>
                        </div>
                      </div>
                    </div>
                    {!open && f.a && <p className="-mt-1 truncate px-3 pb-2.5 text-[12px] text-muted">{f.a}</p>}
                  </div>
                );
              })}
          </div>
        </Card>
      )}

      </fieldset>
      {tab === 'catalog' && c.catalog && <Catalog title={catalogTitle} owner={owner} />}

      {owner && <DataSaveBar />}

      <Modal open={confirmReset} onOpenChange={setConfirmReset} title={t('data.reset')} description={t('data.resetConfirm')}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmReset(false)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={async () => { setConfirmReset(false); await resetBusinessData(); }}><RotateCcw />{t('data.reset')}</Button>
        </div>
      </Modal>

      <Modal open={confirm !== null} onOpenChange={v => { if (!v) setConfirm(null); }}
        title={confirm === 'delete' ? t('biz.delete') : t('biz.archive')}
        description={confirm === 'delete' ? t('biz.deleteConfirm', { name: c.clinic.name }) : t('biz.archiveConfirm', { name: c.clinic.name })}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={async () => {
            const what = confirm;
            setConfirm(null);
            if (what === 'delete') await deleteBusiness(business.id); else await archiveBusiness(business.id, true);
          }}>{confirm === 'delete' ? <><Trash2 />{t('biz.delete')}</> : <><Archive />{t('biz.archive')}</>}</Button>
        </div>
      </Modal>
    </div>
  );
}
