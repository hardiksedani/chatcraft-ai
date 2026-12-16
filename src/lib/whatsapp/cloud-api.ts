/**
 * WhatsApp Cloud API client for ChatCraft AI.
 *
 * Multi-tenant: every call takes the workspace's own credentials explicitly.
 * Nothing is read from process.env here, so one deployment can serve many
 * workspaces, each with its own WhatsApp number.
 *
 * Server-only.
 */

import crypto from "node:crypto";

export const GRAPH_API_VERSION = "v21.0";
const GRAPH_BASE_URL = "https://graph.facebook.com";

export interface WhatsAppCredentials {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId?: string | null;
}

export interface SendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

async function postMessage(creds: WhatsAppCredentials, payload: Record<string, unknown>): Promise<SendResult> {
  const url = `${GRAPH_BASE_URL}/${GRAPH_API_VERSION}/${creds.phoneNumberId}/messages`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }

  const raw = (await res.json().catch(() => null)) as
    | { messages?: Array<{ id?: string }>; error?: { message?: string } }
    | null;
  if (!res.ok) return { ok: false, error: raw?.error?.message || `Cloud API returned ${res.status}` };
  return { ok: true, messageId: raw?.messages?.[0]?.id };
}

/** Free-form text. Only allowed inside the 24-hour customer service window. */
export function sendText(creds: WhatsAppCredentials, to: string, body: string): Promise<SendResult> {
  return postMessage(creds, { to, type: "text", text: { preview_url: false, body } });
}

/** An approved template. Required to start a conversation or outside the 24-hour window. */
export function sendTemplate(
  creds: WhatsAppCredentials,
  to: string,
  templateName: string,
  languageCode = "en_US",
  bodyParams: string[] = [],
): Promise<SendResult> {
  return postMessage(creds, {
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      ...(bodyParams.length
        ? { components: [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }] }
        : {}),
    },
  });
}

/** Up to 3 reply buttons. */
export function sendButtons(
  creds: WhatsAppCredentials,
  to: string,
  body: string,
  buttons: string[],
): Promise<SendResult> {
  return postMessage(creds, {
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      action: {
        buttons: buttons.slice(0, 3).map((title, i) => ({
          type: "reply",
          reply: { id: `btn_${i}`, title: title.slice(0, 20) },
        })),
      },
    },
  });
}

/** Blue ticks for an inbound message. */
export function markAsRead(creds: WhatsAppCredentials, messageId: string): Promise<SendResult> {
  return postMessage(creds, { status: "read", message_id: messageId });
}

/** Check a phone number id and token pair. Returns the display number on success. */
export async function verifyCredentials(
  creds: WhatsAppCredentials,
): Promise<{ ok: true; displayPhoneNumber: string; verifiedName: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(
      `${GRAPH_BASE_URL}/${GRAPH_API_VERSION}/${encodeURIComponent(creds.phoneNumberId)}?fields=display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${creds.accessToken}` } },
    );
    const data = (await res.json().catch(() => null)) as
      | { display_phone_number?: string; verified_name?: string; error?: { message?: string } }
      | null;
    if (!res.ok || !data?.display_phone_number) {
      return { ok: false, error: data?.error?.message || `Meta returned ${res.status}` };
    }
    return { ok: true, displayPhoneNumber: data.display_phone_number, verifiedName: data.verified_name ?? "" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not reach Meta" };
  }
}

/* -------------------------------------------------------------------------- */
/*  Message templates                                                          */
/* -------------------------------------------------------------------------- */

export interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  status: string; // APPROVED, PENDING, REJECTED, PAUSED, DISABLED
  category: string; // MARKETING, UTILITY, AUTHENTICATION
  components?: Array<{ type: string; text?: string; format?: string }>;
}

/** Every template on a WhatsApp Business Account (follows Meta's paging, max 1,000). */
export async function listTemplates(
  creds: WhatsAppCredentials,
): Promise<{ ok: true; templates: MetaTemplate[] } | { ok: false; error: string }> {
  if (!creds.businessAccountId) {
    return { ok: false, error: "Add your WhatsApp Business Account ID in Settings first." };
  }
  const templates: MetaTemplate[] = [];
  let url: string | null =
    `${GRAPH_BASE_URL}/${GRAPH_API_VERSION}/${encodeURIComponent(creds.businessAccountId)}/message_templates` +
    `?fields=id,name,language,status,category,components&limit=100`;
  for (let page = 0; url && page < 10; page++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${creds.accessToken}` } });
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Could not reach Meta" };
    }
    const data = (await res.json().catch(() => null)) as
      | { data?: MetaTemplate[]; paging?: { next?: string }; error?: { message?: string } }
      | null;
    if (!res.ok || !data) return { ok: false, error: data?.error?.message || `Meta returned ${res.status}` };
    templates.push(...(data.data ?? []));
    // Only follow Meta's own next link.
    const next = data.paging?.next;
    url = next && next.startsWith(`${GRAPH_BASE_URL}/`) ? next : null;
  }
  return { ok: true, templates };
}

/** Highest {{n}} placeholder in a template body. */
export function countBodyParams(body: string): number {
  let max = 0;
  for (const match of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(match[1]));
  return max;
}

/* -------------------------------------------------------------------------- */
/*  Webhook                                                                    */
/* -------------------------------------------------------------------------- */

export interface IncomingMessage {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type: string;
    button_reply?: { id: string; title: string };
    list_reply?: { id: string; title: string };
  };
}

export interface MessageStatus {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp: string;
  recipient_id: string;
  errors?: Array<{ title?: string; message?: string }>;
}

export interface WebhookValue {
  messaging_product: "whatsapp";
  metadata: { display_phone_number: string; phone_number_id: string };
  contacts?: Array<{ profile?: { name?: string }; wa_id: string }>;
  messages?: IncomingMessage[];
  statuses?: MessageStatus[];
}

export interface WebhookPayload {
  object: string;
  entry?: Array<{ id: string; changes?: Array<{ field: string; value: WebhookValue }> }>;
}

export function extractWebhookValues(payload: WebhookPayload): WebhookValue[] {
  if (!payload || payload.object !== "whatsapp_business_account") return [];
  return (payload.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .filter((change) => change.field === "messages" && change.value)
    .map((change) => change.value);
}

/** The text a customer sent, including button and list replies. */
export function messageText(message: IncomingMessage): string {
  if (message.type === "text") return message.text?.body ?? "";
  if (message.type === "button") return message.button?.text ?? "";
  if (message.type === "interactive") {
    return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? "";
  }
  return `[${message.type}]`;
}

/**
 * Validate X-Hub-Signature-256 against the raw body. Always required: with no
 * app secret configured, every request is rejected.
 */
export function verifyWebhookSignature(rawBody: string, signature: string | null, appSecret: string): boolean {
  if (!appSecret || !signature) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
