import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { readJson, str, workspaceIdFrom } from "@/lib/whatsapp/http";
import { priceItems } from "@/lib/whatsapp/orders";

export const dynamic = "force-dynamic";

const STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];

export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const status = new URL(request.url).searchParams.get("status");
  let query = access.supabase
    .from("wa_orders")
    .select("*, contact:wa_contacts(id,name,phone,last_inbound_at)")
    .eq("workspace_id", access.workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (status && STATUSES.includes(status)) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders: data ?? [] });
}

/** { workspaceId, contactId, items: [{ product_id, qty }], notes? } */
export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const contactId = str(body?.contactId, 64);
  if (!contactId) return NextResponse.json({ error: "Pick a customer" }, { status: 400 });
  const { data: contact } = await access.supabase
    .from("wa_contacts")
    .select("id")
    .eq("workspace_id", access.workspaceId)
    .eq("id", contactId)
    .maybeSingle();
  if (!contact) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const wanted = Array.isArray(body?.items)
    ? (body.items as { product_id?: unknown; qty?: unknown }[]).map((i) => ({ product_id: String(i?.product_id ?? ""), qty: Number(i?.qty) }))
    : [];
  const priced = await priceItems(access.supabase, access.workspaceId, wanted);
  if (typeof priced === "string") return NextResponse.json({ error: priced }, { status: 400 });

  const { data, error } = await access.supabase
    .from("wa_orders")
    .insert({
      workspace_id: access.workspaceId,
      contact_id: contactId,
      items: priced.items,
      total: priced.total,
      currency: priced.currency,
      notes: str(body?.notes, 2000) ?? "",
      created_by: access.userId,
    })
    .select("*, contact:wa_contacts(id,name,phone,last_inbound_at)")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ order: data }, { status: 201 });
}
