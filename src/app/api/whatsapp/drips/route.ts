import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { readJson, workspaceIdFrom } from "@/lib/whatsapp/http";
import { dripFields } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { data, error } = await access.supabase
    .from("wa_drips")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: active } = await access.supabase
    .from("wa_drip_enrollments")
    .select("drip_id")
    .eq("workspace_id", access.workspaceId)
    .eq("status", "active")
    .limit(5000);
  const activeBy: Record<string, number> = {};
  for (const row of (active as { drip_id: string }[] | null) ?? []) activeBy[row.drip_id] = (activeBy[row.drip_id] ?? 0) + 1;
  return NextResponse.json({ drips: (data ?? []).map((d) => ({ ...d, active: activeBy[d.id as string] ?? 0 })) });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const fields = dripFields(body ?? {}, false);
  if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });
  const { data, error } = await access.supabase
    .from("wa_drips")
    .insert({ ...fields, workspace_id: access.workspaceId })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ drip: data }, { status: 201 });
}
