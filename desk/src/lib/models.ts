/* Phone model providers of Vapi that need only a provider and a model name, with the text models that the Vapi docs list
   (docs.vapi.ai/providers/model, 2026-12-30). The lists only help to choose: the desk accepts any other name too. */
export const PHONE_MODELS: Record<string, string[]> = {
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-5-nano', 'gpt-5-mini', 'gpt-5', 'gpt-5.2', 'gpt-5.4-mini', 'gpt-5.4', 'gpt-5.5',
    'gpt-5.6-luna', 'gpt-5.6-terra', 'gpt-5.6-sol', 'gpt-6-luna', 'gpt-6.1-terra', 'chat-latest', 'o3'],
  anthropic: ['claude-haiku-4-5-20251001', 'claude-haiku-5-5', 'claude-sonnet-4-6', 'claude-sonnet-5', 'claude-sonnet-5-5', 'claude-opus-4-5-20251101', 'claude-opus-4-6'],
  google: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'],
  xai: ['grok-4.20-0309-non-reasoning', 'grok-4.20-0309-reasoning', 'grok-4.3'],
  'deep-seek': ['deepseek-chat', 'deepseek-flash', 'deepseek-reasoner'],
  groq: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'],
  mistral: ['mistral-small-latest', 'mistral-large-latest'],
  minimax: ['MiniMax-M2.7'],
  'inflection-ai': ['inflection_3_pi'],
  // No model list in the Vapi docs: type the name.
  cerebras: [], deepinfra: [], openrouter: [], 'perplexity-ai': [], 'together-ai': [], anyscale: [],
};

/* Voice providers of Vapi (docs.vapi.ai/providers/voice, 2026-12-30). Without a list: type the voice ID.
   vapi: only the voices with version 2, which the backend uses. 11labs: the voices that Vapi knows by name. */
export const VOICES: Record<string, string[]> = {
  vapi: ['Elliot', 'Clara', 'Emma', 'Godfrey', 'Kai', 'Layla', 'Naina', 'Neil', 'Nico', 'Sagar', 'Savannah', 'Sid'],
  '11labs': ['sarah', 'andrea', 'burt', 'drew', 'joseph', 'maisie', 'marissa', 'mark', 'matilda', 'mrb', 'myra', 'paul', 'paula', 'phillip', 'ryan', 'steve', 'talia'],
  azure: [], cartesia: [], deepgram: [], hume: [], inworld: [], lmnt: [], minimax: [], neuphonic: [], openai: [], 'rime-ai': [],
  'smallest-ai': [], wellsaid: [], xai: [],
};
/* ElevenLabs models that speak all the languages of the assistant (not the English-only v2 Flash and Turbo). */
export const VOICE_MODELS: Record<string, string[]> = {
  '11labs': ['eleven_flash_v2_5', 'eleven_turbo_v2_5', 'eleven_multilingual_v2', 'eleven_v3'],
};
