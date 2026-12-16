"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bot, Check, Clock, Inbox, MessageCircle, Zap, type LucideIcon } from "lucide-react";
import { VolumeChart } from "@/components/charts/volume-chart";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { avatarTone, nameInitials } from "@/lib/avatar";
import { cn, formatRelativeTime } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { compact, duration, percent, RANGES, type Analytics } from "@/lib/whatsapp/analytics";
import type { WaAutoReply, WaContact, WaConversation, WaTemplate, WorkspaceMember } from "@/lib/whatsapp/types";

type ConversationRow = WaConversation & { contact: Pick<WaContact, "id" | "name" | "phone"> | null };

interface SetupState {
  connected: boolean;
  templates: number;
  rules: WaAutoReply[];
  members: number;
  me: string | null;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function OverviewPage() {
  const { id: workspaceId, name: workspaceName } = useCurrentWorkspace();
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [waiting, setWaiting] = useState<ConversationRow[] | null>(null);
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [firstName, setFirstName] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await waFetch<{ analytics: Analytics }>(`/api/whatsapp/analytics?workspaceId=${workspaceId}&days=${days}`);
      setData(res.analytics);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load your numbers");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, days]);

  useEffect(() => {
    const t = setTimeout(() => void loadAnalytics(), 0);
    return () => clearTimeout(t);
  }, [loadAnalytics]);

  useEffect(() => {
    let cancelled = false;
    waFetch<{ conversations: ConversationRow[] }>(`/api/whatsapp/conversations?workspaceId=${workspaceId}&status=open&assigned=all`)
      .then((d) => {
        if (cancelled) return;
        // Unread chats first, then the most recent open ones.
        const sorted = [...d.conversations].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0));
        setWaiting(sorted.slice(0, 4));
      })
      .catch(() => !cancelled && setWaiting([]));

    Promise.all([
      waFetch<{ account: { connected: boolean } }>(`/api/whatsapp/account?workspaceId=${workspaceId}`).catch(() => null),
      waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}&status=approved`).catch(() => null),
      waFetch<{ rules: WaAutoReply[] }>(`/api/whatsapp/auto-replies?workspaceId=${workspaceId}`).catch(() => null),
      waFetch<{ members: WorkspaceMember[]; me: { userId: string } }>(`/api/workspace/members?workspaceId=${workspaceId}`).catch(() => null),
    ]).then(([account, templates, rules, members]) => {
      if (cancelled) return;
      const mine = members?.members.find((m) => m.user_id === members.me.userId);
      const label = mine?.display_name || mine?.email?.replace(/@.*/, "") || null;
      setFirstName(label ? label.split(/[\s._-]+/)[0].replace(/^./, (c) => c.toUpperCase()) : null);
      setSetup({
        connected: !!account?.account.connected,
        templates: templates?.templates.length ?? 0,
        rules: rules?.rules ?? [],
        members: members?.members.length ?? 1,
        me: members?.me.userId ?? null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const out = data?.outbound;
  const automated = data ? (data.by_source.automation ?? 0) + (data.by_source.chatbot ?? 0) + (data.by_source.ai ?? 0) + (data.by_source.flow ?? 0) : 0;
  const unassigned = data?.conversations_unassigned ?? 0;

  const kpis: { label: string; value: string; note: string; icon: LucideIcon; tone: string }[] = data
    ? [
        { label: "Open chats", value: compact(data.conversations_open), note: `${compact(unassigned)} unassigned`, icon: MessageCircle, tone: "bg-violet-soft text-violet-dark" },
        { label: "Answered automatically", value: percent(automated, out!.total), note: "by auto-replies and chatbots", icon: Zap, tone: "bg-mint-soft text-mint-dark" },
        { label: "Messages received", value: compact(data.inbound_total), note: `last ${data.days} days`, icon: Inbox, tone: "bg-sun-soft text-sun-text" },
        { label: "First reply", value: duration(data.median_first_reply_seconds), note: "median, team replies", icon: Clock, tone: "bg-coral-soft text-coral-text" },
      ]
    : [];

  const steps = setup
    ? [
        { label: "Connect WhatsApp number", done: setup.connected, href: "/settings" },
        { label: "Sync templates from Meta", done: setup.templates > 0, href: "/templates" },
        { label: "Add an auto-reply", done: setup.rules.length > 0, href: "/automations" },
        { label: "Invite your team", done: setup.members > 1, href: "/team" },
        { label: "Receive your first message", done: (data?.inbound_total ?? 0) > 0, href: "/inbox" },
      ]
    : [];
  const doneCount = steps.filter((s) => s.done).length;
  const topRules = [...(setup?.rules ?? [])].sort((a, b) => b.triggered_count - a.triggered_count).slice(0, 3);
  const maxTriggered = Math.max(1, ...topRules.map((r) => r.triggered_count));

  const delivery = out
    ? [
        { label: "Read", value: out.read, ring: "border-violet" },
        { label: "Delivered", value: out.delivered, ring: "border-mint" },
        { label: "Sent", value: out.sent, ring: "border-[#257DE0]" },
      ]
    : [];

  return (
    <div className="viz-root space-y-[22px]">
      {/* welcome banner */}
      <section className="relative flex flex-wrap items-center gap-6 overflow-hidden rounded-[28px] bg-violet px-6 py-7 text-white sm:px-[34px] sm:py-[30px]">
        <div className="relative z-10 flex-[1_1_420px]">
          <h1 className="font-display text-[28px] font-extrabold tracking-tight sm:text-[32px]">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mb-[18px] mt-2 text-base leading-relaxed text-[#E7E3FA]">
            {setup && !setup.connected
              ? `Connect your WhatsApp number to start receiving chats in ${workspaceName}.`
              : unassigned > 0
                ? `${unassigned} ${unassigned === 1 ? "chat is" : "chats are"} waiting in Unassigned.`
                : "You're all caught up. No open chats are waiting for an owner."}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/inbox" className="rounded-xl bg-white px-5 py-3 text-[15px] font-bold text-violet-dark transition hover:-translate-y-px">
              Open inbox
            </Link>
            <Link
              href={setup && !setup.connected ? "/settings" : "/automations"}
              className="rounded-xl border border-white/30 bg-white/15 px-5 py-3 text-[15px] font-semibold text-white hover:bg-white/20"
            >
              {setup && !setup.connected ? "Connect WhatsApp" : "New auto-reply"}
            </Link>
          </div>
        </div>
        <div aria-hidden className="relative hidden h-[150px] flex-[0_0_300px] md:block">
          <div className="cc-float-1 cc-sphere cc-sphere-mint absolute -top-[30px] right-10 h-[150px] w-[150px] shadow-[0_24px_40px_rgba(11,122,76,0.35)]" />
          <div className="cc-float-2 cc-sphere cc-sphere-sun absolute right-[190px] top-[70px] h-[70px] w-[70px] shadow-[0_16px_28px_rgba(176,125,0,0.35)]" />
          <div className="cc-float-2 cc-sphere cc-sphere-coral absolute right-0 top-[100px] h-11 w-11" />
        </div>
      </section>

      {/* KPI tiles */}
      <div className="grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4">
        {data
          ? kpis.map(({ label, value, note, icon: Icon, tone }) => (
              <div key={label} className="rounded-[22px] border border-line bg-white p-5 shadow-[0_6px_18px_rgba(46,22,140,0.05)]">
                <div className="flex items-center gap-2.5">
                  <span className={cn("flex h-[38px] w-[38px] items-center justify-center rounded-xl", tone)}>
                    <Icon className="h-[19px] w-[19px]" strokeWidth={2.2} aria-hidden />
                  </span>
                  <span className="text-sm font-medium text-body">{label}</span>
                </div>
                <div className="mt-3.5 font-display text-[34px] font-extrabold tracking-tight text-ink">{value}</div>
                <div className="mt-0.5 text-[13px] text-subtle">{note}</div>
              </div>
            ))
          : Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[138px] animate-pulse rounded-[22px] border border-line bg-white" />)}
      </div>

      <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-12">
        {/* chart */}
        <section aria-labelledby="ov-chart" className="min-w-0 rounded-3xl border border-line bg-white p-[22px] lg:col-span-8">
          <div className="mb-1 flex flex-wrap items-center gap-4">
            <h2 id="ov-chart" className="font-display text-[19px] font-bold">
              Messages per day
            </h2>
            <div role="group" aria-label="Date range" className="ml-auto flex rounded-[11px] bg-background p-[3px]">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={days === r}
                  onClick={() => setDays(r)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-[13px]",
                    days === r ? "bg-white font-bold text-ink shadow-[0_2px_6px_rgba(46,22,140,0.1)]" : "text-subtle hover:text-ink",
                  )}
                >
                  {r} days
                </button>
              ))}
            </div>
          </div>
          <div className={cn("transition-opacity", loading && "opacity-60")}>
            {data ? <VolumeChart rows={data.daily} height={220} /> : <div className="h-[260px]" />}
          </div>
        </section>

        {/* delivery (3D) */}
        <section aria-labelledby="ov-delivery" className="flex min-w-0 flex-col rounded-3xl border border-line bg-white p-[22px] lg:col-span-4">
          <h2 id="ov-delivery" className="font-display text-[19px] font-bold">
            Delivery
          </h2>
          <p className="mt-1 text-[13px] text-subtle">{out ? `${compact(out.total)} messages sent in ${data!.days} days` : "Loading…"}</p>
          <div aria-hidden className="flex h-[170px] items-center justify-center [perspective:700px]">
            <div className="relative h-[170px] w-[170px] [transform-style:preserve-3d]" style={{ transform: "rotateX(62deg) rotateZ(-20deg)" }}>
              <div className="cc-disc-0 absolute inset-0 rounded-full border-2 border-[#257DE0] bg-[rgba(37,125,224,0.18)]" />
              <div className="cc-disc-1 absolute inset-3 rounded-full border-2 border-mint bg-[rgba(25,195,125,0.22)]" />
              <div className="cc-disc-2 absolute inset-9 rounded-full border-2 border-violet bg-[rgba(106,61,245,0.28)] shadow-[0_0_24px_rgba(106,61,245,0.3)]" />
            </div>
          </div>
          <ul className="mt-auto flex flex-col gap-2 text-sm">
            {delivery.map((d) => (
              <li key={d.label} className="flex items-center gap-2.5">
                <span className={cn("h-3 w-3 rounded-full border-2", d.ring)} />
                {d.label}
                <span className="ml-auto font-bold tabular-nums">{percent(d.value, out!.total)}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* waiting */}
        <section aria-labelledby="ov-waiting" className="min-w-0 rounded-3xl border border-line bg-white p-[22px] lg:col-span-5">
          <div className="mb-2.5 flex items-center">
            <h2 id="ov-waiting" className="font-display text-[19px] font-bold">
              Waiting for a reply
            </h2>
            <Link href="/inbox" className="ml-auto text-sm font-semibold text-violet hover:text-violet-dark">
              View all
            </Link>
          </div>
          {waiting === null ? (
            <p className="py-6 text-sm text-subtle">Loading…</p>
          ) : waiting.length === 0 ? (
            <p className="py-6 text-sm text-subtle">No open chats right now.</p>
          ) : (
            waiting.map((c) => (
              <Link
                key={c.id}
                href={`/inbox?c=${c.id}`}
                className="flex items-center gap-3 rounded-[14px] px-2 py-2.5 text-ink hover:bg-[#FBFAFF]"
              >
                <span className={cn("flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-bold", avatarTone(c.contact_id))}>
                  {nameInitials(c.contact?.name, c.contact?.phone)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[14.5px] font-semibold">{c.contact?.name || `+${c.contact?.phone ?? ""}`}</span>
                  <span className="truncate text-[13px] text-subtle">{c.last_message_preview}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-xs text-subtle">{formatRelativeTime(c.last_message_at)}</span>
                  {c.unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-mint px-1.5 text-[11.5px] font-extrabold text-mint-ink">
                      {c.unread}
                    </span>
                  )}
                </span>
              </Link>
            ))
          )}
        </section>

        {/* top auto-replies */}
        <section aria-labelledby="ov-rules" className="flex min-w-0 flex-col gap-3.5 rounded-3xl border border-line bg-white p-[22px] lg:col-span-4">
          <div className="flex items-center">
            <h2 id="ov-rules" className="font-display text-[19px] font-bold">
              Top auto-replies
            </h2>
            <Link href="/automations" className="ml-auto text-sm font-semibold text-violet hover:text-violet-dark">
              + New
            </Link>
          </div>
          {setup && topRules.length === 0 && (
            <div className="flex flex-col items-start gap-2 rounded-2xl border border-[#F0EDFA] bg-[#FBFAFF] p-4 text-sm text-body">
              <Bot className="h-5 w-5 text-violet" aria-hidden />
              No auto-replies yet. Add one to answer common questions like timings or prices instantly.
            </div>
          )}
          {topRules.map((r) => (
            <div key={r.id} className="rounded-2xl border border-[#F0EDFA] bg-[#FBFAFF] p-3.5">
              <div className="flex items-center gap-2">
                <span className="truncate text-[14.5px] font-semibold">{r.name}</span>
                <span
                  className={cn(
                    "ml-auto flex-none rounded-full px-2.5 py-0.5 text-xs font-bold",
                    r.enabled ? "bg-mint-soft text-mint-dark" : "bg-sun-soft text-sun-text",
                  )}
                >
                  {r.enabled ? "On" : "Paused"}
                </span>
              </div>
              <div className="mb-2.5 mt-1 truncate text-[12.5px] text-subtle">
                {r.trigger_type === "default" ? "Fallback reply" : `Keywords: ${r.keywords.join(", ")}`} · {compact(r.triggered_count)} replies sent
              </div>
              <div className="h-2 overflow-hidden rounded-[5px] bg-violet-soft">
                <div className="h-full rounded-[5px] bg-violet" style={{ width: `${(r.triggered_count / maxTriggered) * 100}%` }} />
              </div>
            </div>
          ))}
        </section>

        {/* setup checklist */}
        <section aria-labelledby="ov-setup" className="flex min-w-0 flex-col gap-3 rounded-3xl bg-ink p-[22px] text-white lg:col-span-3">
          <h2 id="ov-setup" className="font-display text-[19px] font-bold">
            {doneCount === steps.length && steps.length ? "Setup complete" : "Finish setup"}
          </h2>
          <div
            className="h-2 overflow-hidden rounded-[5px] bg-white/10"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={steps.length || 5}
            aria-valuenow={doneCount}
            aria-label="Setup progress"
          >
            <div className="h-full rounded-[5px] bg-mint" style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }} />
          </div>
          {steps.map((s) => (
            <Link key={s.label} href={s.href} className="flex items-center gap-2.5 text-sm hover:underline">
              {s.done ? (
                <>
                  <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-mint">
                    <Check className="h-3 w-3 text-mint-ink" strokeWidth={3.2} aria-hidden />
                  </span>
                  <span className="text-[#C9C3E6] line-through">{s.label}</span>
                  <span className="sr-only">(done)</span>
                </>
              ) : (
                <>
                  <span className="h-[22px] w-[22px] flex-none rounded-full border-2 border-white/35" />
                  <span className="font-semibold">{s.label}</span>
                </>
              )}
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
