import { after } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { serviceDb } from "@/lib/whatsapp/auth";
import { notifyOrder } from "@/lib/whatsapp/orders";
import { getPaymentAccount, verifyRazorpaySignature } from "@/lib/whatsapp/payments";
import type { WaContact, WaOrder } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

interface RazorpayEvent {
  event?: string;
  payload?: {
    payment_link?: { entity?: { id?: string; status?: string } };
    payment?: { entity?: { id?: string } };
  };
}

/**
 * Razorpay webhook for one workspace. In Razorpay → Webhooks, use this URL,
 * the same secret saved in ChatCraft, and the payment_link.paid event.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/payments/razorpay/[workspaceId]">) {
  const { workspaceId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) return new Response("Not found", { status: 404 });
  const db = await serviceDb();
  const account = await getPaymentAccount(db, workspaceId);
  if (!account) return new Response("Not configured", { status: 404 });

  const raw = await request.text();
  if (!verifyRazorpaySignature(raw, request.headers.get("x-razorpay-signature"), account.webhookSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }
  let event: RazorpayEvent;
  try {
    event = JSON.parse(raw) as RazorpayEvent;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const linkId = event.payload?.payment_link?.entity?.id;
  if (event.event !== "payment_link.paid" || !linkId) return new Response("Ignored", { status: 200 });

  // Mark paid only once, even when Razorpay retries.
  const { data } = await db
    .from("wa_orders")
    .update({
      payment_status: "paid",
      paid_at: new Date().toISOString(),
      payment_id: event.payload?.payment?.entity?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .eq("payment_link_id", linkId)
    .neq("payment_status", "paid")
    .select("*, contact:wa_contacts(*)")
    .maybeSingle();

  const order = data as (WaOrder & { contact: WaContact | null }) | null;
  if (order) {
    if (order.status === "pending") {
      await db.from("wa_orders").update({ status: "confirmed" }).eq("id", order.id);
      order.status = "confirmed";
    }
    after(async () => {
      if (!order.contact) return;
      const creds = await getCredentials(db, workspaceId);
      await notifyOrder({ db, workspaceId, creds }, order, order.contact, "paid").catch((err) =>
        console.error("[chatcraft] payment notice failed", err),
      );
    });
  }
  return new Response("OK", { status: 200 });
}
