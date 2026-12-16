import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom, readJson, str, strList } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

const STATUSES = ["lead", "active", "customer", "blocked"];

export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/contacts/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body && "name" in body) patch.name = str(body.name, 200) ?? null;
  if (body && "email" in body) patch.email = str(body.email, 200) ?? null;
  const tags = strList(body?.tags);
  if (tags) patch.tags = tags;
  if (typeof body?.status === "string" && STATUSES.includes(body.status)) patch.status = body.status;
  if (typeof body?.opted_out === "boolean") patch.opted_out = body.opted_out;

  const { data, error } = await access.supabase
    .from("wa_contacts")
    .update(patch)
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  return NextResponse.json({ contact: data });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/whatsapp/contacts/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { error } = await access.supabase
    .from("wa_contacts")
    .delete()
    .eq("workspace_id", access.workspaceId)
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
