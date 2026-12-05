import type { AgentConfig, Settings } from '@/types';

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
export const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Operation mode, availability and notifications from agent-config.json "settings" (no business_settings row). */
export function defaultSettings(config: AgentConfig): Settings {
  const s = config.settings || {};
  return {
    operation_mode: s.operation_mode || 'overflow',
    admin_availability: s.admin_availability || 'available',
    notifications: clone(s.notifications || { channel: 'off', events: {} }),
  };
}

/**
 * Calls made from the phone on this screen and answered on the desk of this screen are the same person:
 * the desk then plays no audio and transcribes only the administrator channel (no echo, no doubled transcript).
 */
export const sameDevice = { callerCallId: null as string | null, deskCallId: null as string | null };
