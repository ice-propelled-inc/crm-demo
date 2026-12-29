/* Agent harness: the settings of one business (config.harness) over the default values and the general rules shared by
   all businesses (agent_harness).
   Live only: the defaults live in the backend code (supabase/functions/_shared/harness.ts). */
import { Fragment, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorText } from '@/lib/query';
import { Cpu, Eye, MessageSquareText, MessagesSquare, Mic, Plus, RotateCcw, Save, ShieldCheck, Timer, Trash2 } from 'lucide-react';
import { useApp } from '@/store/app';
import { loadHarness, saveHarness } from '@/store/actions';
import { useI18n, type TKey } from '@/i18n';
import { cn } from '@/lib/cn';
import { usePlatformAdmin, useRole } from '@/hooks';
import { usePhoneOpen } from '@/hooks';
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Segmented, Select, Switch, Textarea } from '@/components/ui';
import type { Harness, SilenceReaction } from '@/types';
import { HistoryButton, PromptPreview, update, useDraft } from './dataTools';
import { ConfigTransfer, TransferButtons } from './transferTools';
import { exportHarness } from '@/lib/transfer';
import { PHONE_MODELS, VOICE_MODELS, VOICES } from '@/lib/models';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// Same rule as the backend: objects merge key by key, lists and values replace.
export function mergeHarness<T>(base: T, over: unknown): T {
  if (!isObj(over)) return (over ?? base) as T;
  const out: Obj = { ...(isObj(base) ? base : {}) };
  for (const [k, v] of Object.entries(over)) {
    if (v === null || v === undefined) continue;
    out[k] = isObj(v) && isObj(out[k]) ? mergeHarness(out[k], v) : v;
  }
  return out as T;
}

const getPath = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (isObj(v) ? v[k] : undefined), o);
function setPath(o: Obj, path: string, value: unknown) {
  const keys = path.split('.');
  let cur = o;
  for (const k of keys.slice(0, -1)) { if (!isObj(cur[k])) cur[k] = {}; cur = cur[k] as Obj; }
  cur[keys[keys.length - 1]] = value;
}
function delPath(o: Obj, path: string) {
  const keys = path.split('.');
  const parents: Obj[] = [o];
  for (const k of keys.slice(0, -1)) { const n = parents[parents.length - 1][k]; if (!isObj(n)) return; parents.push(n); }
  delete parents[parents.length - 1][keys[keys.length - 1]];
  // Drop the objects the delete left empty.
  for (let i = parents.length - 1; i > 0; i--) if (!Object.keys(parents[i]).length) delete parents[i - 1][keys[i - 1]];
}

type Kind = 'lines' | 'text' | 'string' | 'number' | 'silence' | 'choice';
/** choice: names = the known names; with `by` (the path of the provider field) they are a list for each provider. empty = the text for no value,
    optional = no value is allowed. */
interface FieldDef {
  path: string; kind: Kind; label: TKey; hint?: TKey; ownHint?: TKey; step?: number;
  names?: Record<string, string[]>; by?: string; empty?: TKey; optional?: boolean;
}
interface Group { icon: ReactNode; title: TKey; fields: FieldDef[] }

// The fields that belong to a provider: another provider clears them.
const BELONGS: Record<string, string[]> = {
  'phone.model_provider': ['phone.model'],
  'phone.voice_provider': ['phone.voice_id', 'phone.voice_model'],
};

