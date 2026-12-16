import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { readJson, workspaceIdFrom } from "@/lib/whatsapp/http";
import { formFields } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { data, error } = await access.supabase
    .from("wa_forms")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ forms: data ?? [] });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const fields = formFields(body ?? {}, false);
  if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });
  const { data, error } = await access.supabase
    .from("wa_forms")
    .insert({ ...fields, workspace_id: access.workspaceId })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ form: data }, { status: 201 });
}
