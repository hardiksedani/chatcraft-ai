"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Megaphone, Pause, Play, Send, Trash2, Users, X } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Panel, Select } from "@/components/app/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatRelativeTime, parseListInput } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { fullNumber, percent } from "@/lib/whatsapp/analytics";
import type { CampaignStatus, WaCampaign, WaCampaignStats, WaTemplate } from "@/lib/whatsapp/types";

type CampaignRow = WaCampaign & { stats: WaCampaignStats };

const STATUS: Record<CampaignStatus, { label: string; variant: "violet" | "success" | "warning" | "secondary" | "coral" | "sky" }> = {
  draft: { label: "Draft", variant: "secondary" },
  scheduled: { label: "Scheduled", variant: "sky" },
  sending: { label: "Sending", variant: "violet" },
  paused: { label: "Paused", variant: "warning" },
  completed: { label: "Sent", variant: "success" },
  cancelled: { label: "Cancelled", variant: "coral" },
};

const EMPTY = {
  name: "",
  template: "",
  params: [] as string[],
  tags: "",
  match: "any" as "any" | "all",
  rate: 60,
  when: "now" as "now" | "later" | "draft",
  at: "",
};

export function Broadcasts({ schedulerReady }: { schedulerReady: boolean | null }) {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const canSend = role !== "agent";
  const [campaigns, setCampaigns] = useState<CampaignRow[] | null>(null);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [audience, setAudience] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ campaigns: CampaignRow[] }>(`/api/whatsapp/campaigns?workspaceId=${workspaceId}`);
      setCampaigns(data.campaigns);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load campaigns");
    }
  }, [workspaceId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    if (!workspaceId) return () => clearTimeout(timer);
    waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}&status=approved`)
      .then((d) => setTemplates(d.templates))
      .catch(() => undefined);
    return () => clearTimeout(timer);
  }, [load, workspaceId]);

  // Refresh while something is going out.
  const live = campaigns?.some((c) => c.status === "sending" || c.status === "scheduled");
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => void load(), 10_000);
    return () => clearInterval(timer);
  }, [live, load]);

  // Live audience size for the tag filter.
  const tagKey = parseListInput(form.tags).map((t) => t.toLowerCase()).join(",");
  useEffect(() => {
    if (!workspaceId) return;
    const timer = setTimeout(() => {
      waFetch<{ count: number }>(
        `/api/whatsapp/campaigns/audience?workspaceId=${workspaceId}&tags=${encodeURIComponent(tagKey)}&match=${form.match}`,
      )
        .then((d) => setAudience(d.count))
        .catch(() => setAudience(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [workspaceId, tagKey, form.match]);

  const template = templates.find((t) => t.name === form.template);
  const paramCount = template?.param_count ?? 0;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setBusy(true);
    try {
      const { campaign } = await waFetch<{ campaign: WaCampaign }>("/api/whatsapp/campaigns", {
        method: "POST",
        body: JSON.stringify({
          workspaceId,
          name: form.name,
          template_name: form.template,
          template_language: template?.language,
          params: form.params.slice(0, paramCount),
          audience: { tags: parseListInput(form.tags), match: form.match },
          rate_per_minute: form.rate,
        }),
      });
      if (form.when === "now") {
        const res = await waFetch<{ recipients: number }>(`/api/whatsapp/campaigns/${campaign.id}`, {
          method: "PATCH",
          body: JSON.stringify({ workspaceId, action: "send" }),
        });
        toast.success(`Sending to ${fullNumber.format(res.recipients)} contacts`);
      } else if (form.when === "later") {
        await waFetch(`/api/whatsapp/campaigns/${campaign.id}`, {
          method: "PATCH",
          body: JSON.stringify({ workspaceId, action: "schedule", scheduled_at: new Date(form.at).toISOString() }),
        });
        toast.success("Campaign scheduled");
      } else {
        toast.success("Draft saved");
      }
      setForm(EMPTY);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the campaign");
      void load();
    } finally {
      setBusy(false);
    }
  }

  async function act(c: CampaignRow, action: "send" | "pause" | "resume" | "cancel") {
    if (!workspaceId) return;
    if (action === "cancel" && !window.confirm(`Cancel "${c.name}"? Messages not sent yet will be skipped.`)) return;
    if (action === "send" && !window.confirm(`Send "${c.name}" now?`)) return;
    try {
      await waFetch(`/api/whatsapp/campaigns/${c.id}`, { method: "PATCH", body: JSON.stringify({ workspaceId, action }) });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the campaign");
    }
  }

  async function remove(c: CampaignRow) {
    if (!workspaceId || !window.confirm(`Delete "${c.name}"? Its numbers will be gone too.`)) return;
    try {
      await waFetch(`/api/whatsapp/campaigns/${c.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      setCampaigns((prev) => prev?.filter((x) => x.id !== c.id) ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    }
  }

  const totals = useMemo(() => {
    const all = campaigns ?? [];
    const sum = (k: keyof WaCampaignStats) => all.reduce((n, c) => n + c.stats[k], 0);
    return { sent: sum("sent"), delivered: sum("delivered"), read: sum("read"), failed: sum("failed") };
  }, [campaigns]);

  return (
    <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-[18px]">
        <div className="grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Messages sent", value: fullNumber.format(totals.sent), tone: "bg-violet-soft text-violet-dark" },
            { label: "Delivered", value: percent(totals.delivered, totals.sent), tone: "bg-sky-soft text-sky-text" },
            { label: "Read", value: percent(totals.read, totals.sent), tone: "bg-mint-soft text-mint-dark" },
            { label: "Failed", value: fullNumber.format(totals.failed), tone: "bg-coral-soft text-coral-text" },
          ].map((k) => (
            <div key={k.label} className="rounded-[22px] border border-line bg-white p-5">
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", k.tone)}>{k.label}</span>
              <div className="mt-3 font-display text-[30px] font-extrabold tracking-tight text-ink">{k.value}</div>
            </div>
          ))}
        </div>

        {schedulerReady === false && (
          <div className="rounded-2xl border border-sun/40 bg-sun-soft px-4 py-3 text-sm text-sun-text">
            The scheduler is not set up yet, so only the first {25} messages of a campaign go out and scheduled campaigns
            wait. Add <code className="font-mono">CRON_SECRET</code> and a per-minute cron (see the setup guide).
          </div>
        )}

        <Panel title="Campaigns" description="One approved template to many contacts. Opted-out and blocked contacts are always left out.">
          {campaigns === null ? (
            <p className="py-6 text-sm text-subtle">Loading…</p>
          ) : campaigns.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="cc-sphere cc-sphere-violet h-14 w-14" aria-hidden />
              <p className="font-semibold text-ink">No campaigns yet</p>
              <p className="max-w-sm text-sm text-subtle">Create your first one on the right. You can send it now, schedule it, or keep it as a draft.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {campaigns.map((c) => {
                const s = c.stats;
                const done = s.sent + s.failed + s.skipped;
                const progress = s.total ? Math.round((done / s.total) * 100) : c.status === "completed" ? 100 : 0;
                return (
                  <li key={c.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{c.name}</span>
                      <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
                      <span className="text-xs text-subtle">
                        {c.template_name}
                        {c.audience.tags?.length ? ` · tags: ${c.audience.tags.join(", ")}` : " · all subscribed contacts"}
                      </span>
                      <span className="ml-auto text-xs text-subtle">
                        {c.status === "scheduled" && c.scheduled_at
                          ? `Starts ${new Date(c.scheduled_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
                          : formatRelativeTime(c.started_at ?? c.created_at)}
                      </span>
                    </div>
                    {(s.total > 0 || c.status === "sending") && (
                      <div className="mt-3">
                        <div className="h-2 overflow-hidden rounded-full bg-background" aria-label={`${progress}% processed`}>
                          <div className="h-full rounded-full bg-violet transition-[width]" style={{ width: `${progress}%` }} />
                        </div>
                        <dl className="mt-2.5 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-5">
                          {[
                            ["Audience", fullNumber.format(s.total)],
                            ["Sent", fullNumber.format(s.sent)],
                            ["Delivered", percent(s.delivered, s.sent)],
                            ["Read", percent(s.read, s.sent)],
                            ["Failed", fullNumber.format(s.failed + s.skipped)],
                          ].map(([k, v]) => (
                            <div key={k}>
                              <dt className="text-subtle">{k}</dt>
                              <dd className="font-bold tabular-nums text-ink">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                    {canSend && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(c.status === "draft" || c.status === "scheduled") && (
                          <Button size="sm" onClick={() => void act(c, "send")}>
                            <Send className="h-4 w-4" /> Send now
                          </Button>
                        )}
                        {(c.status === "sending" || c.status === "scheduled") && (
                          <Button size="sm" variant="outline" onClick={() => void act(c, "pause")}>
                            <Pause className="h-4 w-4" /> {c.status === "scheduled" ? "Unschedule" : "Pause"}
                          </Button>
                        )}
                        {c.status === "paused" && (
                          <Button size="sm" variant="outline" onClick={() => void act(c, "resume")}>
                            <Play className="h-4 w-4" /> Resume
                          </Button>
                        )}
                        {["sending", "paused", "scheduled"].includes(c.status) && (
                          <Button size="sm" variant="ghost" onClick={() => void act(c, "cancel")}>
                            <X className="h-4 w-4" /> Cancel
                          </Button>
                        )}
                        {["draft", "completed", "cancelled"].includes(c.status) && (
                          <Button size="sm" variant="ghost" onClick={() => void remove(c)} aria-label={`Delete ${c.name}`}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={<span className="flex items-center gap-2"><Megaphone className="h-5 w-5 text-violet" /> New campaign</span>} className="h-fit">
        {!canSend ? (
          <p className="text-sm text-subtle">Only workspace owners and admins can send campaigns.</p>
        ) : (
          <form onSubmit={create} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="c-name">Name</Label>
              <Input id="c-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Diwali offer" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-template">Template</Label>
              <Select
                id="c-template"
                required
                value={form.template}
                onChange={(e) => setForm({ ...form, template: e.target.value, params: [] })}
              >
                <option value="">{templates.length ? "Pick an approved template" : "No approved templates yet"}</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name} ({t.language})
                  </option>
                ))}
              </Select>
              {template && <p className="rounded-xl bg-background p-3 text-[13px] text-body">{template.body}</p>}
            </div>
            {Array.from({ length: paramCount }, (_, i) => (
              <div key={i} className="space-y-1.5">
                <Label htmlFor={`c-p${i}`}>Variable {`{{${i + 1}}}`}</Label>
                <Input
                  id={`c-p${i}`}
                  required
                  value={form.params[i] ?? ""}
                  onChange={(e) => {
                    const params = [...form.params];
                    params[i] = e.target.value;
                    setForm({ ...form, params });
                  }}
                  placeholder={i === 0 ? "{{first_name}}" : "Value"}
                />
              </div>
            ))}
            {paramCount > 0 && (
              <p className="text-xs text-subtle">
                Use {"{{name}}"}, {"{{first_name}}"} or {"{{attr.city}}"} to fill each contact&apos;s own details.
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="c-tags">Audience tags (optional)</Label>
              <Input id="c-tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="vip, mumbai" />
              <div className="flex items-center gap-2">
                <Select
                  aria-label="Tag match"
                  className="h-9 w-auto"
                  value={form.match}
                  onChange={(e) => setForm({ ...form, match: e.target.value as "any" | "all" })}
                >
                  <option value="any">Has any of these tags</option>
                  <option value="all">Has all of these tags</option>
                </Select>
                <span className="ml-auto flex items-center gap-1.5 text-sm font-semibold text-violet-dark">
                  <Users className="h-4 w-4" /> {audience === null ? "…" : fullNumber.format(audience)} contacts
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-rate">Messages per minute</Label>
              <Input
                id="c-rate"
                type="number"
                min={1}
                max={1000}
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: Number(e.target.value) || 60 })}
              />
              <p className="text-xs text-subtle">Go slower on a new number. Meta limits how many people a new number can message per day.</p>
            </div>
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-sm font-medium text-ink">When</legend>
              {(
                [
                  ["now", "Send now"],
                  ["later", "Schedule for later"],
                  ["draft", "Save as draft"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="when" value={value} checked={form.when === value} onChange={() => setForm({ ...form, when: value })} />
                  {label}
                </label>
              ))}
              {form.when === "later" && (
                <Input type="datetime-local" required value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} aria-label="Send at" />
              )}
            </fieldset>
            <Button type="submit" className="w-full" disabled={busy || !form.template}>
              {form.when === "later" ? <CalendarClock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              {busy ? "Working…" : form.when === "now" ? "Send campaign" : form.when === "later" ? "Schedule campaign" : "Save draft"}
            </Button>
          </form>
        )}
      </Panel>
    </div>
  );
}
