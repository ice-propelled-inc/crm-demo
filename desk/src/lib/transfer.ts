/* Export and import of one business's data as JSON files that people and other agents can read and change.
   Three kinds: business data (profile, labels, knowledge base, catalog, services), AI settings (operation modes,
   script, funnel stages, rules, handoff, languages, speech to text, tools, prompts, business harness) and the
   shared harness. Schedule, bookings, tasks and other operational data are not in these files (future plan).
   An import only makes a draft: the user checks it and saves it as a manual change (same checks and history). */
import type { AgentConfig } from '@/types';

export type TransferKind = 'business-data' | 'ai-settings' | 'shared-harness';
const FORMAT_VERSION = 1;

/** The config sections in each file. */
export const SECTIONS: Record<Exclude<TransferKind, 'shared-harness'>, string[]> = {
  'business-data': ['business', 'labels', 'knowledge_base', 'catalog', 'services'],
  'ai-settings': ['operation_modes', 'script', 'funnel_stages', 'rules', 'handoff', 'languages', 'speech_to_text', 'tools', 'prompts', 'harness'],
};

const ABOUT: Record<TransferKind, string> = {
  'business-data': 'Business data of one business: profile, labels, knowledge base, catalog and services. '
    + 'Schedule, bookings and tasks are not in this file.',
  'ai-settings': 'AI assistant settings of one business: operation modes, script, funnel stages, rules, handoff, languages, '
    + 'speech to text, tools, prompts and the business changes to the shared harness ("harness": {} means no changes).',
  'shared-harness': 'Agent harness shared by all businesses. It holds only the changes to the defaults in code: '
    + 'a key that is not in "data" uses the default.',
};

const RULES = [
  'Change only the values in "data". Do not change "format", "format_version" or "business".',
  'Keep the ids (for example service, stage, trigger and tool ids). Other data refers to them.',
  'Keep the formats: dates YYYY-MM-DD, times HH:MM, durations in minutes, language codes en, zh, fr, ru.',
  'Do not add sections. To keep a section as it is on the desk, you can remove it from "data".',
  'After the import the desk shows the changes as a draft. A person checks the draft and saves it.',
];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export interface TransferFile { format: string; format_version: number; business: string; exported_at: string; about: string; rules: string[]; data: Obj }

const formatName = (kind: TransferKind) => `crm-desk.${kind}`;

/** The file content of the business data or AI settings of a config. */
export function exportConfig(kind: Exclude<TransferKind, 'shared-harness'>, business: string, c: AgentConfig): TransferFile {
  const all: Obj = {
    business: c.clinic, labels: c.labels, knowledge_base: c.knowledge_base, catalog: c.catalog, services: c.services,
    operation_modes: c.settings?.operation_modes, script: c.script, funnel_stages: c.funnel_stages, rules: c.rules, handoff: c.handoff,
    languages: c.languages, speech_to_text: c.speech_to_text, tools: c.tools, prompts: c.prompts, harness: c.harness || {},
  };
  const data: Obj = {};
  for (const k of SECTIONS[kind]) if (all[k] !== undefined) data[k] = structuredClone(all[k]);
  return wrap(kind, business, data);
}

export function exportHarness(shared: Obj): TransferFile {
  return wrap('shared-harness', '*', structuredClone(shared));
}

function wrap(kind: TransferKind, business: string, data: Obj): TransferFile {
  return { format: formatName(kind), format_version: FORMAT_VERSION, business, exported_at: new Date().toISOString(), about: ABOUT[kind], rules: RULES, data };
}

/** Download the file in the browser. */
export function downloadJson(name: string, file: TransferFile) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileName = (kind: TransferKind, business: string) =>
  `${kind === 'shared-harness' ? 'shared' : business}-${kind}-${new Date().toISOString().slice(0, 10)}.json`;

export class TransferError extends Error {}

// Expected JSON type of each section: a wrong type stops the import before it touches the draft.
const SHAPE: Record<string, 'object' | 'array'> = {
  business: 'object', labels: 'object', knowledge_base: 'object', catalog: 'array', services: 'array',
  operation_modes: 'array', script: 'array', funnel_stages: 'array', rules: 'object', handoff: 'object',
  languages: 'array', speech_to_text: 'object', tools: 'array', prompts: 'object', harness: 'object',
};

/** Read and check an import file. Gives the file and its "data" sections; throws TransferError with the reason. */
export function readFile(kind: TransferKind, text: string): TransferFile {
  let f: unknown;
  try { f = JSON.parse(text); } catch (e) { throw new TransferError(`not valid JSON (${(e as Error).message})`); }
  if (!isObj(f)) throw new TransferError('the file is not a JSON object');
  if (f.format !== formatName(kind)) {
    throw new TransferError(`the file format is "${String(f.format ?? '')}", this import needs "${formatName(kind)}"`);
  }
  if (f.format_version !== FORMAT_VERSION) throw new TransferError(`format_version ${String(f.format_version)} is not supported (needs ${FORMAT_VERSION})`);
  if (!isObj(f.data)) throw new TransferError('"data" must be an object');
  if (kind !== 'shared-harness') {
    const allowed = SECTIONS[kind];
    const extra = Object.keys(f.data).filter(k => !allowed.includes(k));
    if (extra.length) throw new TransferError(`unknown sections in "data": ${extra.join(', ')}. Allowed: ${allowed.join(', ')}`);
    if (!Object.keys(f.data).length) throw new TransferError('"data" has no sections');
    for (const [k, v] of Object.entries(f.data)) {
      const ok = SHAPE[k] === 'array' ? Array.isArray(v) : isObj(v);
      if (!ok) throw new TransferError(`"${k}" must be ${SHAPE[k] === 'array' ? 'a list' : 'an object'}`);
    }
  }
  return f as unknown as TransferFile;
}

/** Put the sections of an import file into a config draft. Sections not in the file stay as they are. */
export function applyConfig(c: AgentConfig, data: Obj) {
  for (const [k, v] of Object.entries(data)) {
    const val = structuredClone(v);
    if (k === 'business') c.clinic = val as AgentConfig['clinic'];
    else if (k === 'operation_modes') c.settings = { ...(c.settings || {}), operation_modes: val as never };
    else if (k === 'harness') { if (isObj(val) && Object.keys(val).length) c.harness = val; else delete c.harness; }
    else (c as Obj)[k] = val;
  }
}
