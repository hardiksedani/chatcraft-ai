import { NextResponse } from "next/server";
import { aiAvailable, writeReply } from "@/lib/whatsapp/ai";
import { requireMember } from "@/lib/whatsapp/auth";
import { businessName, getSettings } from "@/lib/whatsapp/engine";
import { readJson } from "@/lib/whatsapp/http";
import type { WaMessage } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Draft a reply for the agent to edit before sending. Nothing is sent. */
export async function POST(request: Request, ctx: RouteContext<"/api/whatsapp/conversations/[id]/suggest">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  if (!aiAvailable()) {
    return NextResponse.json({ error: "AI is not set up yet. Add ANTHROPIC_API_KEY on the server." }, { status: 503 });
  }

  const { data: conversation } = await access.supabase
    .from("wa_conversations")
    .select("id, contact:wa_contacts(name)")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (!conversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  const { data: rows } = await access.supabase
    .from("wa_messages")
    .select("direction,body,via")
    .eq("workspace_id", access.workspaceId)
    .eq("conversation_id", id)
    .order("created_at", { ascending: false })
    .limit(24);
  const messages = ((rows as WaMessage[] | null) ?? []).reverse();
  if (!messages.length) return NextResponse.json({ error: "No messages to reply to yet" }, { status: 400 });

  const contact = conversation.contact as unknown as { name: string | null } | null;
  const result = await writeReply({
    settings: await getSettings(access.supabase, access.workspaceId),
    businessName: await businessName(access.supabase, access.workspaceId),
    contactName: contact?.name ?? null,
    messages,
    mode: "suggest",
  });
  if (!result?.reply) return NextResponse.json({ error: "AI could not draft a reply this time" }, { status: 502 });
  return NextResponse.json({ reply: result.reply });
}
