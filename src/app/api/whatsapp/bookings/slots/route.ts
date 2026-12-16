import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { freeSlots, getBookingSettings } from "@/lib/whatsapp/bookings";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Free times for a service: ?serviceId=...&day=YYYY-MM-DD (day optional). */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const params = new URL(request.url).searchParams;
  const day = params.get("day");
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NextResponse.json({ error: "day must be YYYY-MM-DD" }, { status: 400 });
  const { data: service } = await access.supabase
    .from("wa_services")
    .select("*")
    .eq("workspace_id", access.workspaceId)
    .eq("id", params.get("serviceId") ?? "")
    .maybeSingle();
  if (!service) return NextResponse.json({ error: "Service not found" }, { status: 404 });
  const settings = await getBookingSettings(access.supabase, access.workspaceId);
  const slots = await freeSlots(access.supabase, settings, service, day ?? undefined);
  return NextResponse.json({ days: Object.fromEntries(slots) });
}
