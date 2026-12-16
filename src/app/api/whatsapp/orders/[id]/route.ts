import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { errorResponse, readJson, str } from "@/lib/whatsapp/http";
import { notifyOrder } from "@/lib/whatsapp/orders";
import type { OrderStatus, WaContact, WaOrder } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

const STATUSES: OrderStatus[] = ["pending", "confirmed", "shipped", "delivered", "cancelled"];

/** { status?, payment_status: "paid" (marked by hand)?, notes?, notify? } */
export async function PATCH(request: Request, ctx: RouteContext<"/api/whatsapp/orders/[id]">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const status = STATUSES.find((s) => s === body?.status);
  if (status) patch.status = status;
  if (body?.payment_status === "paid") Object.assign(patch, { payment_status: "paid", paid_at: new Date().toISOString() });
  if (body && "notes" in body) patch.notes = str(body.notes, 2000) ?? "";

  const { data, error } = await access.supabase
    .from("wa_orders")
    .update(patch)
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .select("*, contact:wa_contacts(*)")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  let notified = false;
  if (body?.notify === true && status) {
    try {
      const creds = await getCredentials(await serviceDb(), access.workspaceId);
      const order = data as WaOrder & { contact: WaContact };
      notified = await notifyOrder({ db: access.supabase, workspaceId: access.workspaceId, creds }, order, order.contact, status);
    } catch (err) {
      return errorResponse(err);
    }
  }
  return NextResponse.json({ order: data, notified });
}
