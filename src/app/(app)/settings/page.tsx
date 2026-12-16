"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, KeyRound, Link2, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { formatRelativeTime, parseListInput } from "@/lib/utils";
import type { WhatsAppAccountSummary } from "@/lib/whatsapp/account";
import type { WaApiKey, WaSettings } from "@/lib/whatsapp/types";

interface AccountResponse {
  account: WhatsAppAccountSummary;
  settings: WaSettings;
  webhook: { url: string; verifyTokenConfigured: boolean; appSecretConfigured: boolean };
}

function copy(text: string) {
  void navigator.clipboard.writeText(text).then(() => toast.success("Copied"));
}

export default function WhatsAppSettingsPage() {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const [info, setInfo] = useState<AccountResponse | null>(null);
  const [keys, setKeys] = useState<WaApiKey[]>([]);
  const [manual, setManual] = useState({ phoneNumberId: "", accessToken: "", businessAccountId: "" });
  const [optOut, setOptOut] = useState({ keywords: "", reply: "" });
  const [newKeyName, setNewKeyName] = useState("n8n");
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId || role === "agent") return;
    try {
      const [a, k] = await Promise.all([
        waFetch<AccountResponse>(`/api/whatsapp/account?workspaceId=${workspaceId}`),
        waFetch<{ keys: WaApiKey[] }>(`/api/whatsapp/api-keys?workspaceId=${workspaceId}`),
      ]);
      setInfo(a);
      setKeys(k.keys);
      setOptOut({ keywords: a.settings.opt_out_keywords.join(", "), reply: a.settings.opt_out_reply });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load settings");
    }
  }, [workspaceId, role]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function connectManually(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setBusy(true);
    try {
      await waFetch("/api/whatsapp/account", { method: "POST", body: JSON.stringify({ workspaceId, ...manual }) });
      setManual({ phoneNumberId: "", accessToken: "", businessAccountId: "" });
      toast.success("WhatsApp connected");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!workspaceId || !window.confirm("Disconnect this WhatsApp number? Automations stop until you reconnect.")) return;
    try {
      await waFetch(`/api/whatsapp/account?workspaceId=${workspaceId}`, { method: "DELETE" });
      toast.success("Disconnected");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disconnect");
    }
  }

  async function saveOptOut(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    try {
      await waFetch("/api/whatsapp/settings", {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, opt_out_keywords: parseListInput(optOut.keywords), opt_out_reply: optOut.reply }),
      });
      toast.success("Saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    }
  }

  async function createKey() {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ key: WaApiKey; secret: string }>("/api/whatsapp/api-keys", {
        method: "POST",
        body: JSON.stringify({ workspaceId, name: newKeyName }),
      });
      setNewSecret(data.secret);
      setKeys((prev) => [data.key, ...prev]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create key");
    }
  }

  async function revokeKey(key: WaApiKey) {
    if (!workspaceId || !window.confirm(`Revoke "${key.name}"? Anything using it stops working.`)) return;
    try {
      await waFetch(`/api/whatsapp/api-keys/${key.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke key");
    }
  }

  const account = info?.account;
  const isAdmin = role !== "agent";

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Settings" description="Connect your WhatsApp number and let other tools send through it" />
        <p className="text-sm text-muted-foreground">Only workspace owners and admins can change these settings.</p>
      </>
    );
  }
  const appUrl = info?.webhook.url.replace(/\/api\/whatsapp\/webhook$/, "") ?? "";

  return (
    <>
      <PageHeader title="Settings" description="Connect your WhatsApp number and let other tools send through it" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Link2 className="h-5 w-5" /> WhatsApp number</CardTitle>
            <CardDescription>ChatCraft AI uses the official WhatsApp Cloud API with your own number.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {account?.connected ? (
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <Badge variant="success">Connected</Badge>
                  <span className="font-medium">{account.phoneNumber}</span>
                  <span className="text-muted-foreground">{account.displayName}</span>
                </div>
                <p className="text-muted-foreground">
                  Phone number ID {account.phoneNumberId} ·{" "}
                  {account.connectionType === "manual" ? "connected with a system-user token" : "connected with Meta login"}
                </p>
                {account.tokenExpiresAt && (
                  <p className="text-amber-600">
                    The Meta login token expires {new Date(account.tokenExpiresAt).toLocaleDateString()}. A permanent
                    system-user token avoids this.
                  </p>
                )}
                <Button variant="outline" size="sm" onClick={() => void disconnect()}>Disconnect</Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Not connected. Paste the phone number ID and a permanent system-user token from Meta Business
                Settings below. One-click Meta signup is coming later.
              </p>
            )}

            <form onSubmit={connectManually} className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">Connect with a system-user token</p>
              <div className="space-y-1">
                <Label htmlFor="pnid">Phone number ID</Label>
                <Input id="pnid" required inputMode="numeric" value={manual.phoneNumberId} onChange={(e) => setManual({ ...manual, phoneNumberId: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="token">Access token</Label>
                <Input id="token" required type="password" autoComplete="off" value={manual.accessToken} onChange={(e) => setManual({ ...manual, accessToken: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="waba">WhatsApp Business Account ID (optional)</Label>
                <Input id="waba" value={manual.businessAccountId} onChange={(e) => setManual({ ...manual, businessAccountId: e.target.value })} />
              </div>
              <Button type="submit" disabled={busy}>Check and connect</Button>
              <p className="text-xs text-muted-foreground">The token is checked with Meta, then stored encrypted. It is never shown again.</p>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Webhook</CardTitle>
            <CardDescription>Paste this into your Meta app under WhatsApp, Configuration, and subscribe to the messages field.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex gap-2">
              <Input readOnly value={info?.webhook.url ?? ""} />
              <Button variant="outline" size="icon" onClick={() => info && copy(info.webhook.url)} aria-label="Copy webhook URL">
                <Copy />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={info?.webhook.verifyTokenConfigured ? "success" : "warning"}>
                Verify token {info?.webhook.verifyTokenConfigured ? "set" : "missing: set WHATSAPP_VERIFY_TOKEN"}
              </Badge>
              <Badge variant={info?.webhook.appSecretConfigured ? "success" : "warning"}>
                Signature check {info?.webhook.appSecretConfigured ? "on" : "off: set META_APP_SECRET"}
              </Badge>
            </div>

            <form onSubmit={saveOptOut} className="space-y-3 border-t pt-4">
              <p className="font-medium">Opt-out</p>
              <div className="space-y-1">
                <Label htmlFor="optout">Keywords that unsubscribe a contact</Label>
                <Input id="optout" value={optOut.keywords} onChange={(e) => setOptOut({ ...optOut, keywords: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="optout-reply">Confirmation sent back</Label>
                <Textarea id="optout-reply" rows={2} value={optOut.reply} onChange={(e) => setOptOut({ ...optOut, reply: e.target.value })} />
              </div>
              <Button type="submit" variant="outline">Save opt-out settings</Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" /> API keys</CardTitle>
            <CardDescription>
              Let n8n or your own server send WhatsApp messages through ChatCraft AI, so every message shows in the inbox.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex max-w-md gap-2">
              <Input value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="Key name" />
              <Button onClick={() => void createKey()}>Create key</Button>
            </div>
            {newSecret && (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                <p className="font-medium">Copy this key now. It will not be shown again.</p>
                <div className="flex gap-2">
                  <Input readOnly value={newSecret} className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => copy(newSecret)} aria-label="Copy key"><Copy /></Button>
                </div>
                <pre className="overflow-x-auto rounded bg-muted p-2 text-xs">{`POST ${appUrl}/api/whatsapp/messages
Authorization: Bearer <key>
{"phone": "919812345678", "text": "Hello"}`}</pre>
              </div>
            )}
            {keys.length > 0 && (
              <table className="w-full">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 font-medium">Name</th>
                    <th className="py-2 font-medium">Key</th>
                    <th className="py-2 font-medium">Last used</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id} className="border-t">
                      <td className="py-2">{k.name}</td>
                      <td className="py-2 font-mono text-xs">{k.key_prefix}…</td>
                      <td className="py-2 text-muted-foreground">{k.last_used_at ? formatRelativeTime(k.last_used_at) : "Never"}</td>
                      <td className="py-2 text-right">
                        {k.revoked_at ? (
                          <Badge variant="secondary">Revoked</Badge>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => void revokeKey(k)}>Revoke</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
