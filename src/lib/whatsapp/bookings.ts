/**
 * Appointment booking over WhatsApp.
 *
 * A customer sends a booking keyword ("book"), picks a service, a day and a
 * time from the free slots, and confirms. Opening hours are in the business's
 * time zone. Overlapping bookings are refused by the database itself
 * (wa_bookings_no_overlap). A reminder job goes out before each appointment.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { insideSessionWindow, personalize, sendOutbound, type Ctx } from "./engine";
import {
  DEFAULT_BOOKING_SETTINGS,
  type WaBooking,
  type WaBookingSession,
  type WaBookingSettings,
  type WaContact,
  type WaService,
  type Weekday,
} from "./types";

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_DAY_OPTIONS = 10;
const MAX_TIME_OPTIONS = 12;
const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/* -------------------------------------------------------------------------- */
/*  Time zones                                                                 */
/* -------------------------------------------------------------------------- */

function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** "2026-12-18" + "10:30" in the business's zone, as a real instant. */
export function zonedTime(day: string, time: string, timeZone: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  let utc = guess - offsetMinutes(new Date(guess), timeZone) * 60000;
  const again = guess - offsetMinutes(new Date(utc), timeZone) * 60000;
  if (again !== utc) utc = again; // daylight-saving edge
  return new Date(utc);
}

export function localDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

