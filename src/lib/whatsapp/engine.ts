/**
 * ChatCraft AI messaging engine.
 *
 * Everything here takes a Supabase client plus the workspace id, and filters
 * every query by that workspace id. Callers pass either a user client (RLS
 * applies on top) or the service client after resolving the workspace from the
 * webhook's phone number id or an API key.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  markAsRead,
  messageText,
  sendButtons,
  sendTemplate,
  sendText,
  type IncomingMessage,
  type SendResult,
  type WhatsAppCredentials,
} from "./cloud-api";
import { runChatbots } from "./chatbot-engine";
import {
  DEFAULT_WA_SETTINGS,
  type WaAutoReply,
  type WaContact,
  type WaConversation,
  type WaMessage,
  type WaMessageVia,
  type WaSettings,
} from "./types";

const SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;
const OPT_IN_KEYWORDS = ["start", "subscribe"];

export class OutboundError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export type OutboundContent =
  | { type: "text"; text: string }
  | { type: "template"; name: string; language?: string; params?: string[] }
  | { type: "buttons"; text: string; buttons: string[] };

export interface Ctx {
  db: SupabaseClient;
  workspaceId: string;
  creds: WhatsAppCredentials | null;
}

/* -------------------------------------------------------------------------- */
/*  Settings                                                                   */
/* -------------------------------------------------------------------------- */

export async function getSettings(db: SupabaseClient, workspaceId: string): Promise<WaSettings> {
  const { data } = await db.from("wa_settings").select("*").eq("workspace_id", workspaceId).maybeSingle();
  return (data as WaSettings | null) ?? { workspace_id: workspaceId, ...DEFAULT_WA_SETTINGS };
}

/* -------------------------------------------------------------------------- */
/*  Contacts and conversations                                                 */
/* -------------------------------------------------------------------------- */

export function normalizePhone(input: string): string {
  return input.replace(/[^0-9]/g, "");
}

export async function upsertContact(
  db: SupabaseClient,
  workspaceId: string,
  phone: string,
  name?: string | null,
  info: { created?: boolean } = {},
): Promise<WaContact> {
  const normalized = normalizePhone(phone);
  const find = () =>
    db.from("wa_contacts").select("*").eq("workspace_id", workspaceId).eq("phone", normalized).maybeSingle();

  const { data: existing } = await find();
  if (existing) {
    const contact = existing as WaContact;
    if (!contact.name && name) {
      await db.from("wa_contacts").update({ name, updated_at: new Date().toISOString() }).eq("id", contact.id);
      contact.name = name;
    }
    return contact;
  }

  const { data, error } = await db
    .from("wa_contacts")
    .insert({ workspace_id: workspaceId, phone: normalized, name: name || null })
    .select()
    .single();
  if (data) {
    info.created = true;
    return data as WaContact;
  }

  // Lost a race with a parallel insert: read the winner.
  const { data: winner } = await find();
  if (winner) return winner as WaContact;
  throw new Error(`Could not save contact: ${error?.message ?? "unknown error"}`);
}

export async function getConversation(db: SupabaseClient, workspaceId: string, contactId: string): Promise<WaConversation> {
  const find = () =>
    db.from("wa_conversations").select("*").eq("workspace_id", workspaceId).eq("contact_id", contactId).maybeSingle();
  const { data: existing } = await find();
  if (existing) return existing as WaConversation;

  const { data } = await db
    .from("wa_conversations")
    .insert({ workspace_id: workspaceId, contact_id: contactId })
    .select()
    .single();
  if (data) return data as WaConversation;
  const { data: winner } = await find();
  if (winner) return winner as WaConversation;
  throw new Error("Could not open conversation");
}

async function touchConversation(
  db: SupabaseClient,
  conv: WaConversation,
  preview: string,
  inbound: boolean,
): Promise<void> {
  const patch: Record<string, unknown> = {
    last_message_at: new Date().toISOString(),
    last_message_preview: preview.slice(0, 140),
  };
  if (inbound) {
    patch.unread = (conv.unread ?? 0) + 1;
    patch.status = "open";
    conv.unread = patch.unread as number;
  }
  await db.from("wa_conversations").update(patch).eq("id", conv.id);
}

