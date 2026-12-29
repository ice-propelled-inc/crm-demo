/* Data shapes of the crm-demo backend (supabase/migrations) and of the business seed files. */
import type { TKey } from '@/i18n';

export type Speaker = 'ai' | 'caller' | 'admin' | 'system';
export type CallMode = 'ringing' | 'ai' | 'admin' | 'transferring';
export type CallStatus = 'ringing' | 'active' | 'ended';
export type Channel = 'phone' | 'chat';
export type OperationMode = 'copilot' | 'overflow' | 'autonomous';
export type Availability = 'available' | 'busy' | 'offline';
export type DataMode = 'live' | 'demo';

export interface Call {
  id: string;
  phone?: string | null;
  channel?: Channel;
  started_at: string;
  ended_at?: string | null;
  status: CallStatus;
  mode: CallMode;
  outcome?: string | null;
  handoff_reason?: string | null;
  recording_url?: string | null;
  admin_recording_url?: string | null;
  twilio_call_sid?: string | null;
  business?: string;
}

export interface Message {
  id?: number | string;
  call_id: string;
  speaker: Speaker;
  text: string;
  created_at: string;
}

export interface Suggestions {
  next_question?: string;
  kb_answer?: string;
  handoff_warning?: string;
}

export interface CallState {
  call_id: string;
  stage?: string | null;
  script_step?: string | null;
  fields: Record<string, string>;
  handoff_reason?: string | null;
  suggestions: Suggestions;
  visitedStages: string[];
  visitedSteps: string[];
  updated_at?: string;
}

export interface Appointment {
  id: string;
  call_id?: string | null;
  doctor_id?: string | null;
  service_id?: string | null;
  start?: string | null;
  end?: string | null;
  name?: string | null;
  phone?: string | null;
  status: string;
  created_at?: string;
  [k: string]: unknown;
}

export interface Task {
  id: string;
  type: string;
  status: string;
  name?: string | null;
  phone?: string | null;
  reason?: string | null;
  call_id?: string | null;
  appointment_id?: string | null;
  due_at?: string | null;
  created_at?: string;
}

export interface NotificationRow {
  id?: number | string;
  appointment_id?: string | null;
  event: string;
  channel: string;
  recipient?: string | null;
  text: string;
  status: string;
  error?: string | null;
  created_at: string;
}

export interface NotifEvent { enabled: boolean; template: string; hours_before?: number }
export interface NotificationSettings { channel: string; channels?: string[]; events: Record<string, NotifEvent> }

export interface Settings {
  operation_mode: OperationMode;
  admin_availability: Availability;
  notifications: NotificationSettings;
}

/* ---------- agent-config.json ---------- */

export interface Service {
  id: string; name: string; urgent?: boolean; price_min: number; price_max: number;
  price_note?: string; duration_min: number; speciality: string;
}
export interface Field { id: string; label: string; required?: boolean; note?: string; values?: string[] }
export interface Stage { id: string; label: string }
export interface ScriptStep { step: string; stage: string; say?: string; chat_say?: string; goal?: string; collects?: string[]; when?: string }
export interface Trigger { id: string; description: string; urgent?: boolean }
export interface BusinessInfo {
  name: string; timezone: string; currency: string; admin_ring_timeout_sec: number;
  chat_timeout_sec?: number; address?: string; language?: string; [k: string]: unknown;
}
export interface ModeInfo { id: OperationMode; label: string; call?: string; chat?: string }

export type CatalogStatus = 'available' | 'reserved' | 'coming' | 'sold';
/** One catalog item (the breeder's puppy). */
export interface CatalogItem {
  id: string; name: string; status: CatalogStatus;
  breed?: string; sex?: 'male' | 'female' | ''; colour?: string; birth_date?: string; price?: number; photo?: string; note?: string;
}

