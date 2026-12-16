import { after } from "next/server";
import { findWorkspaceByPhoneNumberId } from "@/lib/whatsapp/account";
import { serviceDb } from "@/lib/whatsapp/auth";
import {
  extractWebhookValues,
  verifyWebhookSignature,
  type WebhookPayload,
  type WebhookValue,
} from "@/lib/whatsapp/cloud-api";
import { applyStatus, processInbound } from "@/lib/whatsapp/engine";

/**
 * WhatsApp Cloud API webhook for every ChatCraft AI workspace.
 *
 * Meta App → WhatsApp → Configuration:
 *   Callback URL  https://<your-domain>/api/whatsapp/webhook
 *   Verify token  WHATSAPP_VERIFY_TOKEN
 *   Fields        messages
 *
 * Each delivery is routed to a workspace by metadata.phone_number_id.
 * The X-Hub-Signature-256 check is mandatory (META_APP_SECRET).
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  if (
    url.searchParams.get("hub.mode") === "subscribe" &&
    verifyToken &&
    url.searchParams.get("hub.verify_token") === verifyToken
  ) {
    return new Response(url.searchParams.get("hub.challenge") ?? "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request): Promise<Response> {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    console.error("[chatcraft] META_APP_SECRET is not set; rejecting webhook");
    return new Response("Webhook not configured", { status: 503 });
  }

  const rawBody = await request.text();
  if (!verifyWebhookSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  // Answer Meta at once; it retries slow or failed deliveries.
  after(async () => {
    for (const value of extractWebhookValues(payload)) {
      await handleValue(value).catch((err) => console.error("[chatcraft] webhook processing failed", err));
    }
  });
  return new Response("OK", { status: 200 });
}

async function handleValue(value: WebhookValue): Promise<void> {
  const db = await serviceDb();
  const phoneNumberId = value.metadata?.phone_number_id;
  const account = phoneNumberId ? await findWorkspaceByPhoneNumberId(db, phoneNumberId) : null;

  if (!account) {
    await db.from("wa_webhook_events").insert({
      workspace_id: null,
      event: "unrouted",
      summary: `No workspace is connected to phone number id ${phoneNumberId ?? "(missing)"}`,
      status: "ignored",
    });
    return;
  }

  const ctx = { db, workspaceId: account.workspaceId, creds: account.creds };
  const profileName = value.contacts?.[0]?.profile?.name;

  for (const message of value.messages ?? []) {
    try {
      const { duplicate } = await processInbound(ctx, message, profileName);
      await db.from("wa_webhook_events").insert({
        workspace_id: account.workspaceId,
        event: "message",
        summary: `${duplicate ? "Duplicate" : "Inbound"} ${message.type} message from +${message.from}`,
        status: duplicate ? "ignored" : "processed",
      });
    } catch (err) {
      console.error("[chatcraft] inbound failed", err);
      await db.from("wa_webhook_events").insert({
        workspace_id: account.workspaceId,
        event: "message",
        summary: `Failed to process message from +${message.from}`,
        status: "failed",
      });
    }
  }

  for (const status of value.statuses ?? []) {
    const error = status.errors?.[0]?.message ?? status.errors?.[0]?.title;
    await applyStatus(db, account.workspaceId, status.id, status.status, error, status.timestamp).catch((err) =>
      console.error("[chatcraft] status update failed", err),
    );
  }
}
