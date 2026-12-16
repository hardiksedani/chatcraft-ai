/**
 * Drip sequences: a series of messages sent over days after a trigger
 * (a new contact, a tag added, or a keyword). Each step waits its delay after
 * the previous one. The scheduler sends steps that are due.
 *
 * Template steps always send. Text steps only send inside the 24-hour reply
 * window; outside it they are skipped, because WhatsApp would reject them.
 */

import { insideSessionWindow, personalize, sendOutbound, type Ctx, type OutboundContent } from "./engine";
import type { DripStep, WaContact, WaDrip, WaDripEnrollment } from "./types";

export type DripEvent = { type: "new_contact" } | { type: "keyword"; text: string } | { type: "tag_added"; tags: string[] };

function matches(drip: WaDrip, event: DripEvent): boolean {
  const values = (drip.trigger_value ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  if (event.type === "new_contact") return true;
  if (event.type === "keyword") {
    const text = event.text.trim().toLowerCase();
    return values.some((v) => text === v || text.includes(v));
  }
  const tags = event.tags.map((t) => t.toLowerCase());
  return values.some((v) => tags.includes(v));
}

function addMinutes(minutes: number): string {
  return new Date(Date.now() + Math.max(0, minutes) * 60_000).toISOString();
}

/** Enroll a contact in every enabled sequence this event starts. */
export async function enrollForEvent(ctx: Ctx, contact: WaContact, event: DripEvent): Promise<number> {
  if (contact.opted_out || contact.status === "blocked") return 0;
  const { data } = await ctx.db
    .from("wa_drips")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("enabled", true)
    .eq("trigger_type", event.type);
  let enrolled = 0;
  for (const drip of (data as WaDrip[] | null) ?? []) {
    if (!drip.steps?.length || !matches(drip, event)) continue;
    const firstDelay = Number(drip.steps[0].delay_minutes) || 0;
    const runNow = firstDelay === 0 && ctx.creds !== null;
    const { data: rows } = await ctx.db
      .from("wa_drip_enrollments")
      .upsert(
        {
          workspace_id: ctx.workspaceId,
          drip_id: drip.id,
          contact_id: contact.id,
          next_run_at: addMinutes(firstDelay),
          // Claim it ourselves when the first step goes out right away.
          locked_until: runNow ? addMinutes(3) : null,
        },
        { onConflict: "drip_id,contact_id", ignoreDuplicates: true },
      )
      .select();
    const enrollment = (rows as WaDripEnrollment[] | null)?.[0];
    if (!enrollment) continue; // already went through this sequence
    enrolled++;
    await ctx.db.from("wa_drips").update({ enrolled_count: drip.enrolled_count + 1 }).eq("id", drip.id);
    if (runNow) await runEnrollment(ctx, enrollment, { drip, contact });
  }
  return enrolled;
}

function contentFor(step: DripStep, contact: WaContact): OutboundContent | null {
  if (step.type === "template" && step.template) {
    return { type: "template", name: step.template, params: (step.params ?? []).map((p) => personalize(p, contact)) };
  }
  if (step.type === "text" && step.text?.trim()) return { type: "text", text: personalize(step.text, contact) };
  return null;
}

/** Send the enrollment's next step and schedule the one after. */
export async function runEnrollment(
  ctx: Ctx,
  enrollment: WaDripEnrollment,
  loaded: { drip?: WaDrip; contact?: WaContact } = {},
): Promise<"sent" | "skipped" | "completed" | "cancelled"> {
  const drip =
    loaded.drip ??
    ((await ctx.db.from("wa_drips").select("*").eq("id", enrollment.drip_id).maybeSingle()).data as WaDrip | null);
  const contact =
    loaded.contact ??
    ((await ctx.db.from("wa_contacts").select("*").eq("id", enrollment.contact_id).maybeSingle()).data as WaContact | null);

  const finish = async (status: "completed" | "cancelled", lastError?: string) => {
    await ctx.db
      .from("wa_drip_enrollments")
      .update({ status, locked_until: null, last_error: lastError ?? null })
      .eq("id", enrollment.id);
    return status;
  };
  if (!drip || !drip.enabled || !contact) return finish("cancelled");
  if (contact.opted_out || contact.status === "blocked") return finish("cancelled", "Contact opted out or is blocked");

  const step = drip.steps[enrollment.next_step];
  if (!step) return finish("completed");

  let outcome: "sent" | "skipped" = "skipped";
  let lastError: string | null = null;
  const content = contentFor(step, contact);
  if (!content) {
    lastError = "Step has no message";
  } else if (content.type === "text" && !insideSessionWindow(contact)) {
    lastError = "Text step skipped: the 24-hour reply window was closed";
  } else {
    try {
      const message = await sendOutbound(ctx, contact, content, "flow");
      if (message.status === "failed") lastError = message.error ?? "Send failed";
      else outcome = "sent";
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Send failed";
    }
  }

  const nextIndex = enrollment.next_step + 1;
  const next = drip.steps[nextIndex];
  if (!next) {
    await ctx.db
      .from("wa_drip_enrollments")
      .update({ status: "completed", next_step: nextIndex, locked_until: null, last_error: lastError })
      .eq("id", enrollment.id);
    return outcome === "sent" ? "completed" : "skipped";
  }
  await ctx.db
    .from("wa_drip_enrollments")
    .update({
      next_step: nextIndex,
      next_run_at: addMinutes(Number(next.delay_minutes) || 0),
      locked_until: null,
      last_error: lastError,
    })
    .eq("id", enrollment.id);
  return outcome;
}
