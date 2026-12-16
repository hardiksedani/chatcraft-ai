import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom, readJson } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Messages of one conversation, oldest first. Opening it clears the unread count. */
export async function GET(request: Request, ctx: RouteContext<"/api/whatsapp/conversations/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;

  const { data: conversation } = await access.supabase
    .from("wa_conversations")
    .select("*, contact:wa_contacts(*)")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (!conversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  const { data: messages } = await access.supabase
    .from("wa_messages")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .eq("conversation_id", id)
    .order("created_at", { ascending: true })
    .limit(500);

  if (conversation.unread) {
    await access.supabase.from("wa_conversations").update({ unread: 0 }).eq("id", id);
  }
  return NextResponse.json({ conversation: { ...conversation, unread: 0 }, messages: messages ?? [] });
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/conversations/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;

  const patch: Record<string, unknown> = {};
  if (body?.status === "open" || body?.status === "closed") patch.status = body.status;
  // Resolving hands the conversation back to the automations.
  if (body?.status === "closed") Object.assign(patch, { needs_human: false, ai_paused: false, handoff_reason: null });
  if (typeof body?.ai_paused === "boolean") {
    patch.ai_paused = body.ai_paused;
    if (!body.ai_paused) Object.assign(patch, { needs_human: false, handoff_reason: null });
  }
  if (body?.assigned_to === null) patch.assigned_to = null;
  if (typeof body?.assigned_to === "string") {
    // Only assign to someone in this workspace.
    const { data: member } = await access.supabase
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", access.workspaceId)
      .eq("user_id", body.assigned_to)
      .maybeSingle();
    if (!member) return NextResponse.json({ error: "That person is not in this workspace" }, { status: 400 });
    patch.assigned_to = body.assigned_to;
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  const { data, error } = await access.supabase
    .from("wa_conversations")
    .update(patch)
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  return NextResponse.json({ conversation: data });
}
