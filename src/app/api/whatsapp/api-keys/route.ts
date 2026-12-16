import { NextResponse } from "next/server";
import { generateApiKey, requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { workspaceIdFrom, readJson, str } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request), { admin: true });
  if (!access.ok) return access.response;
  const { data, error } = await access.supabase
    .from("wa_api_keys")
    .select("id,name,key_prefix,last_used_at,revoked_at,created_at")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ keys: data ?? [] });
}

/** Create a key. The full key is in this response only; just its hash is stored. */
export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;
  const name = str(body?.name, 80) ?? "API key";

  const { key, prefix, hash } = generateApiKey();
  const db = await serviceDb();
  const { data, error } = await db
    .from("wa_api_keys")
    .insert({ workspace_id: access.workspaceId, name, key_prefix: prefix, key_hash: hash })
    .select("id,name,key_prefix,last_used_at,revoked_at,created_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ key: data, secret: key }, { status: 201 });
}
