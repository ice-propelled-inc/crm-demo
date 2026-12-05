// deno-lint-ignore-file no-explicit-any
// Bookings for another system (the AI-chat-helper module uses this as its CRM). POST JSON, header
// x-crm-api-key = the CRM_API_KEY secret. Every request names a business of the desk (businesses.id).
//   catalog     { business }                                   services with prices and durations
//   free_slots  { business, service_id, date?, time?, limit? } free slots (dates YYYY-MM-DD, times HH:MM, local)
//   book        { business, service_id, start, name, phone, resource_id?, notes?, client_ref? }
//                                                               book a slot: an appointment in status "filled"
//   status      { business, appointment_id }                   appointment status
//   cancel      { business, appointment_id }                   cancel an appointment
import { db, json, loadConfig, normBiz } from "../_shared/common.ts";
import { bookSlot } from "../_shared/tools.ts";
import { notify } from "../_shared/notify.ts";
import { addDays, findService, findSlots, label, loadBookings, nowInTz } from "../_shared/schedule.ts";

const CORS_JSON = { "Content-Type": "application/json" };
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ error, ...extra }), { status, headers: CORS_JSON });

async function appointment(business: string, id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db.from("appointments").select("id,status,start,end,service_id,doctor_id")
    .eq("id", id).eq("business", business).maybeSingle();
  return data;
}

Deno.serve(async (req) => {
  const key = Deno.env.get("CRM_API_KEY");
  if (!key) return fail("CRM_API_KEY is not set in the Edge Function secrets", 503);
  if (req.headers.get("x-crm-api-key") !== key) return fail("Invalid CRM API key", 401);
  if (req.method !== "POST") return fail("Use POST", 405);

  try {
    const body = await req.json();
    const business = String(body.business || "");
    if (normBiz(business) !== business) return fail(`Unknown business "${business}"`);
    const { data: biz } = await db.from("businesses").select("id,archived").eq("id", business).maybeSingle();
    if (!biz || biz.archived) return fail(`Unknown business "${business}"`);
    const { config, schedule } = await loadConfig(business);
    const now = nowInTz(config.clinic.timezone);

    switch (body.action) {
      case "catalog":
        return json({
          business: config.clinic.name, currency: config.clinic.currency, timezone: config.clinic.timezone,
          items: config.services.map((s: any) => ({
            id: s.id, name: s.name, price_min: s.price_min, price_max: s.price_max,
            price_note: s.price_note || null, duration_min: s.duration_min, urgent: Boolean(s.urgent),
          })),
        });

      case "free_slots": {
        if (!findService(config, body.service_id)) return fail(`Unknown service_id "${body.service_id}"`);
        const from = body.date && body.date >= now.date ? body.date : now.date;
        const bookings = await loadBookings(from, addDays(from, schedule.booking_horizon_days), business);
        const slots = findSlots(schedule, config, {
          service_id: body.service_id, doctor_id: body.resource_id, date: body.date, time: body.time,
          limit: Math.min(Number(body.limit) || 5, 20),
        }, bookings, now);
        return json({ slots: slots.map((s) => ({ start: s.start, label: s.label, resource_id: s.doctor_id, resource: s.doctor })) });
      }

      case "book": {
        if (!body.name || !body.phone) return fail("name and phone are required");
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(body.start || ""))) return fail("start must be YYYY-MM-DDTHH:MM");
        const out: any = await bookSlot({
          service_id: body.service_id, start: body.start, name: String(body.name), phone: String(body.phone),
          doctor_id: body.resource_id || undefined, notes: body.notes || undefined,
          source: "chat", client_ref: body.client_ref || undefined,
        }, null, true, business);
        if (out.error) return fail(out.error, 409, out.nearest ? { nearest: out.nearest } : {});
        return json({ appointment_id: out.appointment_id, status: "filled", when: out.when, assigned_to: out.assigned_to });
      }

      case "status": {
        const a = await appointment(business, body.appointment_id);
        if (!a) return fail("Appointment not found", 404);
        return json({ appointment_id: a.id, status: a.status, start: a.start, when: a.start ? label(a.start.slice(0, 16)) : null });
      }

      case "cancel": {
        const a = await appointment(business, body.appointment_id);
        if (!a) return fail("Appointment not found", 404);
        if (a.status === "cancelled") return json({ appointment_id: a.id, status: "cancelled" });
        if (a.status !== "draft" && a.status !== "filled") return fail(`The appointment is ${a.status} and cannot be cancelled`, 409);
        const { data, error } = await db.from("appointments").update({ status: "cancelled" }).eq("id", a.id).select().single();
        if (error) throw new Error(error.message);
        await notify(business, data, "cancelled");
        return json({ appointment_id: a.id, status: "cancelled" });
      }
    }
    return fail("Unknown action");
  } catch (e) {
    console.error(e);
    return fail((e as Error).message, 500);
  }
});
