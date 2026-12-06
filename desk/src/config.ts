/* Runtime configuration from public/config.js (window.DEMO_CONFIG). */

export interface DemoConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  functionsUrl?: string;
  enableSoftphone?: boolean;
  softphone?: 'twilio' | 'telnyx';
  businessSets?: boolean;
  enableFakeCall?: boolean;
  vapiPublicKey?: string;
  vapiAssistantId?: string;
  vapiAssistants?: Record<string, string>;
  iceServers?: RTCIceServer[];
  defaultMode?: 'live' | 'demo' | 'replay';
  enableReplay?: boolean;
  syncPhoneLine?: boolean;
  defaultBusiness?: string;
  defaultLanguage?: string;
  callerDefaultPhone?: string;
  publicUrl?: string;
  /** OAuth sign-in buttons: google, azure (Microsoft), facebook. Default: all three. */
  authProviders?: string[];
}

declare global {
  interface Window { DEMO_CONFIG?: DemoConfig }
}

export const CFG: DemoConfig = window.DEMO_CONFIG || {};

export const isLiveConfigured = () => Boolean(CFG.supabaseUrl && CFG.supabaseAnonKey);
export const functionsBase = () => CFG.functionsUrl || `${CFG.supabaseUrl}/functions/v1`;
export const demoEnabled = () => CFG.enableReplay !== false;
export const vapiAssistantFor = (business: string) =>
  business === 'dental' ? CFG.vapiAssistantId : CFG.vapiAssistants?.[business];
