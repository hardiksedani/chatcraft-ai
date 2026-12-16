import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { describeBooking, getBookingSettings } from "@/lib/whatsapp/bookings";
import { insideSessionWindow, sendOutbound } from "@/lib/whatsapp/engine";
import { errorResponse, readJson } from "@/lib/whatsapp/http";
import type { WaBooking, WaContact } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

const STATUSES = ["confirmed", "cancelled", "completed", "no_show"];

/** { status, notify? }. A cancelled booking frees its time; its reminder is skipped. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/bookings/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  if (!STATUSES.includes(body?.status as string)) return NextResponse.json({ error: "Unknown status" }, { status: 400 });

  const { data, error } = await access.supabase
    .from("wa_bookings")
    .update({ status: body!.status })
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .select("*, contact:wa_contacts(*)")
    .maybeSingle();
  if (error) {
    const taken = error.code === "23P01";
    return NextResponse.json({ error: taken ? "That time is now taken by another booking" : error.message }, { status: taken ? 409 : 500 });
  }
  if (!data) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  let notified = false;
  const booking = data as WaBooking & { contact: WaContact | null };
  if (body?.notify === true && body.status === "cancelled" && booking.contact && insideSessionWindow(booking.contact)) {
    try {
      const settings = await getBookingSettings(access.supabase, access.workspaceId);
      const creds = await getCredentials(await serviceDb(), access.workspaceId);
      const message = await sendOutbound(
        { db: access.supabase, workspaceId: access.workspaceId, creds },
        booking.contact,
        { type: "text", text: `Your ${describeBooking(booking, settings.timezone)} has been cancelled. Reply BOOK to pick another time.` },
        "manual",
      );
      notified = message.status !== "failed";
    } catch (err) {
      return errorResponse(err);
    }
  }
  return NextResponse.json({ booking: data, notified });
}
