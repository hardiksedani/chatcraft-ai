import { NextResponse } from "next/server";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, ctx: RouteContext<"/api/workspace/invites/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request), { admin: true });
  if (!access.ok) return access.response;
  const db = await serviceDb();
  const { data } = await db
    .from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .is("accepted_at", null)
    .select("id")
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
