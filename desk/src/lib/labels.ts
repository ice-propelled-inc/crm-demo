/* Wording that differs per business (agent-config.json "labels") and value formatting for the interface. */
import type { AgentConfig, Call, Message } from '@/types';
import { translateData } from '@/i18n';
import { makeFmt, type Lang } from './time';
import { doctorById, serviceById, type SchedCtx } from './schedule';

export const LABEL_DEFAULTS: Record<string, string> = {
  business: 'Clinic', resource: 'Doctor', resources: 'Doctors', customer: 'Patient',
  booking: 'Appointment', bookings: 'Appointments', admin: 'Administrator', logo: 'BS',
  resource_field: 'doctor', closed: 'The clinic is closed on this day.',
};

/** Raw label from the config (English, as in the seed file). */
export const labelRaw = (config: AgentConfig | null | undefined, k: string) => config?.labels?.[k] ?? LABEL_DEFAULTS[k];
/** Label in the interface language. */
export const label = (config: AgentConfig | null | undefined, k: string, lang: Lang) => translateData(lang, labelRaw(config, k));
export const resourceField = (config: AgentConfig | null | undefined) => labelRaw(config, 'resource_field');

export const statusLabel = (config: AgentConfig, id: string | undefined | null, lang: Lang) =>
  translateData(lang, config.appointment_statuses.find(s => s.id === id)?.label || id || '');
export const reasonLabel = (config: AgentConfig, id?: string | null) =>
  config.handoff.triggers.find(tr => tr.id === id)?.description || id || '';
export const isUrgentReason = (config: AgentConfig, id?: string | null) => Boolean(config.handoff.triggers.find(tr => tr.id === id)?.urgent);

export const taskTypes = (config: AgentConfig) => config.task_types || [
  { id: 'callback', label: 'Callback' }, { id: 'urgent_callback', label: 'Urgent callback' }, { id: 'coverage_check', label: 'Coverage check' }];
export const taskStatuses = (config: AgentConfig) => config.task_statuses ||
  ['pending', 'acknowledged', 'resolved', 'declined'].map(id => ({ id, label: id[0].toUpperCase() + id.slice(1) }));
export const taskTypeLabel = (config: AgentConfig, id: string, lang: Lang) => translateData(lang, taskTypes(config).find(x => x.id === id)?.label || id);
export const taskStatusLabel = (config: AgentConfig, id: string, lang: Lang) => translateData(lang, taskStatuses(config).find(x => x.id === id)?.label || id);

export const isChat = (c?: Call | null) => c?.channel === 'chat';
export const actorOf = (msgs: Message[] | undefined) => ((msgs || []).some(m => m.speaker === 'admin') ? 'staff' : 'ai');

export function initials(text: string) {
  const parts = text.replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || '?').slice(0, 2)).toUpperCase();
}

/** Display value of an intake field (service name, resource name, date and time, enum values). */
export function fieldValue(ctx: SchedCtx, id: string, v: unknown, lang: Lang): string {
  if (v == null || v === '') return '';
  const s = String(v);
  const fmt = makeFmt(lang);
  if (id === 'service') return serviceById(ctx, s)?.name || s;
  if (id === resourceField(ctx.config)) return doctorById(ctx, s)?.name || s;
  if (id === 'datetime') return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) ? fmt.dateTime(s) : s;
  if (id === 'patient_type') return translateData(lang, s === 'new' ? 'New' : s === 'returning' ? 'Returning' : s);
  if (id === 'insurance_type') return translateData(lang, ({ none: 'None', private: 'Private plan', cdcp: 'CDCP' } as Record<string, string>)[s] || s);
  if (id === 'wait_or_drop') return translateData(lang, ({ wait: 'Waits', drop_off: 'Drops off' } as Record<string, string>)[s] || s);
  return s;
}

export function money(n: number, currency: string, lang: Lang) {
  try {
    return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-CA', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch { return `${n} ${currency}`; }
}

/** Lower-case a one-word role label inside a sentence ("Administrator" → "administrator"); names stay as they are. */
export const lower = (s: string) => (/\s/.test(s.trim()) ? s : s.toLowerCase());
