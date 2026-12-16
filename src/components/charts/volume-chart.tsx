"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { compact, dayLabel, fullNumber, type DailyRow } from "@/lib/whatsapp/analytics";

/* ---------- Daily volume line chart ---------- */

const SERIES = [
  { key: "inbound", label: "Received", color: "var(--viz-inbound)" },
  { key: "outbound", label: "Sent", color: "var(--viz-outbound)" },
] as const;

const DEFAULT_HEIGHT = 240;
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

export function VolumeChart({ rows, height: HEIGHT = DEFAULT_HEIGHT }: { rows: DailyRow[]; height?: number }) {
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
