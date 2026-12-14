/* Transcript export (Live, owner): every call and chat of a business for a period, as JSON (all of it) and as
 * Markdown (for reading or pasting into an LLM to analyse and improve the prompt). Data: admin action "transcripts". */
import { callFn } from '@/live/api';

export interface ExportCall {
  id: string;
  channel: 'phone' | 'chat';
  phone: string | null;
  started_at: string;
  ended_at: string | null;
  duration_sec: number | null;
  status: string;
  mode: string;
  outcome: string | null;
  handoff_reason: string | null;
  /** Reply delays of the AI on calls (Vapi turnLatencies, ms); null for chats and calls without data. */
  latency: { turns: number[]; model_avg?: number | null; voice_avg?: number | null; transcriber_avg?: number | null; endpointing_avg?: number | null } | null;
  state: { stage: string | null; script_step: string | null; fields: Record<string, unknown>; handoff_reason: string | null } | null;
  appointments: { start: string; end: string; status: string; [k: string]: unknown }[];
  messages: { speaker: 'ai' | 'caller' | 'admin' | 'system'; text: string; created_at: string }[];
  tools: { name: string; args: unknown; result: unknown; created_at: string }[];
}

export interface TranscriptExport {
  business: string;
  name: string;
  from: string;
  to: string;
  timezone: string;
  exported_at: string;
  /** The expected AI reply delay on calls (harness quality.expected_latency_ms). */
  expected_latency_ms: number | null;
  prompts: { phone: string; chat: string };
  calls: ExportCall[];
}

export const loadTranscripts = (business: string, from: string, to: string) =>
  callFn<TranscriptExport>('admin', { action: 'transcripts', business, from, to });

const SPEAKER = { ai: 'AI', caller: 'Customer', admin: 'Administrator', system: 'System' } as const;

const inTz = (iso: string, tz: string, withDate = false) => {
  const d = new Date(iso);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
      ...(withDate ? { year: 'numeric', month: '2-digit', day: '2-digit' } : {}),
    }).format(d).replace(',', '');
  } catch { return iso; }
};

const duration = (s: number | null) => s == null ? 'not ended' : `${Math.floor(s / 60)}m ${s % 60}s`;
const oneLine = (v: unknown, max = 600) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > max ? `${s.slice(0, max)}… (full text in the JSON file)` : s;
};
const fence = (text: string) => {
  const ticks = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map(x => x.length + 1)));
  return `${ticks}\n${text}\n${ticks}`;
};

// "avg 1595 ± 757, p90 2600, max 3400, 3 of 10 over 1500; turns 900, 1200, ..."
function latencyLine(turns: number[], expected: number | null) {
  const n = turns.length;
  const avg = turns.reduce((a, b) => a + b, 0) / n;
  const std = Math.sqrt(turns.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
  const s = [...turns].sort((a, b) => a - b);
  const over = expected ? `, ${turns.filter(t => t > expected).length} of ${n} over ${expected}` : '';
  return `avg ${Math.round(avg)} ± ${Math.round(std)}, p90 ${s[Math.min(n - 1, Math.ceil(0.9 * n) - 1)]}, max ${s[n - 1]}${over}; turns ${turns.join(', ')}`;
}

export function toMarkdown(x: TranscriptExport): string {
  const phone = x.calls.filter(c => c.channel === 'phone').length;
  const out: string[] = [
    `# Transcripts: ${x.name} (${x.business})`,
    '',
    `Period: ${x.from} to ${x.to}, time zone ${x.timezone}. Exported ${inTz(x.exported_at, x.timezone, true)}.`,
    `Conversations: ${x.calls.length} (phone calls ${phone}, chats ${x.calls.length - phone}).`,
    ...(x.expected_latency_ms ? [`Expected AI reply delay on calls: ${x.expected_latency_ms} ms.`] : []),
    '',
    '## Current prompts',
    '',
    'The prompts the AI assistant has now; older conversations may have run with an earlier version.',
    '',
    '### Phone',
    '',
    fence(x.prompts.phone),
    '',
    '### Chat',
    '',
    fence(x.prompts.chat),
    '',
    '## Conversations',
  ];
  x.calls.forEach((c, i) => {
    out.push('', `### ${i + 1}. ${c.channel === 'phone' ? 'Phone call' : 'Chat'}, ${inTz(c.started_at, x.timezone, true)}`, '');
    const facts = [
      ['Id', c.id],
      ['Customer phone', c.phone],
      ['Duration', duration(c.duration_sec)],
      ['Status', c.status],
      ['Last mode', c.mode],
      ['Outcome', c.outcome || 'none'],
      ['Handoff reason', c.handoff_reason || c.state?.handoff_reason],
      ['Reply delays, ms', c.latency?.turns?.length ? latencyLine(c.latency.turns, x.expected_latency_ms) : null],
      ['Funnel stage', c.state?.stage],
      ['Script step', c.state?.script_step],
      ['Collected fields', c.state?.fields && Object.keys(c.state.fields).length ? oneLine(c.state.fields) : null],
    ] as const;
    for (const [k, v] of facts) if (v) out.push(`- ${k}: ${v}`);
    for (const a of c.appointments) out.push(`- Appointment: ${a.start} to ${a.end}, ${a.status}`);
    out.push('', '#### Transcript', '');
    const lines = [
      ...c.messages.map(m => ({ at: m.created_at, text: `**${SPEAKER[m.speaker] || m.speaker}:** ${m.text}` })),
      ...c.tools.map(tc => ({ at: tc.created_at, text: `*Tool \`${tc.name}\`* ${oneLine(tc.args)} → ${oneLine(tc.result)}` })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    if (!lines.length) out.push('(nothing was said)');
    for (const l of lines) out.push(`- [${inTz(l.at, x.timezone)}] ${l.text}`);
  });
  return out.join('\n') + '\n';
}

export function download(name: string, text: string, type: string) {
  saveBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
}

export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