export interface AgentConfig {
  version?: number;
  labels?: Record<string, string>;
  clinic: BusinessInfo;
  business?: BusinessInfo;
  settings?: {
    operation_mode?: OperationMode; operation_modes?: ModeInfo[];
    admin_availability?: Availability; notifications?: NotificationSettings;
  };
  knowledge_base: { faq: { q: string; a: string; quick?: boolean }[]; files?: unknown[] };
  catalog?: CatalogItem[];
  services: Service[];
  appointment_fields: Field[];
  appointment_statuses: { id: string; label: string; meaning?: string }[];
  task_types?: { id: string; label: string; created_when?: string }[];
  task_statuses?: { id: string; label: string; set_by?: string }[];
  funnel_stages: Stage[];
  script: ScriptStep[];
  rules: Record<string, string | string[]>;
  handoff: {
    triggers: Trigger[]; say_before_transfer: string;
    admin_no_answer: { say: string; [k: string]: unknown };
    admin_busy_or_offline?: string; urgent_case_steps?: string[]; handoff_steps?: string[]; [k: string]: unknown;
  };
  speech_to_text?: { provider?: string; model: string; language?: string; keyterms: string[] };
  /** Languages of the AI assistant (en, zh, fr, ru). Empty = English only. */
  languages?: string[];
  prompts?: { agent: string; chat?: string; observer?: string };
  /** This business's changes to the shared agent harness. */
  harness?: Record<string, unknown>;
  [k: string]: unknown;
}

/* ---------- schedule.json ---------- */

export type Hours = [string, string];
export interface Resource {
  id: string; name: string; speciality: string; speciality_label?: string; idOptCols?: number[];
  shift_cycle?: { start: string; on: number; off: number };
  working_hours: Record<string, Hours>;
  busy?: { days: string[]; from: string; to: string; label: string }[];
  [k: string]: unknown;
}
export interface Schedule {
  version?: number; timezone?: string; slot_step_min: number; booking_horizon_days?: number;
  clinic_hours: Record<string, Hours | null>;
  business_hours?: Record<string, Hours | null>;
  columns?: { idOptCol: number; name: string }[];
  doctors: Resource[];
  resources?: Resource[];
  travel_buffer_min?: number;
  shift_note?: string;
  [k: string]: unknown;
}

/** A business on the desk. `path`: seed files published with the page; none = added on the desk (data in business_data). */
export interface BusinessEntry {
  id: string; label: string; label_ru?: string | null; icon?: string | null; path?: string; replay?: boolean;
  vapi_assistant_id?: string | null; archived?: boolean;
  /** Optional pictures (paths from the page): a mascot over the business card, an app icon in the phone. */
  mascot?: string | null; app_icon?: string | null;
}

/* ---------- agent harness (shared rules, default values that a business can replace; supabase/functions/_shared/harness.ts) ---------- */

export interface SilenceReaction { after_sec: number; max_times: number; prompt: string }
export interface Harness {
  rules: string[];
  phone_rules: string[];
  style: { phone: string; chat: string };
  phone: {
    model_provider: string; model: string; temperature: number; voice_provider: string; voice_id: string; voice_model: string; voice_speed: number;
    wait_sec: number; interrupt_words: number; end_after_silence_sec: number; silence: SilenceReaction[];
  };
  chat: { model: string; temperature: number };
  quality: { expected_latency_ms: number };
}
export interface HistoryVersion {
  id: number; note: string | null; created_at: string;
  /** Business versions: the prompt text the version made, and whether a rollback now makes another prompt. */
  prompt_phone?: string | null; prompt_chat?: string | null; differs?: boolean | null;
}

/* ---------- replay.json (scripted demo scenarios) ---------- */

export interface ReplayScenario {
  id: string; label: string; label_ru?: string; phone?: string; channel?: Channel;
  needs?: Partial<Pick<Settings, 'operation_mode' | 'admin_availability'>>;
  steps: Record<string, any>[];
}
export interface ReplayFile { version?: number; scenarios: ReplayScenario[] }

/* ---------- UI ---------- */

export interface Incoming {
  phone?: string | null;
  label: string;
  ringUntil: number | null;
  timeoutText?: string;
  canAnswer: boolean;
  transfer?: boolean;
  callId?: string | null;
  sameDevice?: boolean;
  onAnswer?: () => void;
  onDecline?: () => void;
}

/** A status chip. `text` and `hint` are message keys, shown in the current language; `detail` (a backend message) as is. */
export interface StatusBadge {
  text: TKey; vars?: Record<string, string | number>; tone: 'green' | 'amber' | 'red' | 'gray' | 'violet'; hint?: TKey; detail?: string;
}
