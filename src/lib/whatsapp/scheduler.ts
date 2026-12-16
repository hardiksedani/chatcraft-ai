/**
 * The per-minute scheduler behind /api/cron/tick.
 *
 * Each tick: run due jobs (chatbot delays, reminders), send due drip steps,
 * start scheduled campaigns, and send the next batch of every running
 * campaign. Queue rows are claimed with "for update skip locked", so two
 * overlapping ticks never send the same message twice.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCredentials } from "./account";
import { resumeChatbot } from "./chatbot-engine";
import { runEnrollment } from "./drips";
import { sendCampaignBatch, startCampaign } from "./campaigns";
import type { Ctx } from "./engine";
import type { WaCampaign, WaDripEnrollment, WaJob } from "./types";

export type JobHandler = (ctx: Ctx, payload: Record<string, unknown>) => Promise<void>;

const handlers: Record<string, JobHandler> = {
  chatbot_resume: (ctx, payload) => resumeChatbot(ctx, String(payload.session_id), String(payload.node_id)),
};

/** Phase 4 features (booking reminders and so on) register their job kinds here. */
export function registerJob(kind: string, handler: JobHandler): void {
  handlers[kind] = handler;
}

export interface TickSummary {
  jobs: number;
  drips: number;
  campaignsStarted: number;
  campaignMessages: number;
  errors: number;
}

export async function runTick(db: SupabaseClient, deadline: number): Promise<TickSummary> {
  const summary: TickSummary = { jobs: 0, drips: 0, campaignsStarted: 0, campaignMessages: 0, errors: 0 };
  const contexts = new Map<string, Ctx>();
  const ctxFor = async (workspaceId: string): Promise<Ctx> => {
    let ctx = contexts.get(workspaceId);
    if (!ctx) {
      ctx = { db, workspaceId, creds: await getCredentials(db, workspaceId) };
      contexts.set(workspaceId, ctx);
    }
    return ctx;
  };

  // 1. Jobs
  const { data: jobs } = await db.rpc("claim_jobs", { p_limit: 100 });
  for (const job of (jobs as WaJob[] | null) ?? []) {
    if (Date.now() > deadline) break;
    const handler = handlers[job.kind];
    try {
      if (!handler) throw new Error(`No handler for job kind "${job.kind}"`);
      await handler(await ctxFor(job.workspace_id), job.payload ?? {});
      await db.from("wa_jobs").update({ done_at: new Date().toISOString(), locked_until: null, error: null }).eq("id", job.id);
      summary.jobs++;
    } catch (err) {
      summary.errors++;
      const message = err instanceof Error ? err.message : String(err);
      // After five attempts the claim skips it; mark it done so it stops showing as due.
      await db
        .from("wa_jobs")
        .update({ error: message, locked_until: null, done_at: job.attempts >= 5 ? new Date().toISOString() : null })
        .eq("id", job.id);
    }
  }

  // 2. Drip steps
  const { data: due } = await db.rpc("claim_drip_enrollments", { p_limit: 200 });
  for (const enrollment of (due as WaDripEnrollment[] | null) ?? []) {
    if (Date.now() > deadline) {
      await db.from("wa_drip_enrollments").update({ locked_until: null }).eq("id", enrollment.id);
      continue;
    }
    try {
      await runEnrollment(await ctxFor(enrollment.workspace_id), enrollment);
      summary.drips++;
    } catch (err) {
      summary.errors++;
      console.error("[chatcraft] drip step failed", err);
      await db.from("wa_drip_enrollments").update({ locked_until: null }).eq("id", enrollment.id);
    }
  }

  // 3. Scheduled campaigns whose time has come
  const { data: scheduled } = await db
    .from("wa_campaigns")
    .select("*")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    .limit(20);
  for (const campaign of (scheduled as WaCampaign[] | null) ?? []) {
    // Only one tick may start it.
    const { data: claimed } = await db
      .from("wa_campaigns")
      .update({ status: "sending" })
      .eq("id", campaign.id)
      .eq("status", "scheduled")
      .select("id");
    if (!claimed?.length) continue;
    try {
      await startCampaign(db, campaign);
      summary.campaignsStarted++;
    } catch (err) {
      summary.errors++;
      console.error("[chatcraft] campaign start failed", err);
      await db.from("wa_campaigns").update({ status: "paused" }).eq("id", campaign.id);
    }
  }

  // 4. Running campaigns: one batch each
  const { data: running } = await db.from("wa_campaigns").select("*").eq("status", "sending").limit(50);
  for (const campaign of (running as WaCampaign[] | null) ?? []) {
    if (Date.now() > deadline) break;
    try {
      const ctx = await ctxFor(campaign.workspace_id);
      if (!ctx.creds) continue;
      const result = await sendCampaignBatch(ctx, campaign, campaign.rate_per_minute, deadline);
      summary.campaignMessages += result.sent + result.failed;
    } catch (err) {
      summary.errors++;
      console.error("[chatcraft] campaign batch failed", err);
    }
  }

  return summary;
}
