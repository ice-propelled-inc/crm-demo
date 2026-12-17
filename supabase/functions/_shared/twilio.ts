// Twilio through the official twilio package (npm:twilio): the access token of the admin softphone, the check of
// the X-Twilio-Signature header of webhooks and the REST client. The small modules (jwt, webhooks) load directly,
// so the call webhook does not load the whole REST client; the REST client loads only when a function needs it.
import AccessToken from "npm:twilio@6.4.1/lib/jwt/AccessToken.js";
import { validateRequest } from "npm:twilio@6.4.1/lib/webhooks/webhooks.js";
import { env } from "./common.ts";

/** Voice access token for the softphone: incoming calls only, valid for one hour. */
export function voiceToken(identity: string): string {
  const token = new AccessToken(env("TWILIO_ACCOUNT_SID"), env("TWILIO_API_KEY_SID"), env("TWILIO_API_KEY_SECRET"), { identity, ttl: 3600 });
  token.addGrant(new AccessToken.VoiceGrant({ incomingAllow: true }));
  return token.toJwt();
}

/** True when the X-Twilio-Signature header matches the public URL of the webhook and its POST parameters. */
export function validTwilioSignature(signature: string | null, url: string, params: Record<string, string>): boolean {
  return Boolean(signature) && validateRequest(env("TWILIO_AUTH_TOKEN"), signature!, url, params);
}

/** The Twilio REST client (account SID and auth token from the secrets). */
export async function twilioRest(sid = env("TWILIO_ACCOUNT_SID"), authToken = env("TWILIO_AUTH_TOKEN")) {
  const { default: twilio } = await import("npm:twilio@6.4.1");
  return twilio(sid, authToken);
}
