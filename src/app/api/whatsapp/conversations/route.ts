import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const status = new URL(request.url).searchParams.get("status");

  let query = access.supabase
    .from("wa_conversations")
    .select("*, contact:wa_contacts(id,name,phone,tags,status,opted_out,last_inbound_at)")
    .eq("workspace_id", access.workspaceId)
    .order("last_message_at", { ascending: false })
    .limit(200);
  if (status === "open" || status === "closed") query = query.eq("status", status);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ conversations: data ?? [] });
}
