import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Synced templates. `?status=approved` returns only ones that can be sent. */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const status = new URL(request.url).searchParams.get("status");

  let query = access.supabase
    .from("wa_templates")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .order("name", { ascending: true });
  if (status === "approved") query = query.eq("status", "approved");
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ templates: data ?? [] });
}
