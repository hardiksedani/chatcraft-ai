import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Everyone in the workspace, plus open invites for owners and admins. */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;

  const { data: members, error } = await access.supabase
    .from("workspace_members")
    .select("workspace_id,user_id,role,email,display_name,created_at")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let invites: unknown[] = [];
  if (access.role !== "agent") {
    const { data } = await access.supabase
      .from("workspace_invites")
      .select("id,workspace_id,email,role,created_at,expires_at,accepted_at,revoked_at")
      .eq("workspace_id", access.workspaceId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    invites = data ?? [];
  }

  return NextResponse.json({ members: members ?? [], invites, me: { userId: access.userId, role: access.role } });
}