// The general rules are the same for all businesses.
const RULES: Group = { icon: <ShieldCheck />, title: 'harness.g.rules', fields: [
  { path: 'rules', kind: 'lines', label: 'harness.rules', hint: 'agent.oneLine' },
  { path: 'phone_rules', kind: 'lines', label: 'harness.phoneRules', hint: 'agent.oneLine' },
] };
// The settings of one business. The shared harness keeps their default values.
const SETTINGS: Group[] = [
  { icon: <Cpu />, title: 'harness.g.phoneModel', fields: [
    { path: 'phone.model_provider', kind: 'choice', names: PHONE_MODELS, label: 'harness.modelProvider', hint: 'harness.modelProviderHelp' },
    { path: 'phone.model', kind: 'choice', names: PHONE_MODELS, by: 'phone.model_provider', empty: 'harness.choose', label: 'harness.model' },
    { path: 'phone.temperature', kind: 'number', label: 'harness.temperature', hint: 'harness.temperatureHelp', step: 0.1 },
  ] },
  { icon: <MessagesSquare />, title: 'harness.g.chatModel', fields: [
    { path: 'chat.model', kind: 'string', label: 'harness.chatModel', hint: 'harness.chatModelHelp' },
    { path: 'chat.temperature', kind: 'number', label: 'harness.temperature', hint: 'harness.temperatureHelp', step: 0.1 },
  ] },
  { icon: <Mic />, title: 'harness.g.voice', fields: [
    { path: 'phone.voice_provider', kind: 'choice', names: VOICES, label: 'harness.voiceProvider', hint: 'harness.voiceProviderHelp' },
    { path: 'phone.voice_id', kind: 'choice', names: VOICES, by: 'phone.voice_provider', empty: 'harness.chooseVoice', label: 'harness.voiceId', hint: 'harness.voiceIdHelp' },
    { path: 'phone.voice_model', kind: 'choice', names: VOICE_MODELS, by: 'phone.voice_provider', empty: 'harness.voiceModelDefault', optional: true, label: 'harness.voiceModel', hint: 'harness.voiceModelHelp' },
    { path: 'phone.voice_speed', kind: 'number', label: 'harness.voiceSpeed', hint: 'harness.voiceSpeedHelp', step: 0.05 },
  ] },
  { icon: <MessageSquareText />, title: 'harness.g.style', fields: [
    { path: 'style.phone', kind: 'text', label: 'harness.stylePhone' },
    { path: 'style.chat', kind: 'text', label: 'harness.styleChat' },
  ] },
  { icon: <Timer />, title: 'harness.g.pace', fields: [
    { path: 'phone.wait_sec', kind: 'number', label: 'harness.wait', hint: 'harness.waitHelp', step: 0.1 },
    { path: 'phone.interrupt_words', kind: 'number', label: 'harness.interrupt', hint: 'harness.interruptHelp' },
    { path: 'phone.silence', kind: 'silence', label: 'harness.silence', hint: 'harness.silenceHelp', ownHint: 'harness.silenceOwn' },
    { path: 'phone.end_after_silence_sec', kind: 'number', label: 'harness.endSilence' },
    { path: 'quality.expected_latency_ms', kind: 'number', label: 'harness.expectedLatency', hint: 'harness.expectedLatencyHelp' },
  ] },
];

const OTHER = '\u0000other';

/** A list of known names, with "Other" to type any other name. */
function Choice({ name, value, options, empty, optional, disabled, onChange }: {
  name: string; value: string; options: string[]; empty?: string; optional?: boolean; disabled?: boolean; onChange: (v: string) => void;
}) {
  const { t } = useI18n();
  const [typing, setTyping] = useState(false);
  const known = options.includes(value);
  const other = !options.length || (value !== '' && !known) || typing;
  return (
    <div className="flex flex-wrap gap-2">
      {options.length > 0 && (
        <Select aria-label={name} value={other ? OTHER : value} disabled={disabled} className="h-8 min-w-52 flex-1"
          onChange={e => { const v = e.target.value; setTyping(v === OTHER); onChange(v === OTHER ? '' : v); }}>
          {(optional || (!value && !other)) && <option value="">{empty}</option>}
          {options.map(o => <option key={o} value={o}>{o}</option>)}
          <option value={OTHER}>{t('harness.other')}</option>
        </Select>
      )}
      {other && <Input aria-label={name} value={value} disabled={disabled} placeholder={t('harness.typeName')} className="h-8 min-w-52 flex-1"
        onChange={e => { setTyping(true); onChange(e.target.value); }} />}
    </div>
  );
}

