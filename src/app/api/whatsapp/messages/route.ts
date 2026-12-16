import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCredentials } from "@/lib/whatsapp/account";
import { workspaceFromApiKey, requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { sendOutbound, upsertContact, type OutboundContent } from "@/lib/whatsapp/engine";
import { errorResponse, readJson, str, strList } from "@/lib/whatsapp/http";
import type { WaContact, WaMessageVia } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

/**
 * Send a WhatsApp message.
 *
 * From the dashboard (session cookie):
 *   { workspaceId, contactId | phone, text } or { ..., template: { name, language?, params? } }
 *
 * From n8n or another server (Authorization: Bearer cc_live_...):
 *   { phone, text } or { phone, template: {...} }  (the key decides the workspace)
 */
export async function POST(request: Request) {
  const body = await readJson<{
    workspaceId?: string;
    contactId?: string;
    phone?: string;
    text?: string;
    template?: { name?: string; language?: string; params?: unknown };
  }>(request);
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  let db: SupabaseClient;
  let workspaceId: string;
  let via: WaMessageVia;

  const keyWorkspace = request.headers.has("authorization") ? await workspaceFromApiKey(request) : null;
  if (request.headers.has("authorization") && !keyWorkspace) {
    return NextResponse.json({ error: "Invalid or revoked API key" }, { status: 401 });
  }
  if (keyWorkspace) {
    db = await serviceDb();
    workspaceId = keyWorkspace;
    via = "api";
  } else {
    const access = await requireMember(body.workspaceId);
    if (!access.ok) return access.response;
    db = access.supabase;
    workspaceId = access.workspaceId;
    via = "manual";
  }

  const text = str(body.text, 4096);
  const templateName = str(body.template?.name, 512);
  let content: OutboundContent;
  if (templateName) {
    content = {
      type: "template",
      name: templateName,
      language: str(body.template?.language, 15),
      params: strList(body.template?.params, 20) ?? [],
    };
  } else if (text) {
    content = { type: "text", text };
  } else {
    return NextResponse.json({ error: "text or template.name is required" }, { status: 400 });
  }

  try {
    let contact: WaContact | null = null;
    const contactId = str(body.contactId, 64);
    if (contactId) {
      const { data } = await db
        .from("wa_contacts")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("id", contactId)
        .maybeSingle();
      contact = data as WaContact | null;
    } else if (str(body.phone, 32)) {
      contact = await upsertContact(db, workspaceId, body.phone!);
    }
    if (!contact) return NextResponse.json({ error: "contactId or phone is required" }, { status: 400 });

    const creds = await getCredentials(await serviceDb(), workspaceId);
    const message = await sendOutbound({ db, workspaceId, creds }, contact, content, via);
    if (via === "manual" && message.status !== "failed") {
      // A person has taken over: AI stays quiet in this chat until it is resolved or resumed.
      await db
        .from("wa_conversations")
        .update({ needs_human: false, ai_paused: true })
        .eq("workspace_id", workspaceId)
        .eq("id", message.conversation_id);
    }
    const status = message.status === "failed" ? 502 : 200;
    return NextResponse.json({ message }, { status });
  } catch (err) {
    return errorResponse(err);
  }
}
