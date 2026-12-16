import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom, readJson, str } from "@/lib/whatsapp/http";
import { chatbotFlow } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: RouteContext<"/api/whatsapp/chatbots/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { data } = await access.supabase
    .from("wa_chatbots")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Chatbot not found" }, { status: 404 });
  return NextResponse.json({ chatbot: data });
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/chatbots/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body && "name" in body) {
    const name = str(body.name, 120);
    if (!name) return NextResponse.json({ error: "name cannot be empty" }, { status: 400 });
    patch.name = name;
  }
  if (typeof body?.enabled === "boolean") patch.enabled = body.enabled;
  if (body && "flow" in body) {
    const flow = chatbotFlow(body.flow);
    if (typeof flow === "string") return NextResponse.json({ error: flow }, { status: 400 });
    patch.flow = flow;
  }

  const { data, error } = await access.supabase
    .from("wa_chatbots")
    .update(patch)
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Chatbot not found" }, { status: 404 });
  return NextResponse.json({ chatbot: data });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/whatsapp/chatbots/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { error } = await access.supabase
    .from("wa_chatbots")
    .delete()
    .eq("workspace_id", access.workspaceId)
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
