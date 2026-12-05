/* Schedule logic, same rules as the backend (_shared/schedule.ts) and the original page. */
import type { AgentConfig, Appointment, Resource, Schedule, Service } from '@/types';
import { DAYS, addDays, dateKey, nowMin, startOfDay, toMin } from './time';

export interface SchedCtx { config: AgentConfig; schedule: Schedule; appointments: Record<string, Appointment> }

export const doctorById = (c: SchedCtx, id?: string | null) => (id ? c.schedule.doctors.find(d => d.id === id) : undefined);
export const serviceById = (c: SchedCtx, id?: string | null) => (id ? c.config.services.find(s => s.id === id) : undefined);
export const doctorsFor = (c: SchedCtx, speciality: string) => c.schedule.doctors.filter(d => d.speciality === speciality);
export const columnName = (c: SchedCtx, id: number) => c.schedule.columns?.find(x => x.idOptCol === id)?.name || `Column ${id}`;

// Rotating shifts ("2/2"): shift_cycle { start: "YYYY-MM-DD" (first working day), on: 2, off: 2 }.
export function onShift(doc: Resource, date: Date) {
  const cyc = doc.shift_cycle;
  if (!cyc) return true;
  const [y, mo, da] = cyc.start.split('-').map(Number);
  const n = Math.round((startOfDay(date).getTime() - new Date(y, mo - 1, da).getTime()) / 86400000);
  const len = cyc.on + cyc.off;
  return ((n % len) + len) % len < cyc.on;
}

export function workRange(doc: Resource, date: Date): [number, number] | null {
  if (!onShift(doc, date)) return null;
  const r = doc.working_hours?.[DAYS[date.getDay()]];
  return r ? [toMin(r[0]), toMin(r[1])] : null;
}

export function busyBlocks(doc: Resource, date: Date) {
  const k = DAYS[date.getDay()];
  return (doc.busy || []).filter(b => b.days.includes(k)).map(b => ({ from: toMin(b.from), to: toMin(b.to), label: b.label }));
}

export function bookedBlocks(c: SchedCtx, docId: string, date: Date) {
  const k = dateKey(date);
  return Object.values(c.appointments)
    .filter(a => a.doctor_id === docId && a.start && a.end && a.start.slice(0, 10) === k && a.status !== 'cancelled')
    .map(a => ({ from: toMin(a.start!.slice(11, 16)), to: toMin(a.end!.slice(11, 16)), appt: a }));
}

export function isFree(c: SchedCtx, doc: Resource, date: Date, from: number, dur: number) {
  const w = workRange(doc, date);
  if (!w || from < w[0] || from + dur > w[1]) return false;
  if (dateKey(date) === dateKey(new Date()) && from <= nowMin()) return false;
  if (startOfDay(date) < startOfDay(new Date())) return false;
  // Field services keep travel_buffer_min free before and after every job and busy block.
  const buf = c.schedule.travel_buffer_min || 0;
  return ![...busyBlocks(doc, date), ...bookedBlocks(c, doc.id, date)].some(b => from < b.to + buf && from + dur + buf > b.from);
}

export function freeSlots(c: SchedCtx, doc: Resource, date: Date, dur: number) {
  const w = workRange(doc, date);
  if (!w) return [];
  const out: number[] = [];
  for (let m = w[0]; m + dur <= w[1]; m += c.schedule.slot_step_min) if (isFree(c, doc, date, m, dur)) out.push(m);
  return out;
}

export interface Slot { d: Date; m: number; doc: Resource }

// Nearest free slots of a service (for one resource or any resource with the service speciality).
export function nearestSlots(c: SchedCtx, svc: Service, docId?: string | null, limit = 3, fromDay = 0): Slot[] {
  const docs = docId ? [doctorById(c, docId)].filter(Boolean) as Resource[] : doctorsFor(c, svc.speciality);
  const out: Slot[] = [];
  for (let i = fromDay; i < fromDay + 21 && out.length < limit; i++) {
    const d = addDays(new Date(), i);
    const day = docs.flatMap(doc => freeSlots(c, doc, d, svc.duration_min).map(m => ({ d, m, doc }))).sort((a, b) => a.m - b.m);
    out.push(...day.slice(0, limit - out.length));
  }
  return out;
}

export function firstFree(c: SchedCtx, doc: Resource, fromDay: number, dur: number, maxDays = 21) {
  for (let i = fromDay; i < fromDay + maxDays; i++) {
    const d = addDays(new Date(), i);
    const fs = freeSlots(c, doc, d, dur);
    if (fs.length) return { d, m: fs[0], all: fs };
  }
  return null;
}

// The page code uses the dental key names; the other sets use generic ones.
export function normalizeData(config: AgentConfig, schedule: Schedule) {
  config.clinic = config.clinic || config.business!;
  schedule.doctors = schedule.doctors || schedule.resources || [];
  schedule.clinic_hours = schedule.clinic_hours || schedule.business_hours || {};
  return { config, schedule };
}
