import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { errorResponse, readJson, str, strList } from "@/lib/whatsapp/http";
import { sendPaymentLink } from "@/lib/whatsapp/orders";
import type { WaContact, WaOrder } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

/** Create the Razorpay link if needed and send it on WhatsApp. Optional { template: { name, params } }. */
export async function POST(request: Request, ctx: RouteContext<"/api/whatsapp/orders/[id]/payment-link">) {
  const { id } = await ctx.params;
  const body = await readJson<{ workspaceId?: string; template?: { name?: unknown; params?: unknown } }>(request);
  const access = await requireMember(body?.workspaceId);
  if (!access.ok) return access.response;

  const { data } = await access.supabase
    .from("wa_orders")
    .select("*, contact:wa_contacts(*)")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const order = data as WaOrder & { contact: WaContact };

  const templateName = str(body?.template?.name, 512);
  try {
    const db = await serviceDb();
    const creds = await getCredentials(db, access.workspaceId);
    const updated = await sendPaymentLink(
      { db: access.supabase, workspaceId: access.workspaceId, creds },
      db,
      order,
      order.contact,
      templateName ? { name: templateName, params: strList(body?.template?.params, 10) ?? [] } : undefined,
    );
    return NextResponse.json({ order: { ...updated, contact: order.contact } });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) return NextResponse.json({ error: err.message }, { status: 400 });
    return errorResponse(err);
  }
}
