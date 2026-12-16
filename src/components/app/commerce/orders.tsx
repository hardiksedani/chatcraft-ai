"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Copy, Link2, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Panel, Select } from "@/components/app/fields";
import { money } from "@/components/app/commerce/products";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { avatarTone, nameInitials } from "@/lib/avatar";
import { cn, formatRelativeTime } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { OrderStatus, PaymentStatus, WaContact, WaOrder, WaProduct, WaTemplate } from "@/lib/whatsapp/types";

type OrderRow = WaOrder & { contact: Pick<WaContact, "id" | "name" | "phone" | "last_inbound_at"> | null };

const DAY = 24 * 60 * 60 * 1000;
const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "New",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const PAYMENT: Record<PaymentStatus, { label: string; variant: "secondary" | "sky" | "success" | "coral" | "warning" }> = {
  unpaid: { label: "Unpaid", variant: "secondary" },
  link_sent: { label: "Link sent", variant: "sky" },
  paid: { label: "Paid", variant: "success" },
  refunded: { label: "Refunded", variant: "warning" },
  failed: { label: "Failed", variant: "coral" },
};

export function Orders({ razorpayReady }: { razorpayReady: boolean | null }) {
  const { id: workspaceId } = useCurrentWorkspace();
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [products, setProducts] = useState<WaProduct[]>([]);
  const [contacts, setContacts] = useState<WaContact[]>([]);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [draft, setDraft] = useState({ contactId: "", lines: [{ product_id: "", qty: 1 }], notes: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [linkFor, setLinkFor] = useState<{ id: string; template: string; params: string[] } | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ orders: OrderRow[] }>(`/api/whatsapp/orders?workspaceId=${workspaceId}`);
      setOrders(data.orders);
      setNow(Date.now());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load orders");
    }
  }, [workspaceId]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    if (workspaceId) {
      waFetch<{ products: WaProduct[] }>(`/api/whatsapp/products?workspaceId=${workspaceId}`).then((d) => setProducts(d.products)).catch(() => undefined);
      waFetch<{ contacts: WaContact[] }>(`/api/whatsapp/contacts?workspaceId=${workspaceId}`).then((d) => setContacts(d.contacts)).catch(() => undefined);
      waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}&status=approved`).then((d) => setTemplates(d.templates)).catch(() => undefined);
    }
    return () => clearTimeout(t);
  }, [load, workspaceId]);

  const active = products.filter((p) => p.active);
  const draftTotal = draft.lines.reduce((sum, l) => sum + Number(active.find((p) => p.id === l.product_id)?.price ?? 0) * l.qty, 0);

  const kpis = useMemo(() => {
    const all = orders ?? [];
    const paid = all.filter((o) => o.payment_status === "paid");
    return [
      { label: "Paid revenue", value: money(paid.reduce((s, o) => s + Number(o.total), 0)), tone: "bg-mint-soft text-mint-dark" },
      { label: "Orders", value: String(all.length), tone: "bg-violet-soft text-violet-dark" },
      { label: "Awaiting payment", value: String(all.filter((o) => o.payment_status !== "paid" && o.status !== "cancelled").length), tone: "bg-sun-soft text-sun-text" },
      { label: "To ship", value: String(all.filter((o) => o.status === "confirmed").length), tone: "bg-sky-soft text-sky-text" },
    ];
  }, [orders]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setBusy("create");
    try {
      await waFetch("/api/whatsapp/orders", {
        method: "POST",
        body: JSON.stringify({ workspaceId, contactId: draft.contactId, items: draft.lines.filter((l) => l.product_id), notes: draft.notes }),
      });
      toast.success("Order created");
      setDraft({ contactId: "", lines: [{ product_id: "", qty: 1 }], notes: "" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the order");
    } finally {
      setBusy(null);
    }
  }

  async function update(o: OrderRow, patch: Record<string, unknown>) {
    if (!workspaceId) return;
    setBusy(o.id);
    try {
      const d = await waFetch<{ notified: boolean }>(`/api/whatsapp/orders/${o.id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, ...patch }),
      });
      if (patch.notify) toast.success(d.notified ? "Updated and the customer was told" : "Updated. The customer wasn't messaged (24-hour window closed).");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    } finally {
      setBusy(null);
    }
  }

  async function sendLink(o: OrderRow, template?: { name: string; params: string[] }) {
    if (!workspaceId) return;
    setBusy(o.id);
    try {
      await waFetch(`/api/whatsapp/orders/${o.id}/payment-link`, {
        method: "POST",
        body: JSON.stringify({ workspaceId, template }),
      });
      toast.success("Payment link sent on WhatsApp");
      setLinkFor(null);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the link");
    } finally {
      setBusy(null);
    }
  }

  const visible = (orders ?? []).filter((o) => filter === "all" || o.status === filter);

  return (
    <div className="space-y-[18px]">
      <div className="grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-[22px] border border-line bg-white p-5">
            <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", k.tone)}>{k.label}</span>
            <div className="mt-3 font-display text-[28px] font-extrabold tracking-tight text-ink">{k.value}</div>
          </div>
        ))}
      </div>

      {razorpayReady === false && (
        <div className="rounded-2xl border border-sun/40 bg-sun-soft px-4 py-3 text-sm text-sun-text">
          Connect Razorpay on the Payments tab to send payment links. You can still take orders and mark them paid by hand.
        </div>
      )}

      <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          title="Orders"
          actions={
            <Select aria-label="Filter orders" className="h-9 w-auto" value={filter} onChange={(e) => setFilter(e.target.value as OrderStatus | "all")}>
              <option value="all">All orders</option>
              {Object.entries(STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          }
        >
          {orders === null ? (
            <p className="py-6 text-sm text-subtle">Loading…</p>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="cc-sphere cc-sphere-coral flex h-14 w-14 items-center justify-center" aria-hidden>
                <ShoppingBag className="h-6 w-6 text-white" />
              </span>
              <p className="font-semibold text-ink">No orders here yet</p>
              <p className="max-w-sm text-sm text-subtle">Create one on the right when a customer orders in chat, then send them a payment link.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {visible.map((o) => {
                const windowOpen = !!o.contact?.last_inbound_at && now - new Date(o.contact.last_inbound_at).getTime() < DAY;
                return (
                  <li key={o.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className={cn("flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-bold", avatarTone(o.contact_id))}>
                        {nameInitials(o.contact?.name, o.contact?.phone)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">#{o.order_number}</span>
                          <span className="text-sm text-body">{o.contact?.name || `+${o.contact?.phone ?? ""}`}</span>
                          <Badge variant={PAYMENT[o.payment_status].variant}>{PAYMENT[o.payment_status].label}</Badge>
                        </div>
                        <p className="truncate text-[13px] text-subtle">
                          {o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} · {formatRelativeTime(o.created_at)}
                        </p>
                      </div>
                      <span className="font-display text-lg font-extrabold text-ink">{money(Number(o.total), o.currency)}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 pl-[52px]">
                      <Select
                        aria-label={`Status of order ${o.order_number}`}
                        className="h-9 w-auto"
                        value={o.status}
                        disabled={busy === o.id}
                        onChange={(e) => void update(o, { status: e.target.value, notify: true })}
                      >
                        {Object.entries(STATUS_LABEL).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </Select>
                      {o.payment_status !== "paid" && o.status !== "cancelled" && (
                        <>
                          <Button
                            size="sm"
                            disabled={busy === o.id || razorpayReady === false}
                            onClick={() =>
                              windowOpen ? void sendLink(o) : setLinkFor({ id: o.id, template: "", params: ["{{name}}", "{{order}}", "{{amount}}", "{{link}}"] })
                            }
                          >
                            <Link2 className="h-4 w-4" /> {o.payment_link_url ? "Send link again" : "Send payment link"}
                          </Button>
                          <Button size="sm" variant="outline" disabled={busy === o.id} onClick={() => void update(o, { payment_status: "paid" })}>
                            <CheckCircle2 className="h-4 w-4" /> Mark paid
                          </Button>
                        </>
                      )}
                      {o.payment_link_url && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            void navigator.clipboard.writeText(o.payment_link_url!);
                            toast.success("Link copied");
                          }}
                        >
                          <Copy className="h-4 w-4" /> Copy link
                        </Button>
                      )}
                    </div>
                    {linkFor?.id === o.id && (
                      <div className="ml-[52px] mt-3 space-y-2 rounded-2xl border border-line bg-[#FBFAFF] p-3">
                        <p className="text-[13px] text-body">
                          The 24-hour window is closed, so the link has to go in an approved template. Variables can use {"{{link}}"},{" "}
                          {"{{amount}}"}, {"{{order}}"} and {"{{name}}"}.
                        </p>
                        <Select aria-label="Template" value={linkFor.template} onChange={(e) => setLinkFor({ ...linkFor, template: e.target.value })}>
                          <option value="">Pick a template</option>
                          {templates.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name} ({t.param_count} variables)
                            </option>
                          ))}
                        </Select>
                        {Array.from({ length: templates.find((t) => t.name === linkFor.template)?.param_count ?? 0 }, (_, i) => (
                          <Input
                            key={i}
                            aria-label={`Variable ${i + 1}`}
                            value={linkFor.params[i] ?? ""}
                            onChange={(e) => {
                              const params = [...linkFor.params];
                              params[i] = e.target.value;
                              setLinkFor({ ...linkFor, params });
                            }}
                          />
                        ))}
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={!linkFor.template || busy === o.id}
                            onClick={() => {
                              const count = templates.find((t) => t.name === linkFor.template)?.param_count ?? 0;
                              void sendLink(o, { name: linkFor.template, params: linkFor.params.slice(0, count) });
                            }}
                          >
                            Send
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setLinkFor(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Plus className="h-5 w-5 text-violet" /> New order</span>} className="h-fit">
          <form onSubmit={create} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="o-contact">Customer</Label>
              <Select id="o-contact" required value={draft.contactId} onChange={(e) => setDraft({ ...draft, contactId: e.target.value })}>
                <option value="">Pick a contact</option>
                {contacts
                  .filter((c) => c.status !== "blocked")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name ? `${c.name} (+${c.phone})` : `+${c.phone}`}
                    </option>
                  ))}
              </Select>
            </div>
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-sm font-medium text-ink">Items</legend>
              {draft.lines.map((line, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select
                    aria-label={`Item ${i + 1}`}
                    value={line.product_id}
                    onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, product_id: e.target.value } : l)) })}
                  >
                    <option value="">{active.length ? "Pick a product" : "Add products first"}</option>
                    {active.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {money(Number(p.price), p.currency)}
                      </option>
                    ))}
                  </Select>
                  <div className="flex flex-none items-center rounded-xl border border-input">
                    <button
                      type="button"
                      aria-label="Less"
                      className="px-2 py-2 text-subtle hover:text-ink"
                      onClick={() => setDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, qty: Math.max(1, l.qty - 1) } : l)) })}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{line.qty}</span>
                    <button
                      type="button"
                      aria-label="More"
                      className="px-2 py-2 text-subtle hover:text-ink"
                      onClick={() => setDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l)) })}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {draft.lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 flex-none"
                      aria-label={`Remove item ${i + 1}`}
                      onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { product_id: "", qty: 1 }] })}>
                <Plus className="h-4 w-4" /> Add item
              </Button>
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="o-notes">Notes</Label>
              <Input id="o-notes" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Write “Happy Birthday Riya”" />
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-background px-4 py-3">
              <span className="text-sm text-body">Total</span>
              <span className="font-display text-xl font-extrabold text-ink">{money(draftTotal)}</span>
            </div>
            <Button type="submit" className="w-full" disabled={busy === "create" || !draft.contactId || !draft.lines.some((l) => l.product_id)}>
              {busy === "create" ? "Creating…" : "Create order"}
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