function weekdayOf(day: string): Weekday {
  const [y, m, d] = day.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function timeLabel(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(at);
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function fromMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/*  Availability                                                               */
/* -------------------------------------------------------------------------- */

export async function getBookingSettings(db: SupabaseClient, workspaceId: string): Promise<WaBookingSettings> {
  const { data } = await db.from("wa_booking_settings").select("*").eq("workspace_id", workspaceId).maybeSingle();
  return (data as WaBookingSettings | null) ?? { workspace_id: workspaceId, ...DEFAULT_BOOKING_SETTINGS };
}

export interface Slot {
  startsAt: string;
  endsAt: string;
  label: string;
}

/** Free slots for one service, per local day, from now up to days_ahead. */
export async function freeSlots(
  db: SupabaseClient,
  settings: WaBookingSettings,
  service: Pick<WaService, "duration_minutes">,
  onlyDay?: string,
): Promise<Map<string, Slot[]>> {
  const tz = settings.timezone;
  const now = Date.now();
  const earliest = now + settings.lead_minutes * 60000;
  const today = localDay(new Date(now), tz);
  const days = onlyDay ? [onlyDay] : Array.from({ length: settings.days_ahead }, (_, i) => addDays(today, i));

  const from = zonedTime(days[0], "00:00", tz);
  const to = zonedTime(addDays(days[days.length - 1], 1), "00:00", tz);
  const { data } = await db
    .from("wa_bookings")
    .select("starts_at,ends_at")
    .eq("workspace_id", settings.workspace_id)
    .eq("status", "confirmed")
    .lt("starts_at", to.toISOString())
    .gt("ends_at", from.toISOString());
  const taken = ((data as Pick<WaBooking, "starts_at" | "ends_at">[] | null) ?? []).map((b) => [
    new Date(b.starts_at).getTime(),
    new Date(b.ends_at).getTime(),
  ]);

  const result = new Map<string, Slot[]>();
  for (const day of days) {
    const windows = settings.hours?.[weekdayOf(day)] ?? [];
    const slots: Slot[] = [];
    for (const [open, close] of windows) {
      const end = toMinutes(close);
      for (let t = toMinutes(open); t + service.duration_minutes <= end; t += settings.slot_minutes) {
        const start = zonedTime(day, fromMinutes(t), tz).getTime();
        const finish = start + service.duration_minutes * 60000;
        if (start < earliest) continue;
        if (taken.some(([s, e]) => start < e && finish > s)) continue;
        slots.push({
          startsAt: new Date(start).toISOString(),
          endsAt: new Date(finish).toISOString(),
          label: timeLabel(new Date(start), tz),
        });
      }
    }
    if (slots.length) result.set(day, slots);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/*  Bookings and reminders                                                     */
/* -------------------------------------------------------------------------- */

export class SlotTakenError extends Error {}

export async function createBooking(
  ctx: Ctx,
  input: { contactId: string; service: WaService; startsAt: string; source: "whatsapp" | "manual"; notes?: string },
  settings: WaBookingSettings,
): Promise<WaBooking> {
  const start = new Date(input.startsAt);
  const end = new Date(start.getTime() + input.service.duration_minutes * 60000);
  const { data, error } = await ctx.db
    .from("wa_bookings")
    .insert({
      workspace_id: ctx.workspaceId,
      contact_id: input.contactId,
      service_id: input.service.id,
      service_name: input.service.name,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      source: input.source,
      notes: input.notes ?? "",
    })
    .select()
    .single();
  if (error) {
    if (error.code === "23P01") throw new SlotTakenError("That time was just taken");
    throw new Error(`Could not save the booking: ${error.message}`);
  }
  const booking = data as WaBooking;
  const remindAt = start.getTime() - settings.reminder_minutes * 60000;
  if (settings.reminder_minutes > 0 && remindAt > Date.now()) {
    await ctx.db.from("wa_jobs").insert({
      workspace_id: ctx.workspaceId,
      kind: "booking_reminder",
      payload: { booking_id: booking.id },
      run_at: new Date(remindAt).toISOString(),
    });
  }
  return booking;
}

export function describeBooking(booking: Pick<WaBooking, "service_name" | "starts_at">, timeZone: string): string {
  const at = new Date(booking.starts_at);
  return `${booking.service_name} on ${dayLabel(localDay(at, timeZone))} at ${timeLabel(at, timeZone)}`;
}

/** Scheduler job: remind the customer before the appointment. */
export async function sendBookingReminder(ctx: Ctx, payload: Record<string, unknown>): Promise<void> {
  const { data } = await ctx.db
    .from("wa_bookings")
    .select("*, contact:wa_contacts(*)")
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", String(payload.booking_id))
    .maybeSingle();
  const booking = data as (WaBooking & { contact: WaContact | null }) | null;
  if (!booking || booking.status !== "confirmed" || !booking.contact) return;
  if (new Date(booking.starts_at).getTime() < Date.now()) return;
  const contact = booking.contact;
  if (contact.opted_out || contact.status === "blocked") return;
  const settings = await getBookingSettings(ctx.db, ctx.workspaceId);
  const at = new Date(booking.starts_at);

  if (insideSessionWindow(contact)) {
    await sendOutbound(
      ctx,
      contact,
      { type: "text", text: `Reminder: your ${describeBooking(booking, settings.timezone)}. See you soon!` },
      "automation",
    );
    return;
  }
  if (!settings.reminder_template) return; // WhatsApp only allows templates outside the 24-hour window
  const { data: tpl } = await ctx.db
    .from("wa_templates")
    .select("param_count")
    .eq("workspace_id", ctx.workspaceId)
    .eq("name", settings.reminder_template)
    .eq("status", "approved")
    .limit(1)
    .maybeSingle();
  const params = [
    personalize("{{first_name}}", contact),
    booking.service_name,
    dayLabel(localDay(at, settings.timezone)),
    timeLabel(at, settings.timezone),
  ].slice(0, Number(tpl?.param_count ?? 0));
  await sendOutbound(ctx, contact, { type: "template", name: settings.reminder_template, params }, "automation");
}

/* -------------------------------------------------------------------------- */
/*  The WhatsApp conversation                                                  */
/* -------------------------------------------------------------------------- */

type Option = { label: string; value: string };

async function offer(ctx: Ctx, contact: WaContact, question: string, options: Option[]): Promise<void> {
  if (options.length <= 3 && options.every((o) => o.label.length <= 20)) {
    await sendOutbound(ctx, contact, { type: "buttons", text: question, buttons: options.map((o) => o.label) }, "flow");
    return;
  }
  const list = options.map((o, i) => `${i + 1}. ${o.label}`).join("\n");
  await sendOutbound(ctx, contact, { type: "text", text: `${question}\n${list}\n\nReply with a number.` }, "flow");
}

function pick(options: Option[], text: string): Option | null {
  const t = text.trim().toLowerCase();
  if (/^\d+$/.test(t)) return options[Number(t) - 1] ?? null;
  return options.find((o) => o.label.toLowerCase() === t) ?? options.find((o) => o.label.toLowerCase().startsWith(t) && t.length >= 3) ?? null;
}

async function save(ctx: Ctx, id: string, patch: Partial<WaBookingSession>): Promise<void> {
  await ctx.db
    .from("wa_booking_sessions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
}

async function activeServices(ctx: Ctx): Promise<WaService[]> {
  const { data } = await ctx.db
    .from("wa_services")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("active", true)
    .order("created_at", { ascending: true });
  return (data as WaService[] | null) ?? [];
}

async function askDay(ctx: Ctx, contact: WaContact, sessionId: string, settings: WaBookingSettings, service: WaService) {
  const slots = await freeSlots(ctx.db, settings, service);
  const options = [...slots.keys()].slice(0, MAX_DAY_OPTIONS).map((day) => ({ label: dayLabel(day), value: day }));
  if (!options.length) {
    await save(ctx, sessionId, { completed: true });
    await sendOutbound(ctx, contact, { type: "text", text: "Sorry, there are no free times in the coming days. Our team will get in touch." }, "flow");
    return;
  }
  await save(ctx, sessionId, { step: "day", service_id: service.id, options });
  await offer(ctx, contact, `Which day works for your ${service.name}?`, options);
}

async function askTime(ctx: Ctx, contact: WaContact, sessionId: string, settings: WaBookingSettings, service: WaService, day: string) {
  const slots = (await freeSlots(ctx.db, settings, service, day)).get(day) ?? [];
  const options = slots.slice(0, MAX_TIME_OPTIONS).map((s) => ({ label: s.label, value: s.startsAt }));
  if (!options.length) {
    await sendOutbound(ctx, contact, { type: "text", text: "That day just filled up." }, "flow");
    await askDay(ctx, contact, sessionId, settings, service);
    return;
  }
  await save(ctx, sessionId, { step: "time", day, options });
  await offer(ctx, contact, `What time on ${dayLabel(day)}?`, options);
}

/** Start booking when the message is a booking keyword. */
export async function triggerBooking(ctx: Ctx, contact: WaContact, text: string): Promise<boolean> {
  const t = text.trim().toLowerCase();
  const settings = await getBookingSettings(ctx.db, ctx.workspaceId);
  if (!settings.enabled || !settings.keywords.some((k) => t === k || t.startsWith(`${k} `))) return false;
  const services = await activeServices(ctx);
  if (!services.length) return false;

  await ctx.db
    .from("wa_booking_sessions")
    .update({ completed: true })
    .eq("workspace_id", ctx.workspaceId)
    .eq("contact_id", contact.id)
    .eq("completed", false);
  const { data, error } = await ctx.db
    .from("wa_booking_sessions")
    .insert({ workspace_id: ctx.workspaceId, contact_id: contact.id, step: "service" })
    .select("id")
    .single();
  if (error || !data) return false;
  const sessionId = data.id as string;

  if (services.length === 1) {
    await askDay(ctx, contact, sessionId, settings, services[0]);
    return true;
  }
  const options = services.slice(0, 10).map((s) => ({ label: s.name, value: s.id }));
  await save(ctx, sessionId, { options });
  await offer(ctx, contact, "Happy to book you in. Which service would you like?", options);
  return true;
}

/** Take the contact's reply while they are booking. Returns true when it was handled. */
export async function continueBooking(ctx: Ctx, contact: WaContact, text: string): Promise<boolean> {
  const { data } = await ctx.db
    .from("wa_booking_sessions")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("contact_id", contact.id)
    .eq("completed", false)
    .maybeSingle();
  if (!data) return false;
  const session = data as WaBookingSession;
  if (Date.now() - new Date(session.updated_at).getTime() > SESSION_TTL_MS) {
    await save(ctx, session.id, { completed: true });
    return false;
  }
  if (["cancel", "stop", "exit"].includes(text.trim().toLowerCase())) {
    await save(ctx, session.id, { completed: true });
    await sendOutbound(ctx, contact, { type: "text", text: "Okay, I've stopped the booking." }, "flow");
    return true;
  }

  const settings = await getBookingSettings(ctx.db, ctx.workspaceId);
  const services = await activeServices(ctx);
  const service = services.find((s) => s.id === session.service_id) ?? null;

  if (session.step === "confirm") {
    const t = text.trim().toLowerCase();
    if (!service || !session.slot) {
      await save(ctx, session.id, { completed: true });
      return false;
    }
    if (["yes", "y", "confirm", "ok", "1"].includes(t)) {
      try {
        const booking = await createBooking(ctx, { contactId: contact.id, service, startsAt: session.slot, source: "whatsapp" }, settings);
        await save(ctx, session.id, { completed: true });
        await sendOutbound(
          ctx,
          contact,
          { type: "text", text: `You're booked ✅\n${describeBooking(booking, settings.timezone)}.\n\nWe'll send a reminder before your appointment.` },
          "flow",
        );
      } catch (err) {
        if (!(err instanceof SlotTakenError)) throw err;
        await sendOutbound(ctx, contact, { type: "text", text: "Sorry, someone just took that time." }, "flow");
        await askTime(ctx, contact, session.id, settings, service, session.day!);
      }
      return true;
    }
    if (["no", "n", "change", "2"].includes(t)) {
      await askDay(ctx, contact, session.id, settings, service);
      return true;
    }
    await offer(ctx, contact, "Shall I confirm it?", [
      { label: "Yes", value: "yes" },
      { label: "No", value: "no" },
    ]);
    return true;
  }

  const choice = pick(session.options, text);
  if (!choice) {
    await offer(ctx, contact, "Sorry, I didn't catch that. Please pick one of these:", session.options);
    return true;
  }

  if (session.step === "service") {
    const chosen = services.find((s) => s.id === choice.value);
    if (!chosen) return false;
    await askDay(ctx, contact, session.id, settings, chosen);
    return true;
  }
  if (!service) {
    await save(ctx, session.id, { completed: true });
    return false;
  }
  if (session.step === "day") {
    await askTime(ctx, contact, session.id, settings, service, choice.value);
    return true;
  }
  // step === "time"
  await save(ctx, session.id, { step: "confirm", slot: choice.value });
  await offer(ctx, contact, `Confirm ${service.name} on ${dayLabel(session.day!)} at ${choice.label}?`, [
    { label: "Yes", value: "yes" },
    { label: "No", value: "no" },
  ]);
  return true;
}
