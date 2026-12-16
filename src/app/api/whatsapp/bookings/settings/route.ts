import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { getBookingSettings } from "@/lib/whatsapp/bookings";
import { readJson, workspaceIdFrom } from "@/lib/whatsapp/http";
import { bookingSettingsFields } from "@/lib/whatsapp/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  return NextResponse.json({ settings: await getBookingSettings(access.supabase, access.workspaceId) });
}

export async function PUT(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;
  const fields = bookingSettingsFields(body ?? {});
  if (typeof fields === "string") return NextResponse.json({ error: fields }, { status: 400 });
  const current = await getBookingSettings(access.supabase, access.workspaceId);
  const { data, error } = await access.supabase
    .from("wa_booking_settings")
    .upsert({ ...current, ...fields, workspace_id: access.workspaceId, updated_at: new Date().toISOString() })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
}
