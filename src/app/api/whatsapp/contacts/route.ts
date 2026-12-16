import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { normalizePhone } from "@/lib/whatsapp/engine";
import { workspaceIdFrom, readJson, str, strList } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const search = str(new URL(request.url).searchParams.get("q"), 100);

  let query = access.supabase
    .from("wa_contacts")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (search) {
    const safe = search.replace(/[%,()]/g, "");
    query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%`);
  }
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ contacts: data ?? [] });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;

  const phone = normalizePhone(str(body?.phone, 32) ?? "");
  if (phone.length < 6) {
    return NextResponse.json({ error: "Phone must include the country code, e.g. 919812345678" }, { status: 400 });
  }
  const { data, error } = await access.supabase
    .from("wa_contacts")
    .insert({
      workspace_id: access.workspaceId,
      phone,
      name: str(body?.name, 200) ?? null,
      email: str(body?.email, 200) ?? null,
      tags: strList(body?.tags) ?? [],
    })
    .select()
    .single();
  if (error?.code === "23505") return NextResponse.json({ error: "A contact with this number already exists" }, { status: 409 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ contact: data }, { status: 201 });
}
