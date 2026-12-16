"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { VolumeChart } from "@/components/charts/volume-chart";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { compact, duration, fullNumber, percent, RANGES, SOURCE_LABELS, type Analytics } from "@/lib/whatsapp/analytics";

export default function AnalyticsPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await waFetch<{ analytics: Analytics }>(
        `/api/whatsapp/analytics?workspaceId=${workspaceId}&days=${days}`,
      );
      setData(res.analytics);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load analytics");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, days]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const out = data?.outbound;

  return (
    <div className="viz-root">
      <PageHeader
        title="Analytics"
        description="Message volume, delivery and how fast your team replies."
        actions={
          <div role="group" aria-label="Date range" className="flex rounded-[11px] border border-line bg-white p-[3px]">
            {RANGES.map((range) => (
              <button
                key={range}
                type="button"
                aria-pressed={days === range}
                onClick={() => setDays(range)}
                className={`rounded-lg px-3 py-1.5 text-[13px] ${
                  days === range ? "bg-violet font-bold text-white" : "text-subtle hover:bg-violet-wash"
                }`}
              >
                {range} days
              </button>
            ))}
          </div>
        }
      />

      {!data ? (
        <p className="text-sm text-muted-foreground">{loading ? "Loading…" : "No data yet."}</p>
      ) : (
        <div className={`space-y-6 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Messages received" value={compact(data.inbound_total)} />
            <StatTile label="Messages sent" value={compact(out!.total)} />
            <StatTile
              label="Delivery rate"
              value={percent(out!.delivered, out!.total)}
              note={`${fullNumber.format(out!.delivered)} of ${fullNumber.format(out!.total)} delivered`}
            />
            <StatTile
              label="Read rate"
              value={percent(out!.read, out!.delivered)}
              note="Of delivered messages"
            />
            <StatTile
              label="Median first reply"
              value={duration(data.median_first_reply_seconds)}
              note={`Across ${fullNumber.format(data.replied_inbound)} answered messages`}
            />
            <StatTile label="Open chats" value={compact(data.conversations_open)} note="Right now" />
            <StatTile
              label="Unassigned chats"
              value={compact(data.conversations_unassigned)}
              note="Open with no owner"
            />
            <StatTile label="New contacts" value={compact(data.new_contacts)} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Daily messages</CardTitle>
              <CardDescription>Received and sent per day, last {data.days} days</CardDescription>
            </CardHeader>
            <CardContent>
              <VolumeChart rows={data.daily} />
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Delivery status</CardTitle>
                <CardDescription>Where each sent message ended up</CardDescription>
              </CardHeader>
              <CardContent>
                <DeliveryBar outbound={out!} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Sent by</CardTitle>
                <CardDescription>Which part of ChatCraft sent the messages</CardDescription>
              </CardHeader>
              <CardContent>
                <SourceTable sources={data.by_source} total={out!.total} />
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-1 font-display text-3xl font-extrabold tracking-tight text-ink">{value}</p>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

/* ---------- Delivery status segmented bar ---------- */

function DeliveryBar({ outbound }: { outbound: Analytics["outbound"] }) {
  const [hover, setHover] = useState<string | null>(null);
  const parts = [
    { key: "read", label: "Read", value: outbound.read, color: "var(--viz-read)", ink: "#ffffff" },
    {
      key: "delivered",
      label: "Delivered, not read",
      value: outbound.delivered - outbound.read,
      color: "var(--viz-delivered)",
      ink: "#ffffff",
    },
    {
      key: "sent",
      label: "Sent, not delivered",
      value: outbound.sent - outbound.delivered,
      color: "var(--viz-sent)",
      ink: "#0b0b0b",
    },
    {
      key: "pending",
      label: "Waiting to send",
      value: Math.max(0, outbound.total - outbound.sent - outbound.failed),
      color: "var(--viz-pending)",
      ink: "#0b0b0b",
    },
    { key: "failed", label: "Failed", value: outbound.failed, color: "var(--viz-failed)", ink: "#ffffff" },
  ].filter((p) => p.value > 0);

  if (!outbound.total) return <p className="text-sm text-muted-foreground">Nothing sent in this range.</p>;

  const share = (v: number) => v / outbound.total;
  const active = parts.find((p) => p.key === hover);

  return (
    <div>
      <div
        className="relative flex h-7 gap-0.5"
        role="img"
        aria-label={parts.map((p) => `${p.label}: ${p.value} (${percent(p.value, outbound.total)})`).join(", ")}
        onPointerLeave={() => setHover(null)}
      >
        {parts.map((p) => (
          <div
            key={p.key}
            onPointerEnter={() => setHover(p.key)}
            className="flex min-w-[2px] items-center overflow-hidden rounded px-2 text-xs font-semibold"
            style={{ flexGrow: share(p.value), flexBasis: 0, background: p.color, color: p.ink }}
          >
            {share(p.value) >= 0.12 ? percent(p.value, outbound.total) : null}
          </div>
        ))}
      </div>
      <p className="mt-2 h-5 text-sm">
        {active ? (
          <>
            <span className="font-semibold tabular-nums">{fullNumber.format(active.value)}</span>{" "}
            <span className="text-muted-foreground">
              {active.label.toLowerCase()} ({percent(active.value, outbound.total)})
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">Hover a block for its count.</span>
        )}
      </p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: p.color }} />
            <span className="flex items-center gap-1">
              {p.key === "failed" && <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden />}
              {p.label}
            </span>
            <span className="ml-auto tabular-nums text-muted-foreground">
              {fullNumber.format(p.value)} · {percent(p.value, outbound.total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Sent-by table ---------- */

function SourceTable({ sources, total }: { sources: Record<string, number>; total: number }) {
  const rows = Object.entries(sources).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nothing sent in this range.</p>;
  return (
    <table className="w-full text-sm tabular-nums">
      <tbody>
        {rows.map(([via, n]) => (
          <tr key={via} className="border-b last:border-0">
            <td className="py-2">{SOURCE_LABELS[via] ?? via}</td>
            <td className="py-2 text-right font-semibold">{fullNumber.format(n)}</td>
            <td className="w-16 py-2 text-right text-muted-foreground">{percent(n, total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