export function insideSessionWindow(contact: Pick<WaContact, "last_inbound_at">): boolean {
  if (!contact.last_inbound_at) return false;
  return Date.now() - new Date(contact.last_inbound_at).getTime() < SESSION_WINDOW_MS;
}

/** Fill {{name}}, {{first_name}}, {{phone}} and {{attr.key}} for one contact. */
export function personalize(text: string, contact: Pick<WaContact, "name" | "phone" | "attributes">): string {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, key: string) => {
    if (key === "name") return contact.name?.trim() || "there";
    if (key === "first_name") return contact.name?.trim().split(/\s+/)[0] || "there";
    if (key === "phone") return contact.phone;
    if (key.startsWith("attr.")) return contact.attributes?.[key.slice(5)] ?? "";
    return whole;
  });
}

/* -------------------------------------------------------------------------- */
/*  Outbound                                                                   */
/* -------------------------------------------------------------------------- */

function previewOf(content: OutboundContent): string {
  if (content.type === "template") return `[template: ${content.name}]`;
  if (content.type === "buttons") return [content.text, ...content.buttons.map((b, i) => `${i + 1}. ${b}`)].join("\n");
  return content.text;
}

/**
 * Send a message to a contact and record it. Enforces the WhatsApp rules that
 * are cheapest to get wrong: no free-form text outside the 24-hour window, and
 * nothing to a contact who opted out (except the opt-out confirmation itself).
 */
export async function sendOutbound(
  ctx: Ctx,
  contact: WaContact,
  content: OutboundContent,
  via: WaMessageVia,
  options: { allowOptedOut?: boolean; campaignId?: string } = {},
): Promise<WaMessage> {
  if (!ctx.creds) throw new OutboundError("WhatsApp is not connected for this workspace.", 409);
  if (contact.status === "blocked") throw new OutboundError("This contact is blocked.", 409);
  if (contact.opted_out && !options.allowOptedOut) {
    throw new OutboundError("This contact has opted out of messages.", 409);
  }
  if (content.type !== "template" && !insideSessionWindow(contact)) {
    throw new OutboundError(
      "The 24-hour reply window is closed for this contact. Send an approved template instead.",
      409,
    );
  }

  let result: SendResult;
  if (content.type === "template") {
    let language = content.language;
    if (!language) {
      // Use the language of the synced template when the caller did not pick one.
      const { data: tpl } = await ctx.db
        .from("wa_templates")
        .select("language")
        .eq("workspace_id", ctx.workspaceId)
        .eq("name", content.name)
        .eq("status", "approved")
        .limit(1)
        .maybeSingle();
      language = (tpl?.language as string | undefined) ?? "en_US";
    }
    result = await sendTemplate(ctx.creds, contact.phone, content.name, language, content.params);
  } else if (content.type === "buttons") {
    result = await sendButtons(ctx.creds, contact.phone, content.text, content.buttons);
  } else {
    result = await sendText(ctx.creds, contact.phone, content.text);
  }

  const conv = await getConversation(ctx.db, ctx.workspaceId, contact.id);
  const body = previewOf(content);
  const { data, error } = await ctx.db
    .from("wa_messages")
    .insert({
      workspace_id: ctx.workspaceId,
      conversation_id: conv.id,
      contact_id: contact.id,
      direction: "out",
      type: content.type === "buttons" ? "interactive" : content.type,
      body,
      status: result.ok ? "sent" : "failed",
      wamid: result.messageId ?? null,
      via,
      template_name: content.type === "template" ? content.name : null,
      campaign_id: options.campaignId ?? null,
      error: result.ok ? null : result.error ?? "Send failed",
    })
    .select()
    .single();
  if (error) throw new Error(`Could not record message: ${error.message}`);
  await touchConversation(ctx.db, conv, body, false);
  return data as WaMessage;
}

/* -------------------------------------------------------------------------- */
/*  Inbound                                                                    */
/* -------------------------------------------------------------------------- */

function ruleMatches(rule: WaAutoReply, text: string): boolean {
  if (rule.trigger_type === "default") return true;
  const t = text.trim().toLowerCase();
  return rule.keywords.some((kw) => {
    const k = kw.trim().toLowerCase();
    if (!k) return false;
    if (rule.match_type === "exact") return t === k;
    if (rule.match_type === "starts_with") return t.startsWith(k);
    return t.includes(k);
  });
}

