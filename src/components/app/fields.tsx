"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** A native select in the app's input style. */
export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-xl border border-input bg-card px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

/** An on/off switch with a visible label. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink", disabled && "cursor-not-allowed opacity-60", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-11 flex-none rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-ring",
          checked ? "bg-mint" : "bg-line-strong",
        )}
      >
        <span
          className={cn(
            "absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </button>
      {label}
    </label>
  );
}

/** A white rounded section like the overview cards. */
export function Panel({
  title,
  description,
  actions,
  className,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0 rounded-3xl border border-line bg-white p-[22px] shadow-[0_6px_18px_rgba(46,22,140,0.04)]", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            {title && <h2 className="font-display text-[19px] font-bold text-ink">{title}</h2>}
            {description && <p className="mt-1 text-[13.5px] text-subtle">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** A pill-style tab bar. */
export function Tabs<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-[13px] border border-line bg-white p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex items-center gap-2 whitespace-nowrap rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors",
            value === o.value ? "bg-violet text-white shadow-[0_6px_14px_rgba(106,61,245,0.3)]" : "text-body hover:text-ink",
          )}
        >
          {o.label}
          {o.count !== undefined && (
            <span className={cn("rounded-full px-1.5 text-xs", value === o.value ? "bg-white/20" : "bg-background")}>{o.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
