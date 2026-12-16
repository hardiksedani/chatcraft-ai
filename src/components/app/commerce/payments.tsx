"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, CreditCard, ShieldCheck } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Panel } from "@/components/app/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { waFetch } from "@/lib/whatsapp/client-fetch";

interface Summary {
  razorpay: { connected: boolean; keyId: string | null; mode: "live" | "test" | null; updatedAt: string | null };
  webhookUrl: string;
}

export function Payments({ onConnected }: { onConnected?: (connected: boolean) => void }) {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [form, setForm] = useState({ keyId: "", keySecret: "", webhookSecret: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!workspaceId) return;
    waFetch<Summary>(`/api/whatsapp/payments?workspaceId=${workspaceId}`)
      .then((d) => {
        setSummary(d);
        onConnected?.(d.razorpay.connected);
      })
      .catch(() => undefined);
  }, [workspaceId, onConnected]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const d = await waFetch<Summary>("/api/whatsapp/payments", { method: "PUT", body: JSON.stringify({ workspaceId, ...form }) });
      setSummary(d);
      onConnected?.(true);
      setForm({ keyId: "", keySecret: "", webhookSecret: "" });
      toast.success("Razorpay connected");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not connect Razorpay");
    } finally {
      setSaving(false);
    }
  }

  const steps = [
    "In the Razorpay Dashboard, open Account & Settings → API Keys and generate a key. Copy the key ID and secret.",
    "Open Account & Settings → Webhooks → Add new webhook. Paste the URL below, make up a secret, and tick the payment_link.paid event.",
    "Paste the key ID, key secret and the same webhook secret here.",
  ];

  return (
    <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_400px]">
      <Panel
        title={<span className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-violet" /> Razorpay</span>}
        description="Payments go straight to your own Razorpay account. ChatCraft creates the link, sends it on WhatsApp, and marks the order paid when Razorpay says so."
      >
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl bg-background p-4">
          {summary?.razorpay.connected ? (
            <>
              <ShieldCheck className="h-5 w-5 text-mint-dark" aria-hidden />
              <span className="font-semibold text-ink">Connected</span>
              <Badge variant={summary.razorpay.mode === "live" ? "success" : "warning"}>{summary.razorpay.mode === "live" ? "Live mode" : "Test mode"}</Badge>
              <span className="text-sm text-subtle">{summary.razorpay.keyId}</span>
            </>
          ) : (
            <span className="text-sm text-body">Not connected yet. Follow the three steps below.</span>
          )}
        </div>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-sm text-body">
              <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-violet text-xs font-bold text-white">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <div className="mt-5 space-y-1.5">
          <Label>Webhook URL</Label>
          <div className="flex gap-2">
            <Input readOnly value={summary?.webhookUrl ?? ""} className="font-mono text-[13px]" />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(summary?.webhookUrl ?? "");
                toast.success("Copied");
              }}
            >
              <Copy className="h-4 w-4" /> Copy
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title={summary?.razorpay.connected ? "Replace keys" : "Connect Razorpay"} className="h-fit">
        {role === "agent" ? (
          <p className="text-sm text-subtle">Only workspace owners and admins can change payment keys.</p>
        ) : (
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="rz-id">Key ID</Label>
              <Input id="rz-id" required value={form.keyId} onChange={(e) => setForm({ ...form, keyId: e.target.value.trim() })} placeholder="rzp_live_…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rz-secret">Key secret</Label>
              <Input id="rz-secret" required type="password" autoComplete="off" value={form.keySecret} onChange={(e) => setForm({ ...form, keySecret: e.target.value.trim() })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rz-wh">Webhook secret</Label>
              <Input id="rz-wh" required type="password" autoComplete="off" value={form.webhookSecret} onChange={(e) => setForm({ ...form, webhookSecret: e.target.value.trim() })} />
            </div>
            <p className="text-xs text-subtle">Secrets are checked with Razorpay, then stored encrypted. They are never shown again.</p>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Checking…" : "Save and connect"}
            </Button>
          </form>
        )}
      </Panel>
    </div>
  );
}