function logError(what: string) {
  return (err: unknown) => console.error(`[chatcraft] ${what} failed`, err);
}

async function loadRules(ctx: Ctx): Promise<WaAutoReply[]> {
  const { data } = await ctx.db
    .from("wa_auto_replies")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("enabled", true)
    .order("priority", { ascending: false })
    .order("created_at", { ascending: true });
  return (data as WaAutoReply[] | null) ?? [];
}

async function sendRule(ctx: Ctx, contact: WaContact, rule: WaAutoReply): Promise<void> {
  await ctx.db.from("wa_auto_replies").update({ triggered_count: rule.triggered_count + 1 }).eq("id", rule.id);
  const content: OutboundContent | null =
    rule.response_type === "template" && rule.response_template
      ? { type: "template", name: rule.response_template }
      : rule.response_text
        ? { type: "text", text: rule.response_text }
        : null;
  if (content) await sendOutbound(ctx, contact, content, "automation").catch(logError("auto-reply"));
}

async function recentMessages(ctx: Ctx, conversationId: string): Promise<WaMessage[]> {
  const { data } = await ctx.db
    .from("wa_messages")
    .select("direction,body,via,created_at")
    .eq("workspace_id", ctx.workspaceId)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(24);
  return ((data as WaMessage[] | null) ?? []).reverse();
}

export async function businessName(db: Ctx["db"], workspaceId: string): Promise<string> {
  const { data } = await db.from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  return (data?.name as string | undefined) ?? "the business";
}

/** Claude answers, or hands the conversation to a person. Returns false when AI could not help. */
async function answerWithAi(ctx: Ctx, contact: WaContact, conv: WaConversation, settings: WaSettings): Promise<boolean> {
  const { aiAvailable, writeReply } = await import("./ai");
  if (!aiAvailable()) return false;
  const result = await writeReply({
    settings,
    businessName: await businessName(ctx.db, ctx.workspaceId),
    contactName: contact.name,
    messages: await recentMessages(ctx, conv.id),
    mode: "auto",
  });
  if (!result) return false;

  if (result.handoff) {
    await ctx.db
      .from("wa_conversations")
      .update({ ai_paused: true, needs_human: true, handoff_reason: result.reason || "Asked for a person", status: "open" })
      .eq("id", conv.id);
    const text = result.reply || settings.ai_handoff_message;
    if (text) await sendOutbound(ctx, contact, { type: "text", text }, "ai").catch(logError("AI handoff message"));
    return true;
  }
  if (!result.reply) return false;
  await sendOutbound(ctx, contact, { type: "text", text: result.reply }, "ai");
  return true;
}

/**
 * Handle one inbound WhatsApp message: save it once (Meta retries, so the
 * wamid is the dedupe key), then opt-out handling, drips, forms and bookings,
 * chatbots, keyword
 * rules, AI replies and finally the default rule.
 */