function Value({ f, value, provider, disabled, onChange }: { f: FieldDef; value: unknown; provider?: string; disabled?: boolean; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const name = t(f.label);
  if (f.kind === 'lines') {
    const v = (value as string[] | undefined) || [];
    return <Textarea aria-label={name} rows={Math.min(10, Math.max(3, v.length + 1))} value={v.join('\n')} disabled={disabled} className="text-[12.5px]"
      onChange={e => onChange(e.target.value.split('\n'))} />;
  }
  if (f.kind === 'choice') {
    const names = f.names || {};
    // A new provider starts a new list (key).
    return <Choice key={provider} name={name} value={String(value ?? '')} options={f.by ? names[(provider || '').trim()] || [] : Object.keys(names)}
      empty={f.empty && t(f.empty)} optional={f.optional} disabled={disabled} onChange={onChange} />;
  }
  if (f.kind === 'text') return <Textarea aria-label={name} rows={2} value={String(value ?? '')} disabled={disabled} className="text-[12.5px]" onChange={e => onChange(e.target.value)} />;
  if (f.kind === 'number') {
    return <Input aria-label={name} type="number" step={f.step || 1} value={value === undefined ? '' : String(value)} disabled={disabled} className="h-8 w-32"
      onChange={e => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />;
  }
  if (f.kind === 'silence') {
    const list = ((value as SilenceReaction[] | undefined) || []);
    const set = (fn: (l: SilenceReaction[]) => void) => { const l = structuredClone(list); fn(l); onChange(l); };
    return (
      <div className="grid grid-cols-1 gap-2">
        {list.map((s, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-2 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {t('harness.after')}
              <Input aria-label={`${t('harness.after')}, ${t('harness.sec')}`} type="number" min={1} value={s.after_sec} disabled={disabled} className="h-8 w-20" onChange={e => set(l => { l[i].after_sec = Number(e.target.value); })} />
              {t('harness.sec')} · {t('harness.maxTimes')}
              <Input aria-label={t('harness.maxTimes')} type="number" min={1} value={s.max_times} disabled={disabled} className="h-8 w-20" onChange={e => set(l => { l[i].max_times = Number(e.target.value); })} />
              {!disabled && <Button variant="ghost" size="icon-sm" className="ml-auto text-rose-600" aria-label={t('data.remove')} title={t('data.remove')}
                onClick={() => set(l => { l.splice(i, 1); })}><Trash2 /></Button>}
            </div>
            <Textarea aria-label={name} rows={3} value={s.prompt} disabled={disabled} className="bg-surface text-[12.5px]" onChange={e => set(l => { l[i].prompt = e.target.value; })} />
          </div>
        ))}
        {!disabled && <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => set(l => { l.push({ after_sec: 15, max_times: 3, prompt: '' }); })}><Plus />{t('data.add')}</Button>}
      </div>
    );
  }
  return <Input aria-label={name} value={String(value ?? '')} disabled={disabled} className="h-8" onChange={e => onChange(e.target.value)} />;
}

// Lists edited one item per line: trimmed, empty lines dropped before saving.
function cleanHarness(h: Obj): Obj {
  const out = structuredClone(h);
  for (const k of ['rules', 'phone_rules']) if (Array.isArray(out[k])) out[k] = (out[k] as string[]).map(x => x.trim()).filter(Boolean);
  return out;
}

export function HarnessEditor() {
  const { t, lang } = useI18n();
  const mode = useApp(s => s.mode);
  const business = useApp(s => s.business)!;
  const { config } = useDraft();
  const platform = usePlatformAdmin();
  const owner = useRole() === 'owner';
  // The shared harness is for platform administrators; an owner changes only their business.
  const [chosen, setScope] = useState<'shared' | 'business'>('business');
  const scope = platform ? chosen : 'business';
  const q = useQuery({
    queryKey: ['harness', business.id],
    queryFn: async () => { const r = await loadHarness(); return { defaults: r.defaults, shared: (r.shared || {}) as Obj }; },
    enabled: mode === 'live',
  });
  const loaded = q.data;
  const error = errorText(q.error);
  const [draft, setDraft] = useState<Obj | null>(null);  // shared harness being edited
  const client = useQueryClient();
  const saving = useMutation({
    mutationFn: (d: Obj) => saveHarness(cleanHarness(d) as Partial<Harness>),
    onSuccess: async ok => {
      if (!ok) return;
      await client.invalidateQueries({ queryKey: ['harness'] });
      setDraft(null);
    },
  });
  const [preview, setPreview] = useState(false);
  const phoneOpen = usePhoneOpen();

  const load = () => { setDraft(null); void q.refetch(); };

  if (mode !== 'live') return <Card><Empty icon={<Cpu />} title={t('harness.liveOnly')}>{t('harness.liveOnlyHelp')}</Empty></Card>;
  if (error) return <Card><Empty icon={<Cpu />} title={t('harness.cannotLoad')} action={<Button onClick={load}>{t('harness.retry')}</Button>}>{error}</Empty></Card>;
  if (!loaded) return <Card><p className="p-4 text-[13px] text-muted">{t('common.loading')}</p></Card>;

  const shared = draft || loaded.shared;
  const sharedFull = mergeHarness(loaded.defaults, shared);
  const own = (config.harness || {}) as Obj;
  const bizName = (lang === 'ru' && business.label_ru) || config.clinic.name;

  // undefined = back to the value of the level below. Another provider clears the fields that belong to it.
  const change = (h: Obj, base: unknown, path: string, v: unknown | undefined) => {
    const before = getPath(mergeHarness(base, h), path);
    if (v === undefined) delPath(h, path); else setPath(h, path, v);
    if (!BELONGS[path] || getPath(mergeHarness(base, h), path) === before) return;
    for (const p of BELONGS[path]) { if (v === undefined) delPath(h, p); else setPath(h, p, ''); }
  };
  const editShared = (path: string, v: unknown | undefined) => {
    const d = structuredClone(shared);
    change(d, loaded.defaults, path, v);
    setDraft(d);
  };
  const editOwn = (path: string, v: unknown | undefined) => update(x => {
    const h = structuredClone((x.config.harness || {}) as Obj);
    change(h, sharedFull, path, v);
    if (Object.keys(h).length) x.config.harness = h; else delete x.config.harness;
  });

  const save = () => { if (draft) saving.mutate(draft); };

  return (
    <div className="grid grid-cols-1 gap-4 pb-16">
      <div className="flex flex-wrap items-center gap-2">
        {platform && (
          <Segmented<'shared' | 'business'> value={scope} onChange={setScope}
            options={[{ value: 'business', label: t('harness.business', { name: bizName }) }, { value: 'shared', label: t('harness.shared') }]} />
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={() => setPreview(true)}><Eye />{t('preview.title')}</Button>
          {scope === 'shared'
            ? <TransferButtons kind="shared-harness" onExport={() => exportHarness(cleanHarness(shared))} onImport={f => setDraft(f.data)} />
            : <ConfigTransfer kind="ai-settings" canImport={owner} />}
          {scope === 'shared' && <HistoryButton business="*" onRestored={load} />}
        </div>
      </div>
      <p className="text-[13px] leading-relaxed text-muted">{scope === 'shared' ? t('harness.sharedHelp') : t('harness.businessHelp')}</p>

      <fieldset disabled={!owner} className="m-0 grid grid-cols-1 min-w-0 gap-4 border-0 p-0">
      {(scope === 'shared' ? [RULES, ...SETTINGS] : SETTINGS).map(g => (
        <Fragment key={g.title}>
        {scope === 'shared' && g === SETTINGS[0] && (
          <div className="mt-2">
            <h2 className="text-[15px] font-semibold text-fg">{t('harness.defaults')}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">{t('harness.defaultsHelp')}</p>
          </div>
        )}
        <Card>
          <CardHeader icon={g.icon} title={t(g.title)} />
          <div className="grid grid-cols-1 gap-4 border-t border-line p-4">
            {g.fields.map(f => {
              if (scope === 'shared') {
                const changed = getPath(shared, f.path) !== undefined;
                return (
                  <Field group key={f.path} label={
                    <span className="flex items-center gap-2">{t(f.label)}
                      {changed && <button type="button" className="inline-flex items-center gap-1 text-[11px] font-normal text-teal-700 hover:underline dark:text-teal-300"
                        onClick={() => editShared(f.path, undefined)}><RotateCcw className="size-3" />{t('harness.toDefault')}</button>}
                    </span>
                  } hint={f.hint && t(f.hint)}>
                    <Value f={f} value={getPath(sharedFull, f.path)} provider={f.by && getPath(sharedFull, f.by) as string} onChange={v => editShared(f.path, v)} />
                  </Field>
                );
              }
              const mine = getPath(own, f.path) !== undefined;
              return (
                <Field group key={f.path} hint={[f.hint, f.ownHint].filter(k => k !== undefined).map(k => t(k)).join(' ') || undefined} label={
                  <span className="flex items-center gap-2">{t(f.label)}
                    <span className="ml-auto flex items-center gap-1.5 text-[11px] font-normal">
                      <Switch checked={mine} label={`${t(f.label)}: ${t('harness.own')}`}
                        onCheckedChange={on => editOwn(f.path, on ? structuredClone(getPath(sharedFull, f.path)) : undefined)} />
                      {mine ? <Badge tone="violet">{t('harness.own')}</Badge> : t('harness.fromShared')}
                    </span>
                  </span>
                }>
                  <div className={cn(!mine && 'opacity-60')}>
                    <Value f={f} value={mine ? getPath(own, f.path) : getPath(sharedFull, f.path)} provider={f.by && getPath(mergeHarness(sharedFull, own), f.by) as string} disabled={!mine} onChange={v => editOwn(f.path, v)} />
                  </div>
                </Field>
              );
            })}
          </div>
        </Card>
        </Fragment>
      ))}
      </fieldset>

      {scope === 'shared' && (
        <div className={cn('pointer-events-none sticky z-20 flex justify-end', phoneOpen ? 'bottom-4' : 'bottom-20')}>
          <div className={cn('pointer-events-auto flex items-center gap-2 rounded-2xl border border-line bg-surface/95 p-2 pl-4 shadow-pop backdrop-blur transition',
            draft ? 'opacity-100' : 'opacity-0 translate-y-2 pointer-events-none')}>
            <Badge tone="amber" dot pulse>{t('harness.unsavedShared')}</Badge>
            <Button variant="ghost" onClick={() => setDraft(null)}>{t('data.discard')}</Button>
            <Button variant="primary" onClick={save} disabled={saving.isPending}><Save />{saving.isPending ? t('data.saving') : t('harness.saveShared')}</Button>
          </div>
        </div>
      )}

      <PromptPreview open={preview} onOpenChange={setPreview} shared={scope === 'shared' && draft ? (cleanHarness(draft) as Partial<Harness>) : undefined} />
    </div>
  );
}
