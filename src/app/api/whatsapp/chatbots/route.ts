import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom, readJson, str } from "@/lib/whatsapp/http";
import { chatbotFlow } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { data, error } = await access.supabase
    .from("wa_chatbots")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ chatbots: data ?? [] });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const name = str(body?.name, 120);
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const flow = body?.flow === undefined ? { nodes: [], edges: [] } : chatbotFlow(body.flow);
  if (typeof flow === "string") return NextResponse.json({ error: flow }, { status: 400 });

  const { data, error } = await access.supabase
    .from("wa_chatbots")
    .insert({ workspace_id: access.workspaceId, name, flow, enabled: body?.enabled === true })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ chatbot: data }, { status: 201 });
}
