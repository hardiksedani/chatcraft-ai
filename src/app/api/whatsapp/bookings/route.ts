import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { createBooking, describeBooking, getBookingSettings, SlotTakenError } from "@/lib/whatsapp/bookings";
import { insideSessionWindow, sendOutbound } from "@/lib/whatsapp/engine";
import { errorResponse, readJson, str, workspaceIdFrom } from "@/lib/whatsapp/http";
import type { WaContact, WaService } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

/** Bookings between ?from and ?to (ISO), default: from today for 14 days. */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const params = new URL(request.url).searchParams;
  const from = new Date(params.get("from") ?? Date.now() - 12 * 3600_000);
  const to = new Date(params.get("to") ?? from.getTime() + 15 * 86400_000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return NextResponse.json({ error: "Bad date range" }, { status: 400 });
  const { data, error } = await access.supabase
    .from("wa_bookings")
    .select("*, contact:wa_contacts(id,name,phone)")
    .eq("workspace_id", access.workspaceId)
    .gte("starts_at", from.toISOString())
    .lt("starts_at", to.toISOString())
    .order("starts_at", { ascending: true })
    .limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ bookings: data ?? [] });
}

/** Book by hand: { workspaceId, contactId, serviceId, startsAt, notes?, notify? } */
export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const [{ data: contact }, { data: service }] = await Promise.all([
    access.supabase.from("wa_contacts").select("*").eq("workspace_id", access.workspaceId).eq("id", str(body?.contactId, 64) ?? "").maybeSingle(),
    access.supabase.from("wa_services").select("*").eq("workspace_id", access.workspaceId).eq("id", str(body?.serviceId, 64) ?? "").maybeSingle(),
  ]);
  if (!contact) return NextResponse.json({ error: "Pick a customer" }, { status: 400 });
  if (!service) return NextResponse.json({ error: "Pick a service" }, { status: 400 });
  const startsAt = new Date(String(body?.startsAt ?? ""));
  if (Number.isNaN(startsAt.getTime())) return NextResponse.json({ error: "Pick a time" }, { status: 400 });

  try {
    const settings = await getBookingSettings(access.supabase, access.workspaceId);
    const creds = await getCredentials(await serviceDb(), access.workspaceId);
    const ctx = { db: access.supabase, workspaceId: access.workspaceId, creds };
    const booking = await createBooking(
      ctx,
      { contactId: contact.id as string, service: service as WaService, startsAt: startsAt.toISOString(), source: "manual", notes: str(body?.notes, 1000) },
      settings,
    );
    let notified = false;
    if (body?.notify === true && creds && insideSessionWindow(contact as WaContact)) {
      const message = await sendOutbound(
        ctx,
        contact as WaContact,
        { type: "text", text: `You're booked ✅\n${describeBooking(booking, settings.timezone)}.` },
        "manual",
      );
      notified = message.status !== "failed";
    }
    return NextResponse.json({ booking, notified }, { status: 201 });
  } catch (err) {
    if (err instanceof SlotTakenError) return NextResponse.json({ error: "That time overlaps another booking" }, { status: 409 });
    return errorResponse(err);
  }
}
