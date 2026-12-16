"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { formatRelativeTime, parseListInput } from "@/lib/utils";
import type { WaContact } from "@/lib/whatsapp/types";

const STATUSES: WaContact["status"][] = ["lead", "active", "customer", "blocked"];

export default function WhatsAppContactsPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [contacts, setContacts] = useState<WaContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", tags: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const q = search.trim() ? `&q=${encodeURIComponent(search.trim())}` : "";
      const data = await waFetch<{ contacts: WaContact[] }>(`/api/whatsapp/contacts?workspaceId=${workspaceId}${q}`);
      setContacts(data.contacts);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load contacts");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, search]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSaving(true);
    try {
      await waFetch("/api/whatsapp/contacts", {
        method: "POST",
        body: JSON.stringify({ workspaceId, name: form.name, phone: form.phone, tags: parseListInput(form.tags) }),
      });
      setForm({ name: "", phone: "", tags: "" });
      toast.success("Contact added");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add contact");
    } finally {
      setSaving(false);
    }
  }

  async function update(contact: WaContact, patch: Partial<WaContact>) {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ contact: WaContact }>(`/api/whatsapp/contacts/${contact.id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, ...patch }),
      });
      setContacts((prev) => prev.map((c) => (c.id === contact.id ? data.contact : c)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update contact");
    }
  }

  async function remove(contact: WaContact) {
    if (!workspaceId) return;
    if (!window.confirm(`Delete ${contact.name || contact.phone} and their chat history?`)) return;
    try {
      await waFetch(`/api/whatsapp/contacts/${contact.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      setContacts((prev) => prev.filter((c) => c.id !== contact.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete contact");
    }
  }

  return (
    <>
      <PageHeader title="Contacts" description="Everyone who has messaged you, or whom you can message" />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
            <div>
              <CardTitle>Contacts</CardTitle>
              <CardDescription>{contacts.length} shown</CardDescription>
            </div>
            <Input className="max-w-xs" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" />
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contacts yet. They are added automatically when someone messages your number.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Number</th>
                    <th className="py-2 pr-4 font-medium">Tags</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 pr-4 font-medium">Last message</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="py-2 pr-4">
                        {c.name || "—"}
                        {c.opted_out && <Badge variant="warning" className="ml-2">Opted out</Badge>}
                      </td>
                      <td className="py-2 pr-4 font-mono text-xs">+{c.phone}</td>
                      <td className="py-2 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {c.tags.map((t) => (
                            <Badge key={t} variant="secondary">{t}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 pr-4">
                        <select
                          className="rounded-xl border border-input bg-card px-2 py-1"
                          value={c.status}
                          onChange={(e) => void update(c, { status: e.target.value as WaContact["status"] })}
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-4 text-muted-foreground">
                        {c.last_inbound_at ? formatRelativeTime(c.last_inbound_at) : "Never"}
                      </td>
                      <td className="py-2 text-right">
                        <Button variant="ghost" size="icon" onClick={() => void remove(c)} aria-label="Delete contact">
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> Add contact</CardTitle>
            <CardDescription>Use the full number with country code, for example 919812345678.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={add} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="name">Name</Label>
                <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="phone">WhatsApp number</Label>
                <Input id="phone" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tags">Tags (comma separated)</Label>
                <Input id="tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
              </div>
              <Button type="submit" className="w-full" disabled={saving}>Add contact</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
