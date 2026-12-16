import { NextResponse } from "next/server";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { readJson, workspaceIdFrom } from "@/lib/whatsapp/http";
import { INVITE_ROLES, type InviteRole } from "@/lib/workspace/invites";

export const dynamic = "force-dynamic";

async function target(workspaceId: string, userId: string) {
  const db = await serviceDb();
  const { data } = await db
    .from("workspace_members")
    .select("user_id,role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  return { db, member: data as { user_id: string; role: string } | null };
}

/** Change someone's role (admin or agent). The owner's role never changes here. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/workspace/members/[userId]">) {
  const { userId } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;
  const role = body?.role as InviteRole;
  if (!INVITE_ROLES.includes(role)) return NextResponse.json({ error: "role must be admin or agent" }, { status: 400 });

  const { db, member } = await target(access.workspaceId, userId);
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  if (member.role === "owner") return NextResponse.json({ error: "The owner's role can't be changed" }, { status: 400 });

  await db.from("workspace_members").update({ role }).eq("workspace_id", access.workspaceId).eq("user_id", userId);
  return NextResponse.json({ ok: true });
}

/** Remove someone. Admins can remove anyone but the owner; anyone but the owner can leave. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/workspace/members/[userId]">) {
  const { userId } = await ctx.params;
  const workspaceId = workspaceIdFrom(request);
  const access = await requireMember(workspaceId);
  if (!access.ok) return access.response;
  const leaving = userId === access.userId;
  if (!leaving && access.role === "agent") {
    return NextResponse.json({ error: "Only workspace owners and admins can do this" }, { status: 403 });
  }

  const { db, member } = await target(access.workspaceId, userId);
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  if (member.role === "owner") return NextResponse.json({ error: "The owner can't be removed" }, { status: 400 });

  await db.from("workspace_members").delete().eq("workspace_id", access.workspaceId).eq("user_id", userId);
  // Their chats go back to the unassigned queue.
  await db
    .from("wa_conversations")
    .update({ assigned_to: null })
    .eq("workspace_id", access.workspaceId)
    .eq("assigned_to", userId);
  return NextResponse.json({ ok: true });
}
