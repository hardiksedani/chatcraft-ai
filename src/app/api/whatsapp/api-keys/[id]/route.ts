import { NextResponse } from "next/server";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Revoke (keys are kept for the audit trail, never reactivated). */
export async function DELETE(request: Request, ctx: RouteContext<"/api/whatsapp/api-keys/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request), { admin: true });
  if (!access.ok) return access.response;
  const db = await serviceDb();
  const { data, error } = await db
    .from("wa_api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Key not found or already revoked" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
