"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Package, Pencil, Plus, Trash2 } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Panel, Switch } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WaProduct } from "@/lib/whatsapp/types";

const TONES = ["cc-sphere-violet", "cc-sphere-mint", "cc-sphere-coral", "cc-sphere-sun", "cc-sphere-sky", "cc-sphere-pink"];
const EMPTY = { id: null as string | null, name: "", price: "", description: "", sku: "", stock: "", image_url: "" };

export function money(amount: number, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function Products({ onChange }: { onChange?: (products: WaProduct[]) => void }) {
  const { id: workspaceId } = useCurrentWorkspace();
  const [products, setProducts] = useState<WaProduct[] | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ products: WaProduct[] }>(`/api/whatsapp/products?workspaceId=${workspaceId}`);
      setProducts(data.products);
      onChange?.(data.products);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load products");
    }
  }, [workspaceId, onChange]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSaving(true);
    const body = JSON.stringify({
      workspaceId,
      name: form.name,
      price: Number(form.price),
      description: form.description,
      sku: form.sku,
      stock: form.stock === "" ? null : Number(form.stock),
      image_url: form.image_url,
    });
    try {
      if (form.id) await waFetch(`/api/whatsapp/products/${form.id}`, { method: "PATCH", body });
      else await waFetch("/api/whatsapp/products", { method: "POST", body });
      toast.success(form.id ? "Product saved" : "Product added");
      setForm(EMPTY);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(p: WaProduct) {
    if (!workspaceId) return;
    try {
      await waFetch(`/api/whatsapp/products/${p.id}`, { method: "PATCH", body: JSON.stringify({ workspaceId, active: !p.active }) });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  async function remove(p: WaProduct) {
    if (!workspaceId || !window.confirm(`Delete "${p.name}"? Past orders keep their copy of it.`)) return;
    try {
      await waFetch(`/api/whatsapp/products/${p.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    }
  }

  return (
    <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <Panel title="Catalogue" description="The products you sell. Orders are priced from here.">
        {products === null ? (
          <p className="py-6 text-sm text-subtle">Loading…</p>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="cc-sphere cc-sphere-sun h-14 w-14" aria-hidden />
            <p className="font-semibold text-ink">No products yet</p>
            <p className="max-w-sm text-sm text-subtle">Add what you sell on the right, then create orders and send payment links on WhatsApp.</p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {products.map((p, i) => (
              <li key={p.id} className={cn("cc-lift flex flex-col gap-3 rounded-2xl border border-line p-4", !p.active && "opacity-60")}>
                <div className="flex items-start gap-3">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image_url} alt="" className="h-14 w-14 flex-none rounded-xl object-cover" />
                  ) : (
                    <span className={cn("cc-sphere flex h-14 w-14 flex-none items-center justify-center", TONES[i % TONES.length])} aria-hidden>
                      <Package className="h-6 w-6 text-white" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{p.name}</p>
                    <p className="font-display text-lg font-extrabold text-violet-dark">{money(Number(p.price), p.currency)}</p>
                    {p.description && <p className="line-clamp-2 text-[13px] text-subtle">{p.description}</p>}
                  </div>
                </div>
                <div className="mt-auto flex items-center gap-1 text-xs text-subtle">
                  {p.sku && <span>SKU {p.sku}</span>}
                  {p.stock !== null && <span>{p.sku ? " · " : ""}{p.stock} in stock</span>}
                  <span className="ml-auto" />
                  <Switch checked={p.active} onChange={() => void toggle(p)} label={p.active ? "On sale" : "Hidden"} className="mr-1 text-xs" />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={`Edit ${p.name}`}
                    onClick={() =>
                      setForm({
                        id: p.id,
                        name: p.name,
                        price: String(p.price),
                        description: p.description,
                        sku: p.sku ?? "",
                        stock: p.stock === null ? "" : String(p.stock),
                        image_url: p.image_url ?? "",
                      })
                    }
                  >
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Delete ${p.name}`} onClick={() => void remove(p)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title={<span className="flex items-center gap-2"><Plus className="h-5 w-5 text-violet" /> {form.id ? "Edit product" : "New product"}</span>}
        className="h-fit"
        actions={form.id ? <Button variant="ghost" size="sm" onClick={() => setForm(EMPTY)}>Cancel</Button> : null}
      >
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="p-name">Name</Label>
            <Input id="p-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Chocolate truffle cake, 1 kg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="p-price">Price (₹)</Label>
              <Input id="p-price" required type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-stock">Stock (optional)</Label>
              <Input id="p-stock" type="number" min={0} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-desc">Description</Label>
            <Textarea id="p-desc" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="p-sku">SKU</Label>
              <Input id="p-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-img">Image link</Label>
              <Input id="p-img" value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="https://…" />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? "Saving…" : form.id ? "Save product" : "Add product"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
