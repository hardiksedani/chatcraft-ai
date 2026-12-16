import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { serviceDb } from "@/lib/whatsapp/auth";
import { runTick } from "@/lib/whatsapp/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * The per-minute scheduler. Call it every minute with
 * `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends this header itself).
 */
async function tick(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not set on the server" }, { status: 503 });
  }
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  const summary = await runTick(await serviceDb(), started + 50_000);
  return NextResponse.json({ ok: true, ms: Date.now() - started, ...summary });
}

export const GET = tick;
export const POST = tick;
