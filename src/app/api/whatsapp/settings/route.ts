import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { getSettings } from "@/lib/whatsapp/engine";
import { readJson, str, strList } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;

  const current = await getSettings(access.supabase, access.workspaceId);
  const next = {
    workspace_id: access.workspaceId,
    auto_reply_enabled:
      typeof body?.auto_reply_enabled === "boolean" ? body.auto_reply_enabled : current.auto_reply_enabled,
    chatbots_enabled: typeof body?.chatbots_enabled === "boolean" ? body.chatbots_enabled : current.chatbots_enabled,
    opt_out_keywords:
      strList(body?.opt_out_keywords, 20)?.map((k) => k.toLowerCase()) ?? current.opt_out_keywords,
    opt_out_reply: str(body?.opt_out_reply, 1000) ?? current.opt_out_reply,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await access.supabase.from("wa_settings").upsert(next).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
}