export async function processInbound(
  ctx: Ctx,
  message: IncomingMessage,
  profileName?: string,
): Promise<{ duplicate: boolean }> {
  const text = messageText(message);
  const info: { created?: boolean } = {};
  const contact = await upsertContact(ctx.db, ctx.workspaceId, message.from, profileName, info);
  const conv = await getConversation(ctx.db, ctx.workspaceId, contact.id);

  const { error: insertError } = await ctx.db.from("wa_messages").insert({
    workspace_id: ctx.workspaceId,
    conversation_id: conv.id,
    contact_id: contact.id,
    direction: "in",
    type: message.type,
    body: text,
    status: "received",
    wamid: message.id,
  });
  if (insertError) {
    if (insertError.code === "23505") return { duplicate: true };
    throw new Error(`Could not save inbound message: ${insertError.message}`);
  }

  const now = new Date().toISOString();
  await ctx.db.from("wa_contacts").update({ last_inbound_at: now, updated_at: now }).eq("id", contact.id);
  contact.last_inbound_at = now;
  await touchConversation(ctx.db, conv, text, true);

  if (ctx.creds) await markAsRead(ctx.creds, message.id).catch(() => undefined);
  if (!ctx.creds || contact.status === "blocked") return { duplicate: false };

  const settings = await getSettings(ctx.db, ctx.workspaceId);
  const normalized = text.trim().toLowerCase();

  // Opt-out and opt-in keywords come before any automation.
  if (settings.opt_out_keywords.map((k) => k.toLowerCase()).includes(normalized)) {
    await ctx.db.from("wa_contacts").update({ opted_out: true, updated_at: now }).eq("id", contact.id);
    contact.opted_out = true;
    await sendOutbound(ctx, contact, { type: "text", text: settings.opt_out_reply }, "automation", {
      allowOptedOut: true,
    }).catch((err) => console.error("[chatcraft] opt-out reply failed", err));
    return { duplicate: false };
  }
  if (contact.opted_out) {
    if (OPT_IN_KEYWORDS.includes(normalized)) {
      await ctx.db.from("wa_contacts").update({ opted_out: false, updated_at: now }).eq("id", contact.id);
      contact.opted_out = false;
      await sendOutbound(ctx, contact, { type: "text", text: "You are subscribed again." }, "automation").catch(
        (err) => console.error("[chatcraft] opt-in reply failed", err),
      );
    }
    return { duplicate: false };
  }

  // Drip sequences start in the background; they never answer this message themselves.
  const { enrollForEvent } = await import("./drips");
  if (info.created) await enrollForEvent(ctx, contact, { type: "new_contact" }).catch(logError("drip"));
  await enrollForEvent(ctx, contact, { type: "keyword", text }).catch(logError("drip"));

  // A form or booking in progress takes the reply first, then their start keywords.
  const [forms, bookings] = await Promise.all([import("./forms"), import("./bookings")]);
  for (const step of [bookings.continueBooking, forms.continueForm, forms.triggerForms, bookings.triggerBooking]) {
    const handled = await step(ctx, contact, text).catch((err) => {
      console.error("[chatcraft] form or booking step failed", err);
      return false;
    });
    if (handled) return { duplicate: false };
  }

  if (settings.chatbots_enabled) {
    const handled = await runChatbots(ctx, contact, text).catch((err) => {
      console.error("[chatcraft] chatbot error", err);
      return false;
    });
    if (handled) return { duplicate: false };
  }

  // Keyword rules first, then AI, then the catch-all default rule.
  const rules = settings.auto_reply_enabled ? await loadRules(ctx) : [];
  const keywordRule = rules.find((r) => r.trigger_type === "keyword" && ruleMatches(r, text));
  if (keywordRule) {
    await sendRule(ctx, contact, keywordRule);
    return { duplicate: false };
  }

  if (settings.ai_enabled && !conv.ai_paused) {
    const handled = await answerWithAi(ctx, contact, conv, settings).catch((err) => {
      console.error("[chatcraft] AI reply error", err);
      return false;
    });
    if (handled) return { duplicate: false };
  }

  // While a person is on the way, the catch-all rule stays quiet.
  const defaultRule = rules.find((r) => r.trigger_type === "default");
  if (defaultRule && !conv.needs_human) await sendRule(ctx, contact, defaultRule);

  return { duplicate: false };
}

/* -------------------------------------------------------------------------- */
/*  Delivery status                                                            */
/* -------------------------------------------------------------------------- */

const STATUS_RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

export async function applyStatus(
  db: SupabaseClient,
  workspaceId: string,
  wamid: string,
  status: "sent" | "delivered" | "read" | "failed",
  error?: string,
  timestamp?: string,
): Promise<boolean> {
  const { data } = await db
    .from("wa_messages")
    .select("id,status,delivered_at")
    .eq("workspace_id", workspaceId)
    .eq("wamid", wamid)
    .maybeSingle();
  if (!data) return false;
  // Meta can deliver statuses out of order; never move backwards.
  if ((STATUS_RANK[status] ?? 0) <= (STATUS_RANK[data.status as string] ?? 0)) return true;
  // Meta sends a unix timestamp in seconds.
  const at = timestamp && /^\d+$/.test(timestamp) ? new Date(Number(timestamp) * 1000).toISOString() : new Date().toISOString();
  const patch: Record<string, unknown> = { status };
  if (status === "failed") patch.error = error ?? "Delivery failed";
  if (status === "delivered") patch.delivered_at = at;
  if (status === "read") {
    patch.read_at = at;
    patch.delivered_at = data.delivered_at ?? at; // a read message was delivered too
  }
  await db.from("wa_messages").update(patch).eq("id", data.id);
  return true;
}
