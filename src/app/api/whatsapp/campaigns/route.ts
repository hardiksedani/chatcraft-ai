import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { campaignStats, statsFor } from "@/lib/whatsapp/campaigns";
import { readJson, workspaceIdFrom } from "@/lib/whatsapp/http";
import type { WaCampaign } from "@/lib/whatsapp/types";
import { campaignFields } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const [{ data, error }, stats] = await Promise.all([
    access.supabase
      .from("wa_campaigns")
      .select("*")
      .eq("workspace_id", access.workspaceId)
      .order("created_at", { ascending: false })
      .limit(100),
    campaignStats(access.supabase, access.workspaceId),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const campaigns = ((data as WaCampaign[] | null) ?? []).map((c) => ({ ...c, stats: statsFor(stats, c.id) }));
  return NextResponse.json({ campaigns });
}

/** Create a draft. Sending or scheduling happens with PATCH { action }. */
export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;
  const fields = campaignFields(body ?? {}, false);
  if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });

  const { data: template } = await access.supabase
    .from("wa_templates")
    .select("name,language")
    .eq("workspace_id", access.workspaceId)
    .eq("name", fields.template_name as string)
    .eq("status", "approved")
    .limit(1)
    .maybeSingle();
  if (!template) return NextResponse.json({ error: "That template is not approved yet" }, { status: 400 });

  const { data, error } = await access.supabase
    .from("wa_campaigns")
    .insert({
      ...fields,
      template_language: fields.template_language ?? template.language,
      workspace_id: access.workspaceId,
      created_by: access.userId,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ campaign: data }, { status: 201 });
}
