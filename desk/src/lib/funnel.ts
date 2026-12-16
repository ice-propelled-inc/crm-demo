/* Script funnel of one conversation: which stages are done, current or still to do. */
import type { AgentConfig, CallState } from '@/types';

export function funnel(cfg: AgentConfig, st: CallState, booked: boolean) {
  // A stage is done when the AI reported it, or when its data is collected: callers often answer out of order.
  // Stages without fields (greeting, intent) are done once a later stage is reached.
  const list = cfg.funnel_stages.filter(s => s.id !== 'handoff');
  const byData = (id: string) => {
    if (id === 'confirmation' || id === 'closing') return id === 'confirmation' && booked;
    const ids = [...new Set(cfg.script.filter(x => x.stage === id).flatMap(x => x.collects || []))];
    if (!ids.length) return false;
    const req = ids.filter(fid => cfg.appointment_fields.find(f => f.id === fid)?.required);
    return (req.length ? req : ids).every(fid => st.fields[fid]);
  };
  const reached = list.map(s => s.id === st.stage || st.visitedStages.includes(s.id) || byData(s.id));
  const last = reached.lastIndexOf(true);
  return list.map((s, i) => {
    const hasFields = cfg.script.some(x => x.stage === s.id && (x.collects || []).length);
    const done = st.visitedStages.includes(s.id) || byData(s.id) || (!hasFields && i < last && s.id !== 'closing');
    return { ...s, state: s.id === st.stage ? 'current' : done ? 'done' : 'todo' } as const;
  });
}
