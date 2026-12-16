/*
 * Runtime configuration of the Virtual Manager desk. Only public values go here: the page is static.
 * The keys are the same as docs/crm-demo-local/config.js of crm-demo, plus a few interface options at the end.
 *
 * Backend contract (crm-demo/supabase): tables calls, call_messages, call_state, appointments, tasks,
 * notifications, business_settings, business_data (Realtime on, readable with the anon key) and the Edge Functions
 * admin, fake-call, chat, observe, twilio-token / telnyx-token, deepgram-token.
 * Leave supabaseUrl / supabaseAnonKey empty to run the demo scenarios only.
 */
window.DEMO_CONFIG = {
  supabaseUrl: "https://vhduwkhohqarrxysdcvc.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZoZHV3a2hvaHFhcnJ4eXNkY3ZjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1MzEzMjgsImV4cCI6MjExMTEwNzMyOH0.m_TxMRnu1G40dZa0Ay2IhIPNdcL6I3ribsBAA4-LTsY",
  functionsUrl: "",          // default: <supabaseUrl>/functions/v1
  enableSoftphone: true,     // admin softphone for real phone calls (Twilio or Telnyx)
  softphone: "twilio",       // "twilio" or "telnyx"
  businessSets: true,        // data/businesses/index.json lists the businesses
  enableFakeCall: true,      // built-in caller: browser-to-browser call + Vapi web call
  vapiPublicKey: "c601f582-4e6a-41b5-ad8c-4d7375060ced",
  vapiAssistantId: "9a13fdac-9734-4dc3-bc65-daa5d2389ba9",   // dental
  vapiAssistants: {
    sushi: "3bfe5495-4b68-4543-91bf-179be836f321",
    plumber: "4da7e2b5-8f37-44f4-8442-c2465486590b",
    locksmith: "fc2d3792-4fba-40ad-a5fc-2855bf293bc9",
    autorepair: "a56ab2a2-e86f-4ec6-9456-a3bd4a1ac3a1"
  },
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  defaultMode: "live",       // "live" or "demo" (scripted scenarios, no backend)

  /* ---- Interface options ---- */
  enableReplay: false,       // false: no Demo mode (the ?mode=demo link opens Live); true: Demo with scripted scenarios
  syncPhoneLine: true,       // Live: point the AI phone line at the business opened on the desk (as the original page)
  defaultBusiness: "dental",
  defaultLanguage: "",       // "" = browser language, or "en" / "ru"
  callerDefaultPhone: "+1 416 555 0123",
  publicUrl: "",             // address for the QR code (where this interface is deployed); "" = the current address
  // Sign-in buttons (OAuth through Supabase Auth): "google", "azure" (Microsoft), "facebook". Turn each provider on
  // in Supabase → Authentication → Providers and add this page's address to the redirect URLs.
  authProviders: ["google", "azure", "facebook"]
};
