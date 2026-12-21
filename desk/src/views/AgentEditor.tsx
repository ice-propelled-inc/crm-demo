/* AI assistant data of one business: introduction, rules, script, funnel stages, intake fields, handoff, key terms.
   Saved with the business data (admin "data"): the prompt is rebuilt and pushed to Vapi. */
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, BookText, Ear, Languages, ListOrdered, PhoneForwarded, Plus, ScrollText, ShieldCheck, Trash2, Workflow } from 'lucide-react';
import { useI18n } from '@/i18n';
import { Button, Card, CardHeader, Field, Input, Select, Switch, Textarea } from '@/components/ui';
import { businessLanguages, LANGUAGES } from '@/lib/languages';
import { update, useDraft } from './dataTools';

// Lines stay as typed (spaces at the end too); empty ones are dropped on save (finishDraft).
const lines = (v: string) => v.split('\n');
const text = (v?: string | string[]) => (Array.isArray(v) ? v.join('\n') : v || '');

function move<T>(list: T[], i: number, by: number) {
  const j = i + by;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
}

function RowTools({ onUp, onDown, onRemove }: { onUp: () => void; onDown: () => void; onRemove: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 gap-0.5">
      <Button variant="ghost" size="icon-sm" onClick={onUp} aria-label={t('agent.up')} title={t('agent.up')}><ArrowUp /></Button>
      <Button variant="ghost" size="icon-sm" onClick={onDown} aria-label={t('agent.down')} title={t('agent.down')}><ArrowDown /></Button>
      <Button variant="ghost" size="icon-sm" className="text-rose-600" onClick={onRemove} aria-label={t('data.remove')} title={t('data.remove')}><Trash2 /></Button>
    </div>
  );
}

