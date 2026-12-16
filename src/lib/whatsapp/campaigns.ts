/**
 * Broadcast campaigns: one approved template to a list of contacts.
 *
 * Starting a campaign snapshots its audience into wa_campaign_recipients. The
 * scheduler then sends up to `rate_per_minute` messages per campaign each
 * minute, so large lists respect Meta's limits and the number's quality rating.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { personalize, sendOutbound, type Ctx } from "./engine";
import type { WaCampaign, WaCampaignStats, WaContact } from "./types";

const PAGE = 1000;

type Audience = WaCampaign["audience"];

/** Subscribed, unblocked contacts that match the audience's tags. */
function audienceQuery(db: SupabaseClient, workspaceId: string, audience: Audience, select: string, head = false) {
  let query = db
    .from("wa_contacts")
    .select(select, head ? { count: "exact", head: true } : undefined)
    .eq("workspace_id", workspaceId)
    .eq("opted_out", false)
    .neq("status", "blocked");
  const tags = (audience.tags ?? []).filter(Boolean);
  if (tags.length) query = audience.match === "all" ? query.contains("tags", tags) : query.overlaps("tags", tags);
  return query;
}

export async function countAudience(db: SupabaseClient, workspaceId: string, audience: Audience): Promise<number> {
  const { count } = await audienceQuery(db, workspaceId, audience, "id", true);
  return count ?? 0;
}

/** Snapshot the audience and mark the campaign as sending. Returns the number of recipients. */
export async function startCampaign(db: SupabaseClient, campaign: WaCampaign): Promise<number> {
  let total = 0;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await audienceQuery(db, campaign.workspace_id, campaign.audience, "id")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not load the audience: ${error.message}`);
    const ids = ((data as unknown as { id: string }[] | null) ?? []).map((c) => c.id);
    if (ids.length) {
      const { error: insertError } = await db.from("wa_campaign_recipients").upsert(
        ids.map((contact_id) => ({ workspace_id: campaign.workspace_id, campaign_id: campaign.id, contact_id })),
        { onConflict: "campaign_id,contact_id", ignoreDuplicates: true },
      );
      if (insertError) throw new Error(`Could not queue recipients: ${insertError.message}`);
      total += ids.length;
    }
    if (ids.length < PAGE) break;
  }
  await db
    .from("wa_campaigns")
    .update({ status: total ? "sending" : "completed", started_at: new Date().toISOString(), completed_at: total ? null : new Date().toISOString() })
    .eq("id", campaign.id);
  return total;
}

/**
 * Send the next batch for one campaign. `db` must be the service client, because
 * the queue claim is only open to the server. Stops early at `deadline`.
 */
export async function sendCampaignBatch(
  ctx: Ctx,
  campaign: WaCampaign,
  limit: number,
  deadline: number,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const result = { sent: 0, failed: 0, skipped: 0 };
  const { data: claimed, error } = await ctx.db.rpc("claim_campaign_recipients", {
    p_campaign: campaign.id,
    p_limit: Math.max(1, Math.min(limit, 1000)),
  });
  if (error) throw new Error(`Could not claim recipients: ${error.message}`);
  const rows = (claimed as { id: string; contact_id: string }[] | null) ?? [];

  if (rows.length) {
    const { data: contacts } = await ctx.db
      .from("wa_contacts")
      .select("*")
      .in("id", rows.map((r) => r.contact_id));
    const byId = new Map(((contacts as WaContact[] | null) ?? []).map((c) => [c.id, c]));

    for (const row of rows) {
      if (Date.now() > deadline) {
        // Hand the rest back to the queue for the next minute.
        await ctx.db.from("wa_campaign_recipients").update({ status: "pending", locked_until: null }).eq("id", row.id);
        continue;
      }
      const contact = byId.get(row.contact_id);
      if (!contact || contact.opted_out || contact.status === "blocked") {
        await ctx.db.from("wa_campaign_recipients").update({ status: "skipped", error: "Opted out or blocked" }).eq("id", row.id);
        result.skipped++;
        continue;
      }
      try {
        const message = await sendOutbound(
          ctx,
          contact,
          {
            type: "template",
            name: campaign.template_name,
            language: campaign.template_language ?? undefined,
            params: campaign.params.map((p) => personalize(p, contact)),
          },
          "campaign",
          { campaignId: campaign.id },
        );
        const ok = message.status !== "failed";
        await ctx.db
          .from("wa_campaign_recipients")
          .update({
            status: ok ? "sent" : "failed",
            message_id: message.id,
            error: ok ? null : message.error,
            sent_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        if (ok) result.sent++;
        else result.failed++;
      } catch (err) {
        await ctx.db
          .from("wa_campaign_recipients")
          .update({ status: "failed", error: err instanceof Error ? err.message : "Send failed" })
          .eq("id", row.id);
        result.failed++;
      }
    }
  }

  const { count } = await ctx.db
    .from("wa_campaign_recipients")
    .select("id", { count: "exact", head: true })
    .eq("campaign_id", campaign.id)
    .in("status", ["pending", "sending"]);
  if (!count) {
    await ctx.db
      .from("wa_campaigns")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", campaign.id)
      .eq("status", "sending");
  }
  return result;
}

const EMPTY_STATS: WaCampaignStats = { total: 0, pending: 0, sent: 0, failed: 0, skipped: 0, delivered: 0, read: 0 };

export async function campaignStats(db: SupabaseClient, workspaceId: string): Promise<Record<string, WaCampaignStats>> {
  const { data } = await db.rpc("campaign_stats", { p_workspace: workspaceId });
  const out: Record<string, WaCampaignStats> = {};
  for (const row of (data as (Record<string, number | string>)[] | null) ?? []) {
    out[String(row.campaign_id)] = {
      total: Number(row.total),
      pending: Number(row.pending),
      sent: Number(row.sent),
      failed: Number(row.failed),
      skipped: Number(row.skipped),
      delivered: Number(row.delivered),
      read: Number(row.read),
    };
  }
  return out;
}

export function statsFor(stats: Record<string, WaCampaignStats>, id: string): WaCampaignStats {
  return stats[id] ?? EMPTY_STATS;
}
