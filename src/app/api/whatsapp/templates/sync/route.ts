import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { countBodyParams, listTemplates } from "@/lib/whatsapp/cloud-api";
import { readJson } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STATUSES = new Set(["approved", "pending", "rejected", "paused", "disabled"]);
const CATEGORIES = new Set(["marketing", "utility", "authentication"]);

/** Pull every template from the workspace's WhatsApp Business Account into wa_templates. */
export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;

  const creds = await getCredentials(await serviceDb(), access.workspaceId);
  if (!creds) return NextResponse.json({ error: "Connect WhatsApp first" }, { status: 409 });

  const result = await listTemplates(creds);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });

  const now = new Date().toISOString();
  const rows = result.templates.map((t) => {
    const bodyText = t.components?.find((c) => c.type === "BODY")?.text ?? "";
    const status = t.status.toLowerCase();
    const category = t.category.toLowerCase();
    return {
      workspace_id: access.workspaceId,
      name: t.name,
      language: t.language,
      status: STATUSES.has(status) ? status : "pending",
      category: CATEGORIES.has(category) ? category : "utility",
      body: bodyText,
      components: t.components ?? [],
      param_count: countBodyParams(bodyText),
      meta_template_id: t.id,
      synced_at: now,
    };
  });

  if (rows.length) {
    const { error } = await access.supabase
      .from("wa_templates")
      .upsert(rows, { onConflict: "workspace_id,name,language" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Templates deleted in Meta disappear here too.
  const { error: cleanupError } = await access.supabase
    .from("wa_templates")
    .delete()
    .eq("workspace_id", access.workspaceId)
    .not("meta_template_id", "is", null)
    .lt("synced_at", now);
  if (cleanupError) console.error("[chatcraft] template cleanup failed", cleanupError);

  return NextResponse.json({ ok: true, synced: rows.length });
}
