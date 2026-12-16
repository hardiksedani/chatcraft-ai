import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom, readJson } from "@/lib/whatsapp/http";
import { autoReplyFields } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/auto-replies/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const fields = autoReplyFields(body ?? {}, true);
  if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });

  const { data, error } = await access.supabase
    .from("wa_auto_replies")
    .update(fields)
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Rule not found" }, { status: 404 });
  return NextResponse.json({ rule: data });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/whatsapp/auto-replies/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { error } = await access.supabase
    .from("wa_auto_replies")
    .delete()
    .eq("workspace_id", access.workspaceId)
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
