/**
 * WhatsApp forms: a short questionnaire asked one question at a time inside
 * the chat. Answers are checked (number, email, choice) and stored in
 * wa_form_responses; some fields can also be kept on the contact.
 */

import { sendOutbound, type Ctx } from "./engine";
import type { FormField, WaContact, WaForm, WaFormResponse } from "./types";

const CANCEL_WORDS = ["cancel", "quit", "exit"];
const SKIP_WORDS = ["skip", "-"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function say(ctx: Ctx, contact: WaContact, text: string, buttons?: string[]) {
  if (buttons && buttons.length >= 1 && buttons.length <= 3 && buttons.every((b) => b.length <= 20)) {
    await sendOutbound(ctx, contact, { type: "buttons", text, buttons }, "flow");
  } else {
    await sendOutbound(ctx, contact, { type: "text", text }, "flow");
  }
}

async function ask(ctx: Ctx, contact: WaContact, field: FormField): Promise<void> {
  const optional = field.required ? "" : "\n(Reply SKIP to leave this out)";
  if (field.type === "choice" && field.options?.length) {
    const options = field.options;
    if (options.length <= 3 && options.every((o) => o.length <= 20)) {
      await say(ctx, contact, `${field.label}${optional}`, options);
    } else {
      await say(ctx, contact, `${field.label}\n${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}\n\nReply with a number.${optional}`);
    }
    return;
  }
  await say(ctx, contact, `${field.label}${optional}`);
}

/** The cleaned answer, or an error message to send back. */
function check(field: FormField, raw: string): { value: string } | { error: string } {
  const text = raw.trim();
  switch (field.type) {
    case "number": {
      const n = Number(text.replace(/,/g, ""));
      return Number.isFinite(n) && text !== "" ? { value: String(n) } : { error: "Please reply with a number." };
    }
    case "email":
      return EMAIL.test(text) ? { value: text.toLowerCase() } : { error: "That doesn't look like an email address. Please try again." };
    case "choice": {
      const options = field.options ?? [];
      const t = text.toLowerCase();
      let match = options.find((o) => o.toLowerCase() === t) ?? options.find((o) => o.toLowerCase().slice(0, 20) === t);
      if (!match && /^\d+$/.test(t)) match = options[Number(t) - 1];
      return match ? { value: match } : { error: `Please pick one of: ${options.join(", ")}.` };
    }
    default:
      return text ? { value: text.slice(0, 1000) } : { error: "Please type your answer." };
  }
}

/** Start a form for a contact. Ends any form they were filling in. */
export async function startForm(ctx: Ctx, contact: WaContact, form: WaForm): Promise<void> {
  if (!form.fields.length) throw new Error("This form has no questions");
  await ctx.db
    .from("wa_form_responses")
    .update({ status: "abandoned", updated_at: new Date().toISOString() })
    .eq("workspace_id", ctx.workspaceId)
    .eq("contact_id", contact.id)
    .eq("status", "in_progress");
  const { error } = await ctx.db
    .from("wa_form_responses")
    .insert({ workspace_id: ctx.workspaceId, form_id: form.id, contact_id: contact.id });
  if (error) throw new Error(`Could not start the form: ${error.message}`);
  if (form.intro.trim()) await say(ctx, contact, form.intro.trim());
  await ask(ctx, contact, form.fields[0]);
}

/** Start a form when the message is one of its keywords. */
export async function triggerForms(ctx: Ctx, contact: WaContact, text: string): Promise<boolean> {
  const t = text.trim().toLowerCase();
  if (!t) return false;
  const { data } = await ctx.db
    .from("wa_forms")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("enabled", true)
    .contains("keywords", [t]);
  const form = (data as WaForm[] | null)?.[0];
  if (!form) return false;
  await startForm(ctx, contact, form);
  return true;
}

/** Take the contact's reply to an open form. Returns true when a form handled it. */
export async function continueForm(ctx: Ctx, contact: WaContact, text: string): Promise<boolean> {
  const { data } = await ctx.db
    .from("wa_form_responses")
    .select("*, form:wa_forms(*)")
    .eq("workspace_id", ctx.workspaceId)
    .eq("contact_id", contact.id)
    .eq("status", "in_progress")
    .maybeSingle();
  if (!data) return false;
  const response = data as WaFormResponse & { form: WaForm | null };
  const form = response.form;
  const now = new Date().toISOString();
  const stale = Date.now() - new Date(response.updated_at).getTime() > 24 * 60 * 60 * 1000;
  if (!form || !form.enabled || stale) {
    await ctx.db.from("wa_form_responses").update({ status: "abandoned", updated_at: now }).eq("id", response.id);
    return false;
  }

  const t = text.trim().toLowerCase();
  if (CANCEL_WORDS.includes(t)) {
    await ctx.db.from("wa_form_responses").update({ status: "abandoned", updated_at: now }).eq("id", response.id);
    await say(ctx, contact, "No problem, I've stopped the form.");
    return true;
  }

  const field = form.fields[response.current_index];
  if (!field) {
    await ctx.db.from("wa_form_responses").update({ status: "completed", completed_at: now, updated_at: now }).eq("id", response.id);
    return false;
  }

  const answers = { ...(response.answers ?? {}) };
  if (!field.required && SKIP_WORDS.includes(t)) {
    answers[field.key] = "";
  } else {
    const result = check(field, text);
    if ("error" in result) {
      await say(ctx, contact, result.error);
      await ask(ctx, contact, field);
      return true;
    }
    answers[field.key] = result.value;
  }

  const nextIndex = response.current_index + 1;
  const next = form.fields[nextIndex];
  if (next) {
    await ctx.db.from("wa_form_responses").update({ answers, current_index: nextIndex, updated_at: now }).eq("id", response.id);
    await ask(ctx, contact, next);
    return true;
  }

  await ctx.db
    .from("wa_form_responses")
    .update({ answers, current_index: nextIndex, status: "completed", completed_at: now, updated_at: now })
    .eq("id", response.id);
  await ctx.db.from("wa_forms").update({ submissions: form.submissions + 1 }).eq("id", form.id);

  // Keep chosen answers on the contact, and tag them.
  const patch: Record<string, unknown> = { updated_at: now };
  const attributes = { ...(contact.attributes ?? {}) };
  for (const f of form.fields) {
    const value = answers[f.key];
    if (!f.save_to_contact || !value) continue;
    if (f.key === "name" || f.key === "email") patch[f.key] = value;
    else attributes[f.key] = value;
  }
  patch.attributes = attributes;
  const tag = form.tag_on_submit?.trim().toLowerCase();
  if (tag && !contact.tags.includes(tag)) patch.tags = [...contact.tags, tag];
  await ctx.db.from("wa_contacts").update(patch).eq("id", contact.id);
  if (tag && !contact.tags.includes(tag)) {
    const { enrollForEvent } = await import("./drips");
    await enrollForEvent(ctx, { ...contact, tags: [...contact.tags, tag] }, { type: "tag_added", tags: [tag] }).catch(() => 0);
  }

  if (form.thank_you.trim()) await say(ctx, contact, form.thank_you.trim());
  return true;
}
