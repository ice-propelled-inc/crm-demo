/* Desk state: business data, settings and the conversation tables. One entry point (Store) for Live and Demo events. */
import { create } from 'zustand';
import { toast } from 'sonner';
import type {
  AgentConfig, Appointment, BusinessEntry, Call, CallState, DataMode, Incoming, Message, NotificationRow,
  ReplayFile, Schedule, Settings, StatusBadge, Task,
} from '@/types';
import type { SchedCtx } from '@/lib/schedule';
import { setBusinessTz } from '@/lib/time';

export interface AppState {
  ready: boolean;
  loadError: string | null;
  businesses: BusinessEntry[];
  /** Archived businesses (Live): hidden from the switcher, can be brought back. */
  archived: BusinessEntry[];
  business: BusinessEntry | null;
  seed: { config: AgentConfig; schedule: Schedule } | null;
  replay: ReplayFile | null;
  config: AgentConfig | null;
  schedule: Schedule | null;
  settings: Settings | null;

  calls: Record<string, Call>;
  messages: Record<string, Message[]>;
  states: Record<string, CallState>;
  appointments: Record<string, Appointment>;
  tasks: Record<string, Task>;
  notifications: NotificationRow[];

  activeCallId: string | null;
  incoming: Incoming | null;
  mode: DataMode;
  liveStatus: StatusBadge | null;
  lineStatus: StatusBadge | null;
  /** The data editor has unsaved changes: Realtime updates of business_data do not replace them. */
  dataDirty: boolean;
  /** Business data being edited (kept while the presenter moves between pages). */
  dataDraft: { config: AgentConfig; schedule: Schedule } | null;
  /** Open FAQ questions answered in the draft: marked "answered" when the draft is saved. */
  faqResolved: number[];
  replayRunning: string | null;
  replaySpeed: number;
  softphone: 'off' | 'connecting' | 'ready' | 'error';
  /** Browser-to-browser call the administrator answered on this desk (Live). */
  deskCall: string | null;
}

export const useApp = create<AppState>()(() => ({
  ready: false,
  loadError: null,
  businesses: [],
  archived: [],
  business: null,
  seed: null,
  replay: null,
  config: null,
  schedule: null,
  settings: null,
  calls: {},
  messages: {},
  states: {},
  appointments: {},
  tasks: {},
  notifications: [],
  activeCallId: null,
  incoming: null,
  mode: 'demo',
  liveStatus: null,
  lineStatus: null,
  dataDirty: false,
  dataDraft: null,
  faqResolved: [],
  replayRunning: null,
  replaySpeed: 2,
  softphone: 'off',
  deskCall: null,
}));

// "Today" and "now" on the desk follow the time zone of the open business.
useApp.subscribe(s => setBusinessTz(s.config?.clinic?.timezone));

const get = useApp.getState;
const set = useApp.setState;

const emptyState = (callId: string): CallState => ({ call_id: callId, fields: {}, visitedStages: [], visitedSteps: [], suggestions: {} });

/** Listeners for "a conversation arrived" (Live Realtime inserts and Demo scenarios). */
type CallListener = (c: Call) => void;
const newCallListeners = new Set<CallListener>();
export const onNewCall = (fn: CallListener) => { newCallListeners.add(fn); return () => newCallListeners.delete(fn); };

/** Handoff toast text is built by the caller of setHandoffNotifier (it needs labels). */
let handoffNotifier: ((reason: string) => void) | null = null;
export const setHandoffNotifier = (fn: (reason: string) => void) => { handoffNotifier = fn; };

export const Store = {
  reset() {
    set({
      calls: {}, messages: {}, states: {}, appointments: {}, tasks: {}, notifications: [],
      activeCallId: null, incoming: null,
    });
  },

  upsertCall(c: Partial<Call> & { id: string }, opts: { announce?: boolean } = {}) {
    const { calls, activeCallId } = get();
    const prev = calls[c.id];
    const next = { channel: 'phone', ...(prev || {}), ...c } as Call;
    const patch: Partial<AppState> = { calls: { ...calls, [c.id]: next } };
    if (prev && next.handoff_reason && !prev.handoff_reason && next.status !== 'ended') handoffNotifier?.(next.handoff_reason);
    const active = activeCallId ? calls[activeCallId] : undefined;
    if (next.status !== 'ended' && (!active || active.status === 'ended')) patch.activeCallId = next.id;
    set(patch);
    if (!prev && opts.announce && next.status !== 'ended') newCallListeners.forEach(fn => fn(next));
  },

  addMessage(m: Omit<Message, 'created_at'> & { created_at?: string }) {
    const { messages } = get();
    const list = messages[m.call_id] || [];
    if (m.id != null && list.some(x => x.id === m.id)) return;
    const msg: Message = { created_at: new Date().toISOString(), ...m };
    set({ messages: { ...messages, [m.call_id]: [...list, msg] } });
  },

  addMessages(rows: Message[]) {
    const messages = { ...get().messages };
    for (const m of rows) {
      const list = messages[m.call_id] || [];
      if (m.id != null && list.some(x => x.id === m.id)) continue;
      messages[m.call_id] = [...list, m];
    }
    set({ messages });
  },

  setState(s: Partial<CallState> & { call_id: string }) {
    const { states } = get();
    const prev = states[s.call_id] || emptyState(s.call_id);
    const next: CallState = {
      ...prev, ...s,
      fields: { ...prev.fields, ...(s.fields || {}) },
      suggestions: { ...prev.suggestions, ...(s.suggestions || {}) },
      visitedStages: [...new Set([...prev.visitedStages, s.stage].filter(Boolean) as string[])],
      visitedSteps: [...new Set([...prev.visitedSteps, s.script_step].filter(Boolean) as string[])],
    };
    set({ states: { ...states, [s.call_id]: next } });
  },

  upsertAppointment(a: Partial<Appointment> & { id: string }) {
    // Live rows keep fields without their own column (address, order items...) in details.
    const { details, ...cols } = a as Appointment & { details?: Record<string, unknown> };
    const { appointments } = get();
    set({ appointments: { ...appointments, [a.id]: { ...(appointments[a.id] || {}), ...(details || {}), ...cols } as Appointment } });
  },

  upsertTask(tk: Partial<Task> & { id: string }) {
    const { tasks } = get();
    set({ tasks: { ...tasks, [tk.id]: { ...(tasks[tk.id] || {}), ...tk } as Task } });
  },

  addNotification(n: Omit<NotificationRow, 'created_at'> & { created_at?: string }) {
    const { notifications } = get();
    if (n.id != null && notifications.some(x => x.id === n.id)) return;
    set({ notifications: [{ created_at: new Date().toISOString(), ...n }, ...notifications] });
  },

  setIncoming(incoming: Incoming | null) { set({ incoming }); },
};

export const schedCtx = (s: AppState = get()): SchedCtx | null =>
  s.config && s.schedule ? { config: s.config, schedule: s.schedule, appointments: s.appointments } : null;

/** Operation rules, same as the backend (_shared/common.ts). */
export const firstResponder = (s: Settings) =>
  s.operation_mode === 'autonomous' || (s.operation_mode === 'overflow' && s.admin_availability !== 'available') ? 'ai' : 'admin';
export const canHandOff = (s: Settings) => s.admin_availability === 'available';
export const notifyOn = (s: Settings, event: string) =>
  s.notifications.channel !== 'off' && Boolean(s.notifications.events?.[event]?.enabled);

export const toastError = (msg: string) => toast.error(msg);