function AddButton({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return <Button size="sm" onClick={onClick}><Plus />{t('data.add')}</Button>;
}

function Section({ icon, title, sub, right, children }: { icon: ReactNode; title: string; sub?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader icon={icon} title={title} sub={sub} right={right} />
      <div className="grid grid-cols-1 gap-3 border-t border-line p-4">{children}</div>
    </Card>
  );
}

export function AgentEditor() {
  const { t } = useI18n();
  const { config: c } = useDraft();
  const prompts = c.prompts || { agent: '' };
  const langs = businessLanguages(c);
  const h = c.handoff;
  const stepsKey = h.urgent_case_steps ? 'urgent_case_steps' : 'handoff_steps';
  const stages = c.funnel_stages.map(s => s.id);

  return (
    <div className="grid grid-cols-1 gap-4">
      <Section icon={<BookText />} title={t('agent.intro')} sub={t('agent.introHelp')}>
        <Field label={t('agent.intro.phone')}>
          <Textarea rows={5} value={prompts.agent || ''} onChange={e => update(x => { x.config.prompts = { ...prompts, ...x.config.prompts, agent: e.target.value }; })} className="text-[12.5px]" />
        </Field>
        <Field label={t('agent.intro.chat')}>
          <Textarea rows={4} value={prompts.chat || ''} onChange={e => update(x => { x.config.prompts = { ...prompts, ...x.config.prompts, chat: e.target.value }; })} className="text-[12.5px]" />
        </Field>
        <Field label={t('agent.intro.observer')}>
          <Textarea rows={3} value={prompts.observer || ''} onChange={e => update(x => { x.config.prompts = { ...prompts, ...x.config.prompts, observer: e.target.value }; })} className="text-[12.5px]" />
        </Field>
      </Section>

      <Section icon={<ShieldCheck />} title={t('agent.rules')} sub={t('agent.rulesHelp')}
        right={<AddButton onClick={() => update(x => { x.config.rules = { ...x.config.rules, [`rule_${Object.keys(x.config.rules).length + 1}`]: [] }; })} />}>
        {Object.entries(c.rules).map(([k, v]) => (
          <div key={k} className="grid grid-cols-1 gap-1.5 rounded-xl border border-line bg-surface-2 p-3">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{k}</span>
              <Button variant="ghost" size="icon-sm" className="text-rose-600" aria-label={t('data.remove')} title={t('data.remove')}
                onClick={() => update(x => { delete x.config.rules[k]; })}><Trash2 /></Button>
            </div>
            <Textarea rows={Math.max(2, text(v).split('\n').length)} value={text(v)} className="bg-surface text-[12.5px]"
              onChange={e => update(x => { const l = e.target.value.split('\n'); x.config.rules[k] = l.length > 1 ? l : l[0]; })} />
          </div>
        ))}
      </Section>

      <Section icon={<Workflow />} title={t('agent.stages')} sub={t('agent.stagesHelp')}
        right={<AddButton onClick={() => update(x => { x.config.funnel_stages.push({ id: '', label: '' }); })} />}>
        {c.funnel_stages.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input value={s.id} placeholder="id" onChange={e => update(x => { x.config.funnel_stages[i].id = e.target.value.trim(); })} className="h-8 w-40 font-mono text-[12.5px]" />
            <Input value={s.label} placeholder={t('agent.label')} onChange={e => update(x => { x.config.funnel_stages[i].label = e.target.value; })} className="h-8" />
            <RowTools onUp={() => update(x => move(x.config.funnel_stages, i, -1))} onDown={() => update(x => move(x.config.funnel_stages, i, 1))}
              onRemove={() => update(x => { x.config.funnel_stages.splice(i, 1); })} />
          </div>
        ))}
      </Section>

      <Section icon={<ScrollText />} title={t('agent.script')} sub={t('agent.scriptHelp')}
        right={<AddButton onClick={() => update(x => { x.config.script.push({ step: '', stage: stages[0] || '', say: '' }); })} />}>
        {c.script.map((s, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input value={s.step} placeholder={t('agent.step')} onChange={e => update(x => { x.config.script[i].step = e.target.value.trim(); })} className="h-8 w-44 font-mono text-[12.5px]" />
              <Select value={s.stage} onChange={e => update(x => { x.config.script[i].stage = e.target.value; })} className="h-8 w-auto min-w-36">
                {[...new Set([...stages, s.stage])].map(id => <option key={id} value={id}>{c.funnel_stages.find(f => f.id === id)?.label || id || '—'}</option>)}
              </Select>
              <Input value={s.when || ''} placeholder={t('agent.when')} onChange={e => update(x => { x.config.script[i].when = e.target.value || undefined; })} className="h-8 min-w-48 flex-1" />
              <RowTools onUp={() => update(x => move(x.config.script, i, -1))} onDown={() => update(x => move(x.config.script, i, 1))}
                onRemove={() => update(x => { x.config.script.splice(i, 1); })} />
            </div>
            <div className="grid grid-cols-1 gap-2 @3xl:grid-cols-2">
              <Textarea rows={2} value={s.say || s.goal || ''} placeholder={t('agent.say')} className="bg-surface text-[12.5px]"
                onChange={e => update(x => { x.config.script[i].say = e.target.value; delete x.config.script[i].goal; })} />
              <Textarea rows={2} value={s.chat_say || ''} placeholder={t('agent.chatSay')} className="bg-surface text-[12.5px]"
                onChange={e => update(x => { x.config.script[i].chat_say = e.target.value || undefined; })} />
            </div>
          </div>
        ))}
      </Section>

      <Section icon={<ListOrdered />} title={t('agent.fields')} sub={t('agent.fieldsHelp')}
        right={<AddButton onClick={() => update(x => { x.config.appointment_fields.push({ id: '', label: '', required: false }); })} />}>
        {c.appointment_fields.map((f, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input value={f.id} placeholder="id" onChange={e => update(x => { x.config.appointment_fields[i].id = e.target.value.trim(); })} className="h-8 w-40 font-mono text-[12.5px]" />
            <Input value={f.label} placeholder={t('agent.label')} onChange={e => update(x => { x.config.appointment_fields[i].label = e.target.value; })} className="h-8 w-56" />
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <Switch checked={Boolean(f.required)} label={t('agent.required')} onCheckedChange={v => update(x => { x.config.appointment_fields[i].required = v; })} />
              {t('agent.required')}
            </label>
            <Input value={f.note || ''} placeholder={t('agent.note')} onChange={e => update(x => { x.config.appointment_fields[i].note = e.target.value || undefined; })} className="h-8 min-w-48 flex-1" />
            <RowTools onUp={() => update(x => move(x.config.appointment_fields, i, -1))} onDown={() => update(x => move(x.config.appointment_fields, i, 1))}
              onRemove={() => update(x => { x.config.appointment_fields.splice(i, 1); })} />
          </div>
        ))}
      </Section>

      <Section icon={<PhoneForwarded />} title={t('agent.handoff')} sub={t('agent.handoffHelp')}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-muted uppercase">{t('asst.triggers')}</span>
          <AddButton onClick={() => update(x => { x.config.handoff.triggers.push({ id: '', description: '' }); })} />
        </div>
        {h.triggers.map((tr, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input value={tr.id} placeholder="id" onChange={e => update(x => { x.config.handoff.triggers[i].id = e.target.value.trim(); })} className="h-8 w-44 font-mono text-[12.5px]" />
            <Input value={tr.description} placeholder={t('agent.when')} onChange={e => update(x => { x.config.handoff.triggers[i].description = e.target.value; })} className="h-8 min-w-48 flex-1" />
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <Switch checked={Boolean(tr.urgent)} label={t('asst.urgent')} onCheckedChange={v => update(x => { x.config.handoff.triggers[i].urgent = v || undefined; })} />
              {t('asst.urgent')}
            </label>
            <RowTools onUp={() => update(x => move(x.config.handoff.triggers, i, -1))} onDown={() => update(x => move(x.config.handoff.triggers, i, 1))}
              onRemove={() => update(x => { x.config.handoff.triggers.splice(i, 1); })} />
          </div>
        ))}
        <Field label={t('agent.handoffSteps')} hint={t('agent.oneLine')}>
          <Textarea rows={3} value={text(h[stepsKey] as string[] | undefined)} className="text-[12.5px]"
            onChange={e => update(x => { x.config.handoff[stepsKey] = lines(e.target.value); })} />
        </Field>
        <Field label={t('agent.sayBefore')}>
          <Input value={h.say_before_transfer} onChange={e => update(x => { x.config.handoff.say_before_transfer = e.target.value; })} />
        </Field>
        <Field label={t('agent.noAnswer')}>
          <Textarea rows={2} value={h.admin_no_answer?.say || ''} className="text-[12.5px]"
            onChange={e => update(x => { x.config.handoff.admin_no_answer = { ...x.config.handoff.admin_no_answer, say: e.target.value }; })} />
        </Field>
        <Field label={t('agent.busy')}>
          <Textarea rows={2} value={h.admin_busy_or_offline || ''} className="text-[12.5px]"
            onChange={e => update(x => { x.config.handoff.admin_busy_or_offline = e.target.value || undefined; })} />
        </Field>
      </Section>

      <Section icon={<Languages />} title={t('agent.languages')} sub={t('agent.languagesHelp')}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {LANGUAGES.map(code => {
            const on = langs.includes(code);
            return (
              <label key={code} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-[13px]">
                <span>{t(`agent.lang.${code}`)}</span>
                {/* At least one language stays on. */}
                <Switch checked={on} disabled={on && langs.length === 1} label={t(`agent.lang.${code}`)}
                  onCheckedChange={v => update(x => {
                    const cur = businessLanguages(x.config);
                    x.config.languages = LANGUAGES.filter(l => (l === code ? v : cur.includes(l)));
                  })} />
              </label>
            );
          })}
        </div>
      </Section>

      <Section icon={<Ear />} title={t('agent.keyterms')} sub={t('agent.keytermsHelp')}>
        <Textarea rows={5} value={text(c.speech_to_text?.keyterms)} className="font-mono text-[12.5px]"
          onChange={e => update(x => {
            const stt = x.config.speech_to_text || { provider: 'deepgram', model: 'nova-3', keyterms: [] };
            x.config.speech_to_text = { ...stt, keyterms: lines(e.target.value) };
          })} />
      </Section>
    </div>
  );
}
