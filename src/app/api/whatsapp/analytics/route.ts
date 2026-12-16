import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const days = Number(new URL(request.url).searchParams.get("days") ?? 30);
  const { data, error } = await access.supabase.rpc("wa_analytics", {
    p_workspace: access.workspaceId,
    p_days: Number.isFinite(days) ? Math.round(days) : 30,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ analytics: data });
}
