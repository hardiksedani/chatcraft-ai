"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatRelativeTime } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WaTemplate } from "@/lib/whatsapp/types";

const STATUS_VARIANT: Record<WaTemplate["status"], "success" | "warning" | "destructive" | "secondary"> = {
  approved: "success",
  pending: "warning",
  rejected: "destructive",
  paused: "secondary",
  disabled: "secondary",
};

export default function TemplatesPage() {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const isAdmin = role !== "agent";
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [needsWaba, setNeedsWaba] = useState(false);
  const [wabaId, setWabaId] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}`);
      setTemplates(data.templates);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load templates");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function sync() {
    setSyncing(true);
    try {
      const data = await waFetch<{ synced: number }>("/api/whatsapp/templates/sync", {
        method: "POST",
        body: JSON.stringify({ workspaceId }),
      });
      toast.success(`Synced ${data.synced} templates from Meta`);
      setNeedsWaba(false);
      void load();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sync failed";
      if (message.includes("Business Account ID")) setNeedsWaba(true);
      toast.error(message);
    } finally {
      setSyncing(false);
    }
  }

  async function saveWaba(e: React.FormEvent) {
    e.preventDefault();
    try {
      await waFetch("/api/whatsapp/account", {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, businessAccountId: wabaId }),
      });
      setNeedsWaba(false);
      void sync();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    }
  }

  const lastSync = templates.map((t) => t.synced_at).filter(Boolean).sort().at(-1);

  return (
    <>
      <PageHeader
        title="Templates"
        description="Messages approved by Meta. Use them to start a chat or reply after the 24-hour window."
        actions={
          isAdmin && (
            <Button onClick={() => void sync()} disabled={syncing}>
              <RefreshCw className={syncing ? "animate-spin" : ""} /> {syncing ? "Syncing…" : "Sync from Meta"}
            </Button>
          )
        }
      />

      {needsWaba && (
        <Card className="mb-4 border-amber-500/40 bg-amber-500/5">
          <CardContent className="pt-6">
            <form onSubmit={saveWaba} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="text-sm">Templates live on your WhatsApp Business Account. Enter its ID from WhatsApp Manager:</span>
              <Input className="sm:max-w-xs" required inputMode="numeric" value={wabaId} onChange={(e) => setWabaId(e.target.value)} placeholder="WhatsApp Business Account ID" />
              <Button type="submit">Save and sync</Button>
            </form>
          </CardContent>
        </Card>
      )}

      <p className="mb-4 text-sm text-muted-foreground">
        Create or edit templates in Meta&apos;s WhatsApp Manager, then sync here. {lastSync && `Last synced ${formatRelativeTime(lastSync)}.`}
      </p>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : templates.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No templates yet. {isAdmin ? "Select Sync from Meta to bring them in." : "Ask an admin to sync them from Meta."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <Card key={t.id}>
              <CardContent className="space-y-2 pt-6">
                <div className="flex items-start justify-between gap-2">
                  <p className="break-all font-mono text-sm font-medium">{t.name}</p>
                  <Badge variant={STATUS_VARIANT[t.status]}>{t.status}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t.category} · {t.language}
                  {t.param_count > 0 && ` · ${t.param_count} variable${t.param_count === 1 ? "" : "s"}`}
                </p>
                <p className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">{t.body || "(no body text)"}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
