import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { sendCampaignBatch, startCampaign } from "@/lib/whatsapp/campaigns";
import { errorResponse, readJson, workspaceIdFrom } from "@/lib/whatsapp/http";
import type { WaCampaign } from "@/lib/whatsapp/types";
import { campaignFields } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The first batch goes out straight away; the scheduler sends the rest each minute. */
const FIRST_BATCH = 25;

export async function GET(request: Request, ctx: RouteContext<"/api/whatsapp/campaigns/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { data: campaign } = await access.supabase
    .from("wa_campaigns")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  const { data: failures } = await access.supabase
    .from("wa_campaign_recipients")
    .select("id,status,error,contact:wa_contacts(name,phone)")
    .eq("campaign_id", id)
    .in("status", ["failed", "skipped"])
    .limit(50);
  return NextResponse.json({ campaign, failures: failures ?? [] });
}

/**
 * Edit a draft, or act on a campaign:
 *   { action: "send" }                       start now
 *   { action: "schedule", scheduled_at }     start later
 *   { action: "pause" | "resume" | "cancel" }
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/campaigns/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;

  const { data: row } = await access.supabase
    .from("wa_campaigns")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  const campaign = row as WaCampaign | null;
  if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const update = async (patch: Record<string, unknown>) => {
    const { data, error } = await access.supabase.from("wa_campaigns").update(patch).eq("id", id).select().single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ campaign: data });
  };

  try {
    switch (body?.action) {
      case "send": {
        if (!["draft", "scheduled"].includes(campaign.status)) {
          return NextResponse.json({ error: "This campaign has already started" }, { status: 409 });
        }
        const db = await serviceDb();
        const creds = await getCredentials(db, access.workspaceId);
        if (!creds) return NextResponse.json({ error: "Connect WhatsApp before sending" }, { status: 409 });
        // Claim it so a scheduler tick can't start it at the same moment.
        const { data: claimed } = await access.supabase
          .from("wa_campaigns")
          .update({ status: "sending" })
          .eq("id", id)
          .in("status", ["draft", "scheduled"])
          .select("id");
        if (!claimed?.length) return NextResponse.json({ error: "This campaign has already started" }, { status: 409 });
        const total = await startCampaign(access.supabase, campaign);
        if (total) {
          await sendCampaignBatch(
            { db, workspaceId: access.workspaceId, creds },
            campaign,
            Math.min(FIRST_BATCH, campaign.rate_per_minute),
            Date.now() + 40_000,
          );
        }
        const { data } = await access.supabase.from("wa_campaigns").select("*").eq("id", id).single();
        return NextResponse.json({ campaign: data, recipients: total });
      }
      case "schedule": {
        if (campaign.status !== "draft" && campaign.status !== "scheduled") {
          return NextResponse.json({ error: "Only drafts can be scheduled" }, { status: 409 });
        }
        const at = new Date(String(body.scheduled_at ?? ""));
        if (Number.isNaN(at.getTime()) || at.getTime() < Date.now() - 60_000) {
          return NextResponse.json({ error: "Pick a time in the future" }, { status: 400 });
        }
        return await update({ status: "scheduled", scheduled_at: at.toISOString() });
      }
      case "pause":
        if (campaign.status !== "sending" && campaign.status !== "scheduled") {
          return NextResponse.json({ error: "Only a running or scheduled campaign can be paused" }, { status: 409 });
        }
        return await update({ status: campaign.status === "scheduled" ? "draft" : "paused" });
      case "resume":
        if (campaign.status !== "paused") return NextResponse.json({ error: "This campaign is not paused" }, { status: 409 });
        return await update({ status: campaign.started_at ? "sending" : "draft" });
      case "cancel":
        if (campaign.status === "completed" || campaign.status === "cancelled") {
          return NextResponse.json({ error: "This campaign has finished" }, { status: 409 });
        }
        await access.supabase
          .from("wa_campaign_recipients")
          .update({ status: "skipped", error: "Campaign cancelled" })
          .eq("campaign_id", id)
          .eq("status", "pending");
        return await update({ status: "cancelled", completed_at: new Date().toISOString() });
      default: {
        if (campaign.status !== "draft") {
          return NextResponse.json({ error: "Only drafts can be edited" }, { status: 409 });
        }
        const fields = campaignFields(body ?? {}, true);
        if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });
        return await update(fields);
      }
    }
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/whatsapp/campaigns/[id]">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request), { admin: true });
  if (!access.ok) return access.response;
  const { error, count } = await access.supabase
    .from("wa_campaigns")
    .delete({ count: "exact" })
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .in("status", ["draft", "completed", "cancelled"]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!count) return NextResponse.json({ error: "Pause or cancel a running campaign before deleting it" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
