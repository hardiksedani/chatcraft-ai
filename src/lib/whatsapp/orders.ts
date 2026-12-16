/**
 * Orders: pricing from the catalogue, payment links on WhatsApp, and updates
 * to the customer when an order is paid, shipped or delivered.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { insideSessionWindow, personalize, sendOutbound, type Ctx, type OutboundContent } from "./engine";
import { createPaymentLink, getPaymentAccount } from "./payments";
import type { OrderItem, OrderStatus, WaContact, WaOrder, WaProduct } from "./types";

export function formatMoney(amount: number, currency = "INR"): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** Price the items from the catalogue; the client never sets prices. */
export async function priceItems(
  db: SupabaseClient,
  workspaceId: string,
  wanted: { product_id: string; qty: number }[],
): Promise<{ items: OrderItem[]; total: number; currency: string } | string> {
  const lines = wanted.filter((w) => w.product_id && Number.isFinite(w.qty) && w.qty > 0);
  if (!lines.length) return "Add at least one product";
  if (lines.length > 50) return "An order can have up to 50 lines";
  const { data } = await db
    .from("wa_products")
    .select("*")
    .eq("workspace_id", workspaceId)
    .in("id", lines.map((l) => l.product_id));
  const products = new Map(((data as WaProduct[] | null) ?? []).map((p) => [p.id, p]));
  const items: OrderItem[] = [];
  let currency = "INR";
  for (const line of lines) {
    const p = products.get(line.product_id);
    if (!p || !p.active) return "One of the products is no longer available";
    currency = p.currency;
    items.push({ product_id: p.id, name: p.name, price: Number(p.price), qty: Math.min(Math.round(line.qty), 999) });
  }
  const total = Math.round(items.reduce((sum, i) => sum + i.price * i.qty, 0) * 100) / 100;
  return { items, total, currency };
}

export function orderSummary(order: Pick<WaOrder, "order_number" | "items" | "total" | "currency">): string {
  const lines = order.items.map((i) => `• ${i.qty} × ${i.name}: ${formatMoney(i.price * i.qty, order.currency)}`);
  return [`Order #${order.order_number}`, ...lines, `Total: ${formatMoney(order.total, order.currency)}`].join("\n");
}

function fillOrder(text: string, order: WaOrder, contact: WaContact, link: string): string {
  return personalize(
    text
      .replace(/\{\{\s*link\s*\}\}/g, link)
      .replace(/\{\{\s*amount\s*\}\}/g, formatMoney(order.total, order.currency))
      .replace(/\{\{\s*order\s*\}\}/g, `#${order.order_number}`),
    contact,
  );
}

/**
 * Create the Razorpay link (once) and send it to the customer. Inside the
 * 24-hour window it goes as text; outside it a template is required, whose
 * variables can use {{link}}, {{amount}}, {{order}} and {{name}}.
 */
export async function sendPaymentLink(
  ctx: Ctx,
  serviceDb: SupabaseClient,
  order: WaOrder,
  contact: WaContact,
  template?: { name: string; params: string[] },
): Promise<WaOrder> {
  if (order.payment_status === "paid") throw new Error("This order is already paid");
  if (order.status === "cancelled") throw new Error("This order is cancelled");
  let linkId = order.payment_link_id;
  let url = order.payment_link_url;
  if (!url) {
    const account = await getPaymentAccount(serviceDb, ctx.workspaceId);
    if (!account) throw new Error("Connect Razorpay in Orders → Payments first");
    const link = await createPaymentLink(account, {
      amount: order.total,
      currency: order.currency,
      description: `Order #${order.order_number}`,
      referenceId: `cc-${order.id.slice(0, 8)}-${order.order_number}`,
      customer: { name: contact.name, phone: contact.phone },
      workspaceId: ctx.workspaceId,
      orderId: order.id,
    });
    linkId = link.id;
    url = link.url;
  }

  let content: OutboundContent;
  if (insideSessionWindow(contact) && !template) {
    content = {
      type: "text",
      text: `${orderSummary(order)}\n\nPay securely here: ${url}`,
    };
  } else {
    if (!template?.name) throw new Error("The 24-hour window is closed. Pick a template that carries the payment link.");
    content = { type: "template", name: template.name, params: template.params.map((p) => fillOrder(p, order, contact, url!)) };
  }
  const message = await sendOutbound(ctx, contact, content, "manual");
  if (message.status === "failed") throw new Error(message.error ?? "WhatsApp could not send the link");

  const { data, error } = await ctx.db
    .from("wa_orders")
    .update({ payment_link_id: linkId, payment_link_url: url, payment_status: "link_sent", updated_at: new Date().toISOString() })
    .eq("id", order.id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as WaOrder;
}

const STATUS_TEXT: Partial<Record<OrderStatus | "paid", string>> = {
  paid: "Payment received for order {{order}} ({{amount}}). Thank you!",
  confirmed: "Your order {{order}} is confirmed. We'll let you know when it's on the way.",
  shipped: "Good news: your order {{order}} is on its way!",
  delivered: "Your order {{order}} has been delivered. Enjoy, and thank you for ordering!",
  cancelled: "Your order {{order}} has been cancelled. Reply here if you have any questions.",
};

/** Tell the customer about an order update. Only inside the 24-hour window; returns false otherwise. */
export async function notifyOrder(ctx: Ctx, order: WaOrder, contact: WaContact, event: OrderStatus | "paid"): Promise<boolean> {
  const text = STATUS_TEXT[event];
  if (!text || !ctx.creds || !insideSessionWindow(contact) || contact.opted_out) return false;
  const message = await sendOutbound(ctx, contact, { type: "text", text: fillOrder(text, order, contact, order.payment_link_url ?? "") }, "automation");
  return message.status !== "failed";
}
