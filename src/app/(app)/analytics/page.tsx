"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { waFetch } from "@/lib/whatsapp/client-fetch";

interface DailyRow {
  day: string;
  inbound: number;
  outbound: number;
}

interface Analytics {
  days: number;
  daily: DailyRow[];
  outbound: { total: number; sent: number; delivered: number; read: number; failed: number };
  by_source: Record<string, number>;
  inbound_total: number;
  new_contacts: number;
  conversations_open: number;
  conversations_unassigned: number;
  median_first_reply_seconds: number | null;
  replied_inbound: number;
}

const RANGES = [7, 30, 90] as const;

const SOURCE_LABELS: Record<string, string> = {
  manual: "Team replies",
  automation: "Auto-replies",
  chatbot: "Chatbots",
  campaign: "Campaigns",
  flow: "Flows",
  api: "API",
};

const numberFormat = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const fullNumber = new Intl.NumberFormat("en");

function compact(value: number) {
  return numberFormat.format(value);
}

function percent(part: number, whole: number) {
  if (!whole) return "–";
  return `${Math.round((part / whole) * 100)}%`;
}

function duration(seconds: number | null) {
  if (seconds == null) return "–";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  const hours = seconds / 3600;
  return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)}h`;
}

function dayLabel(day: string, withYear = false) {
  const date = new Date(`${day}T00:00:00`);
  return date.toLocaleDateString("en", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}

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
          <div role="group" aria-label="Date range" className="flex rounded-md border p-0.5">
            {RANGES.map((range) => (
              <button
                key={range}
                type="button"
                aria-pressed={days === range}
                onClick={() => setDays(range)}
                className={`rounded px-3 py-1 text-sm ${
                  days === range ? "bg-secondary font-semibold" : "text-muted-foreground hover:bg-secondary/60"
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
        <p className="mt-1 text-3xl font-semibold">{value}</p>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

/* ---------- Daily volume line chart ---------- */

const SERIES = [
  { key: "inbound", label: "Received", color: "var(--viz-inbound)" },
  { key: "outbound", label: "Sent", color: "var(--viz-outbound)" },
] as const;

const HEIGHT = 240;
const PAD = { top: 12, right: 72, bottom: 28, left: 40 };

function niceMax(value: number) {
  if (value <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 2, 2.5, 5, 10];
  for (const step of steps) {
    const max = step * magnitude;
    if (max >= value) return max;
  }
  return 10 * magnitude;
}

function VolumeChart({ rows }: { rows: DailyRow[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.max(320, Math.round(w)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (!rows.length) return <p className="text-sm text-muted-foreground">No messages in this range.</p>;

  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...rows.map((r) => Math.max(r.inbound, r.outbound))));
  const x = (i: number) => PAD.left + (rows.length === 1 ? plotW / 2 : (i / (rows.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 4, max / 2, (max * 3) / 4, max];
  const labelEvery = Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 72)));

  const paths = SERIES.map((s) => ({
    ...s,
    d: rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r[s.key]).toFixed(1)}`).join(""),
    end: y(rows[rows.length - 1][s.key]),
  }));
  // Name the lines at their ends only when the ends sit apart; otherwise the legend carries identity.
  const endLabels = Math.abs(paths[0].end - paths[1].end) >= 14;

  function indexAt(clientX: number, rect: DOMRect) {
    const px = ((clientX - rect.left) / rect.width) * width;
    const ratio = (px - PAD.left) / plotW;
    return Math.min(rows.length - 1, Math.max(0, Math.round(ratio * (rows.length - 1))));
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") setHover((h) => Math.min(rows.length - 1, (h ?? -1) + 1));
    else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? rows.length) - 1));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  }

  const active = hover != null ? rows[hover] : null;
  const tipLeft = hover != null ? x(hover) : 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-sm" style={{ color: "var(--viz-ink-2)" }}>
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-2">
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "Show chart" : "Show table"}
        </Button>
      </div>

      {showTable ? (
        <div className="max-h-72 overflow-auto rounded-md border">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-card text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Received</th>
                <th className="px-3 py-2 text-right font-medium">Sent</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day} className="border-t">
                  <td className="px-3 py-1.5">{dayLabel(r.day, true)}</td>
                  <td className="px-3 py-1.5 text-right">{fullNumber.format(r.inbound)}</td>
                  <td className="px-3 py-1.5 text-right">{fullNumber.format(r.outbound)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrapRef} className="relative">
          <svg
            width="100%"
            height={HEIGHT}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            role="img"
            aria-label={`Daily messages received and sent over ${rows.length} days. Use the arrow keys to read each day.`}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
            onPointerMove={(e) => setHover(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()))}
            onPointerLeave={() => setHover(null)}
            className="overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={PAD.left}
                  x2={PAD.left + plotW}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"}
                  strokeWidth={1}
                />
                <text
                  x={PAD.left - 8}
                  y={y(t)}
                  dy="0.32em"
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--viz-ink-2)"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {compact(t)}
                </text>
              </g>
            ))}
            {rows.map((r, i) =>
              (i % labelEvery === 0 && rows.length - 1 - i >= labelEvery) || i === rows.length - 1 ? (
                <text
                  key={r.day}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor={i === 0 ? "start" : i === rows.length - 1 ? "end" : "middle"}
                  fontSize={11}
                  fill="var(--viz-ink-2)"
                >
                  {dayLabel(r.day)}
                </text>
              ) : null,
            )}
            {hover != null && (
              <line x1={tipLeft} x2={tipLeft} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--viz-axis)" />
            )}
            {paths.map((p) => (
              <path
                key={p.key}
                d={p.d}
                fill="none"
                stroke={p.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {active &&
              SERIES.map((s) => (
                <circle
                  key={s.key}
                  cx={tipLeft}
                  cy={y(active[s.key])}
                  r={4}
                  fill={s.color}
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                />
              ))}
            {endLabels &&
              paths.map((p) => (
                <text
                  key={p.key}
                  x={PAD.left + plotW + 8}
                  y={p.end}
                  dy="0.32em"
                  fontSize={12}
                  fill="hsl(var(--foreground))"
                >
                  {p.label}
                </text>
              ))}
          </svg>
          {active && (
            <div
              className="pointer-events-none absolute top-2 z-10 rounded-md border bg-popover px-3 py-2 text-sm shadow-md"
              style={{
                left: `${(tipLeft / width) * 100}%`,
                transform: tipLeft > width / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
              }}
            >
              <p className="mb-1 text-xs text-muted-foreground">{dayLabel(active.day, true)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="flex items-center gap-2 whitespace-nowrap">
                  <span className="inline-block h-0.5 w-3 rounded" style={{ background: s.color }} />
                  <span className="font-semibold tabular-nums">{fullNumber.format(active[s.key])}</span>
                  <span className="text-muted-foreground">{s.label.toLowerCase()}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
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
