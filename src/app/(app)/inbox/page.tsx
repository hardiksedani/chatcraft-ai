"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  FileText,
  MessageCircle,
  PenLine,
  Search,
  Hand,
  Send,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { avatarTone, nameInitials } from "@/lib/avatar";
import { createClient } from "@/lib/supabase/client";
import { cn, formatRelativeTime } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WaAutoReply, WaContact, WaConversation, WaMessage, WaTemplate, WorkspaceMember } from "@/lib/whatsapp/types";

type ConversationRow = WaConversation & {
  contact: Pick<WaContact, "id" | "name" | "phone" | "tags" | "status" | "opted_out" | "last_inbound_at"> | null;
};
type Queue = "all" | "me" | "unassigned";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const FALLBACK_POLL_MS = 60_000;

const QUEUES: { id: Queue; label: string }[] = [
  { id: "all", label: "All" },
  { id: "me", label: "Mine" },
  { id: "unassigned", label: "Unassigned" },
];

const VIA_LABEL: Record<string, string> = {
  automation: "Auto-reply",
  chatbot: "Chatbot",
  campaign: "Campaign",
  flow: "Drip sequence",
  api: "API",
  ai: "AI reply",
};

const STAGES: { id: WaContact["status"]; label: string }[] = [
  { id: "lead", label: "Lead" },
  { id: "active", label: "Active" },
  { id: "customer", label: "Customer" },
];

const SPHERES = ["cc-sphere-sun", "cc-sphere-mint", "cc-sphere-pink", "cc-sphere-sky", "cc-sphere-violet", "cc-sphere-coral"];

function sphereFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return SPHERES[h % SPHERES.length];
}

function StatusIcon({ message }: { message: WaMessage }) {
  if (message.direction === "in") return null;
  if (message.status === "failed") return <AlertCircle className="h-3.5 w-3.5 text-red-500" aria-label="Failed" />;
  if (message.status === "read") return <CheckCheck className="h-3.5 w-3.5 text-[#257DE0]" aria-label="Read" />;
  if (message.status === "delivered") return <CheckCheck className="h-3.5 w-3.5" aria-label="Delivered" />;
  if (message.status === "sent") return <Check className="h-3.5 w-3.5" aria-label="Sent" />;
  return <Clock className="h-3.5 w-3.5" aria-label="Sending" />;
}

function fillTemplate(body: string, params: string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n: string) => params[Number(n) - 1] || `{{${n}}}`);
}

function dayHeading(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en", { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export default function InboxPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [queue, setQueue] = useState<Queue>("all");
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [contact, setContact] = useState<WaContact | null>(null);
  const [conversation, setConversation] = useState<WaConversation | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [quickReplies, setQuickReplies] = useState<WaAutoReply[]>([]);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [templateMode, setTemplateMode] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [aiReady, setAiReady] = useState(false);
  const [live, setLive] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<string | null>(null);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  // Deep link from the overview: /inbox?c=<conversation id>.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("c");
    if (!id) return;
    const t = setTimeout(() => setSelectedId(id), 0);
    return () => clearTimeout(t);
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const data = await waFetch<{ conversations: ConversationRow[] }>(
        `/api/whatsapp/conversations?workspaceId=${workspaceId}&status=${status}&assigned=${queue}`,
      );
      setConversations(data.conversations);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load conversations");
    }
  }, [workspaceId, status, queue]);

  const loadThread = useCallback(
    async (id: string) => {
      try {
        const data = await waFetch<{ conversation: WaConversation & { contact: WaContact }; messages: WaMessage[] }>(
          `/api/whatsapp/conversations/${id}?workspaceId=${workspaceId}`,
        );
        if (selectedRef.current !== id) return; // the user moved on
        setMessages(data.messages);
        setContact(data.conversation.contact);
        setConversation(data.conversation);
        setCheckedAt(Date.now());
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load messages");
      }
    },
    [workspaceId],
  );

  // Team, templates and connection: once per workspace.
  useEffect(() => {
    waFetch<{ members: WorkspaceMember[]; me: { userId: string } }>(`/api/workspace/members?workspaceId=${workspaceId}`)
      .then((d) => {
        setMembers(d.members);
        setMe(d.me.userId);
      })
      .catch(() => undefined);
    waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}&status=approved`)
      .then((d) => setTemplates(d.templates))
      .catch(() => undefined);
    waFetch<{ rules: WaAutoReply[] }>(`/api/whatsapp/auto-replies?workspaceId=${workspaceId}`)
      .then((d) => setQuickReplies(d.rules.filter((r) => r.response_type === "text" && r.response_text).slice(0, 5)))
      .catch(() => undefined);
    waFetch<{ account: { connected: boolean }; ai?: { available: boolean } }>(`/api/whatsapp/account?workspaceId=${workspaceId}`)
      .then((d) => {
        setConnected(d.account.connected);
        setAiReady(!!d.ai?.available);
      })
      .catch(() => setConnected(false));
  }, [workspaceId]);

  useEffect(() => {
    const first = setTimeout(() => void loadConversations(), 0);
    const timer = setInterval(() => void loadConversations(), FALLBACK_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedId) return;
    const first = setTimeout(() => void loadThread(selectedId), 0);
    const timer = setInterval(() => void loadThread(selectedId), FALLBACK_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [selectedId, loadThread]);

  // Live updates: Supabase Realtime streams this workspace's rows (RLS applies).
  useEffect(() => {
    const supabase = createClient();
    let pending: ReturnType<typeof setTimeout> | null = null;
    const refreshList = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => void loadConversations(), 300);
    };
    const channel = supabase
      .channel(`inbox:${workspaceId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "wa_messages", filter: `workspace_id=eq.${workspaceId}` },
        (payload) => {
          const row = (payload.new ?? {}) as Partial<WaMessage>;
          if (row.conversation_id && row.conversation_id === selectedRef.current) void loadThread(row.conversation_id);
          refreshList();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "wa_conversations", filter: `workspace_id=eq.${workspaceId}` },
        refreshList,
      )
      .subscribe((state) => setLive(state === "SUBSCRIBED"));
    return () => {
      if (pending) clearTimeout(pending);
      void supabase.removeChannel(channel);
    };
  }, [workspaceId, loadConversations, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const windowOpen =
    !!contact?.last_inbound_at && checkedAt - new Date(contact.last_inbound_at).getTime() < WINDOW_MS;
  const useTemplate = templateMode || !windowOpen;
  const template = templates.find((t) => t.id === templateId) ?? null;
  const memberName = useMemo(() => {
    const names = new Map(members.map((m) => [m.user_id, m.user_id === me ? "You" : m.display_name || m.email || "Teammate"]));
    return (id: string | null) => (id ? names.get(id) ?? "Former member" : null);
  }, [members, me]);

  function pickTemplate(id: string) {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    setParams(Array.from({ length: t?.param_count ?? 0 }, () => ""));
  }

  async function send() {
    if (!contact) return;
    if (useTemplate ? !template : !draft.trim()) return;
    if (useTemplate && params.some((p) => !p.trim())) {
      toast.error("Fill in every template variable");
      return;
    }
    setSending(true);
    try {
      const data = await waFetch<{ message: WaMessage }>("/api/whatsapp/messages", {
        method: "POST",
        body: JSON.stringify(
          useTemplate
            ? {
                workspaceId,
                contactId: contact.id,
                template: { name: template!.name, language: template!.language, params: params.map((p) => p.trim()) },
              }
            : { workspaceId, contactId: contact.id, text: draft.trim() },
        ),
      });
      setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
      setDraft("");
      setTemplateMode(false);
      setTemplateId("");
      setParams([]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Send failed");
    } finally {
      setSending(false);
    }
  }

  async function draftWithAi() {
    if (!conversation) return;
    setDrafting(true);
    try {
      const data = await waFetch<{ reply: string }>(`/api/whatsapp/conversations/${conversation.id}/suggest`, {
        method: "POST",
        body: JSON.stringify({ workspaceId }),
      });
      setTemplateMode(false);
      setDraft(data.reply);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI could not draft a reply");
    } finally {
      setDrafting(false);
    }
  }

  async function updateConversation(patch: { assigned_to?: string | null; status?: "open" | "closed"; ai_paused?: boolean }) {
    if (!conversation) return;
    try {
      const data = await waFetch<{ conversation: WaConversation }>(`/api/whatsapp/conversations/${conversation.id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, ...patch }),
      });
      setConversation(data.conversation);
      void loadConversations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the conversation");
    }
  }

  const visible = conversations.filter((c) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (c.contact?.name ?? "").toLowerCase().includes(q) || (c.contact?.phone ?? "").includes(q);
  });

  const selectedRow = conversations.find((c) => c.id === selectedId) ?? null;
  const contactLabel = contact ? contact.name || `+${contact.phone}` : "";
  const assignee = conversation ? memberName(conversation.assigned_to) ?? "Unassigned" : "Unassigned";

  // Group messages by day for the date chips.
  const groups: { day: string; items: WaMessage[] }[] = [];
  for (const m of messages) {
    const day = dayHeading(m.created_at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(m);
    else groups.push({ day, items: [m] });
  }

  return (
    <div className="space-y-4">
      {connected === false && (
        <div className="flex flex-col gap-2 rounded-2xl border border-sun/40 bg-sun-soft px-4 py-3 text-sm text-sun-ink sm:flex-row sm:items-center sm:justify-between">
          <span>WhatsApp is not connected yet. Messages will arrive here once you connect a number.</span>
          <Button asChild size="sm" variant="outline">
            <Link href="/settings">Connect WhatsApp</Link>
          </Button>
        </div>
      )}

      <div className="grid h-[calc(100vh-9rem)] min-h-[560px] grid-cols-1 overflow-hidden rounded-3xl border border-line bg-white shadow-[0_6px_18px_rgba(46,22,140,0.05)] min-[768px]:grid-cols-[300px_minmax(0,1fr)] min-[1360px]:grid-cols-[320px_minmax(0,1fr)_290px]">
        {/* conversation list */}
        <section aria-label="Conversations" className={cn("flex min-h-0 flex-col border-r border-line", selectedId && "hidden md:flex")}>
          <div className="px-[18px] pb-3 pt-5">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold tracking-tight">Inbox</h1>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[12.5px] font-bold",
                  live ? "bg-mint-soft text-mint-dark" : "bg-background text-subtle",
                )}
              >
                {live ? "Live" : "Connecting…"}
              </span>
              <select
                className="ml-auto rounded-xl border border-line bg-white px-2 py-1.5 text-[13px] font-semibold text-body"
                value={status}
                onChange={(e) => setStatus(e.target.value as "open" | "closed")}
                aria-label="Conversation status"
              >
                <option value="open">Open</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <label className="mt-3.5 flex items-center gap-2 rounded-xl bg-background px-3 py-2.5 text-sm text-faint">
              <Search className="h-4 w-4 flex-none" aria-hidden />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search name or number"
                aria-label="Search conversations"
                className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint"
              />
            </label>
            <div role="tablist" aria-label="Queue" className="mt-3 flex gap-1.5">
              {QUEUES.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  role="tab"
                  aria-selected={queue === q.id}
                  onClick={() => setQueue(q.id)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[13.5px] font-semibold transition-colors",
                    queue === q.id ? "border-ink bg-ink text-white" : "border-line bg-white text-body hover:bg-violet-wash",
                  )}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-2.5 pb-3.5">
            {visible.length === 0 && (
              <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-subtle">
                <MessageCircle className="h-8 w-8 text-faint" aria-hidden />
                No conversations here
              </div>
            )}
            {visible.map((c) => {
              const on = selectedId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  aria-current={on ? "true" : undefined}
                  className={cn(
                    "mb-0.5 flex w-full gap-3 rounded-2xl border px-2.5 py-3 text-left transition-colors",
                    on ? "border-line-strong bg-violet-wash" : "border-transparent hover:bg-[#FBFAFF]",
                  )}
                >
                  <span className={cn("flex h-11 w-11 flex-none items-center justify-center rounded-full text-sm font-bold", avatarTone(c.contact_id))}>
                    {nameInitials(c.contact?.name, c.contact?.phone)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[14.5px] font-bold">{c.contact?.name || `+${c.contact?.phone ?? ""}`}</span>
                      <span className="ml-auto flex-none text-xs text-subtle">{formatRelativeTime(c.last_message_at)}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="flex-1 truncate text-[13px] text-body">{c.last_message_preview}</span>
                      {c.unread > 0 && (
                        <span className="flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-mint px-1.5 text-[11.5px] font-extrabold text-mint-ink">
                          {c.unread}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      {c.needs_human && (
                        <span className="flex flex-none items-center gap-1 whitespace-nowrap rounded-full bg-coral-soft px-2 py-0.5 text-[11.5px] font-bold text-coral-text">
                          <Hand className="h-3 w-3" aria-hidden /> Needs you
                        </span>
                      )}
                      {c.contact?.tags?.[0] && (
                        <span className="rounded-full bg-violet-soft px-2 py-0.5 text-[11.5px] font-bold text-violet-dark">{c.contact.tags[0]}</span>
                      )}
                      <span className="text-xs text-subtle">{memberName(c.assigned_to) ?? "Unassigned"}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* conversation */}
        <section aria-label="Conversation" className={cn("flex min-h-0 min-w-0 flex-col", !selectedId && "hidden md:flex")}>
          {!contact || !selectedId || !conversation ? (
            <div className="cc-chat-wall flex flex-1 flex-col items-center justify-center gap-3 text-sm text-subtle">
              <span className="cc-sphere cc-sphere-violet flex h-16 w-16 items-center justify-center shadow-[0_14px_28px_rgba(75,33,214,0.3)]">
                <MessageCircle className="h-7 w-7 text-white" aria-hidden />
              </span>
              {selectedId && !selectedRow && conversations.length > 0 ? "That conversation is not in this list." : "Pick a conversation to read and reply"}
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-line bg-white px-4 py-3.5 sm:px-[22px]">
                <button type="button" className="text-subtle md:hidden" onClick={() => setSelectedId(null)} aria-label="Back to conversations">
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <span className={cn("flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full text-sm font-bold", avatarTone(contact.id))}>
                  {nameInitials(contact.name, contact.phone)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 overflow-hidden">
                  <span className="truncate text-base font-bold">{contactLabel}</span>
                  <span className={cn("flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-semibold", windowOpen ? "text-mint-dark" : "text-sun-text")}>
                    <span className={cn("h-[7px] w-[7px] flex-none rounded-full", windowOpen ? "bg-mint" : "bg-sun")} />
                    {contact.opted_out ? "Opted out" : windowOpen ? "Reply window open" : "Template only"}
                  </span>
                </span>
                <label className="relative flex flex-none items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[13.5px] font-semibold text-ink hover:bg-violet-wash">
                  <UserRound className="h-4 w-4 text-subtle" aria-hidden />
                  <span className="max-w-[120px] truncate">{assignee}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-subtle" aria-hidden />
                  <select
                    className="absolute inset-0 cursor-pointer opacity-0"
                    value={conversation.assigned_to ?? ""}
                    onChange={(e) => void updateConversation({ assigned_to: e.target.value || null })}
                    aria-label="Assigned to"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.user_id === me ? "Me" : m.display_name || m.email}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  size="sm"
                  variant={conversation.status === "open" ? "dark" : "outline"}
                  className="flex-none"
                  onClick={() => void updateConversation({ status: conversation.status === "open" ? "closed" : "open" })}
                >
                  {conversation.status === "open" ? (
                    <>
                      <Check /> Resolve
                    </>
                  ) : (
                    "Reopen"
                  )}
                </Button>
              </header>

              {(conversation.needs_human || conversation.ai_paused) && (
                <div
                  className={cn(
                    "flex flex-wrap items-center gap-2 border-b px-4 py-2.5 text-[13px] sm:px-[22px]",
                    conversation.needs_human ? "border-coral/30 bg-coral-soft text-coral-text" : "border-line bg-[#FBFAFF] text-body",
                  )}
                >
                  {conversation.needs_human ? <Hand className="h-4 w-4" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                  <span className="font-semibold">
                    {conversation.needs_human
                      ? `Handed to your team${conversation.handoff_reason ? `: ${conversation.handoff_reason}` : ""}`
                      : "AI replies are paused in this chat while your team handles it"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void updateConversation({ ai_paused: false })}
                    className="ml-auto rounded-lg bg-white px-2.5 py-1 text-[12.5px] font-bold text-ink shadow-sm hover:bg-violet-wash"
                  >
                    Let AI reply again
                  </button>
                </div>
              )}

              <div className="cc-chat-wall flex flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-5 sm:px-[26px]">
                {groups.map((g) => (
                  <div key={g.day} className="flex flex-col gap-2.5">
                    <div className="self-center rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-subtle">{g.day}</div>
                    {g.items.map((m) =>
                      m.direction === "in" ? (
                        <div
                          key={m.id}
                          className="max-w-[75%] self-start whitespace-pre-wrap rounded-[4px_18px_18px_18px] bg-white px-3.5 pb-1.5 pt-2.5 text-[14.5px] leading-normal shadow-[0_2px_6px_rgba(46,22,140,0.06)]"
                        >
                          {m.body}
                          <div className="mt-0.5 text-right text-[11.5px] text-subtle">
                            {new Date(m.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                          </div>
                        </div>
                      ) : (
                        <div
                          key={m.id}
                          className="max-w-[75%] self-end whitespace-pre-wrap rounded-[18px_4px_18px_18px] bg-bubble-out px-3.5 pb-1.5 pt-2 text-[14.5px] leading-normal shadow-[0_2px_6px_rgba(11,122,76,0.08)]"
                        >
                          {m.via && VIA_LABEL[m.via] && <div className="mb-0.5 text-[11.5px] font-bold text-violet-dark">{VIA_LABEL[m.via]}</div>}
                          {m.template_name && <div className="mb-0.5 text-[11.5px] font-bold text-mint-dark">Template · {m.template_name}</div>}
                          {m.body}
                          <div className="mt-0.5 flex items-center justify-end gap-1 text-[11.5px] text-[#3D6B55]">
                            {new Date(m.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                            <StatusIcon message={m} />
                          </div>
                          {m.error && <div className="mt-1 text-[11.5px] text-red-600">{m.error}</div>}
                        </div>
                      ),
                    )}
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              <form
                className="border-t border-line bg-white px-4 pb-4 pt-3.5 sm:px-[22px]"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                {useTemplate ? (
                  <div className="mb-3 space-y-2">
                    {!windowOpen && (
                      <p className="text-[13px] text-sun-text">The 24-hour window is closed, so only an approved template can be sent.</p>
                    )}
                    {templates.length === 0 ? (
                      <p className="text-sm text-subtle">
                        No approved templates yet. Sync them on the{" "}
                        <Link href="/templates" className="font-semibold text-violet underline">
                          Templates
                        </Link>{" "}
                        page.
                      </p>
                    ) : (
                      <>
                        <select
                          className="w-full rounded-xl border border-input bg-white px-3 py-2 text-sm"
                          value={templateId}
                          onChange={(e) => pickTemplate(e.target.value)}
                          disabled={sending || contact.opted_out}
                          aria-label="Template"
                        >
                          <option value="">Choose an approved template…</option>
                          {templates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.language})
                            </option>
                          ))}
                        </select>
                        {template && (
                          <>
                            {params.map((p, i) => (
                              <Input
                                key={i}
                                value={p}
                                placeholder={`Variable {{${i + 1}}}`}
                                onChange={(e) => setParams((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                              />
                            ))}
                            <p className="whitespace-pre-wrap rounded-xl bg-violet-wash p-3 text-sm">{fillTemplate(template.body, params)}</p>
                          </>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  (quickReplies.length > 0 || aiReady) && (
                    <div className="mb-2.5 flex flex-wrap gap-2">
                      {aiReady && (
                        <button
                          type="button"
                          onClick={() => void draftWithAi()}
                          disabled={drafting || contact.opted_out}
                          className="flex items-center gap-1.5 rounded-full bg-violet px-3 py-1.5 text-[13px] font-semibold text-white shadow-[0_6px_14px_rgba(106,61,245,0.3)] hover:bg-violet-dark disabled:opacity-60"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden /> {drafting ? "Writing…" : "Draft with AI"}
                        </button>
                      )}
                      {quickReplies.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setDraft(r.response_text ?? "")}
                          title={r.response_text ?? undefined}
                          className="rounded-full border border-line bg-white px-3 py-1.5 text-[13px] text-body hover:bg-violet-wash"
                        >
                          /{r.name.toLowerCase().replace(/\s+/g, "-")}
                        </button>
                      ))}
                    </div>
                  )
                )}
                <div className="flex items-center gap-2.5 rounded-2xl border-[1.5px] border-line-strong bg-white py-2 pl-3.5 pr-2">
                  {useTemplate ? (
                    <span className="flex-1 text-sm text-subtle">{template ? "Template ready to send" : "Pick a template above"}</span>
                  ) : (
                    <input
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={contact.opted_out ? "This contact opted out" : "Type a reply"}
                      aria-label="Message"
                      disabled={sending || contact.opted_out}
                      className="min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-faint"
                    />
                  )}
                  {windowOpen && (
                    <button
                      type="button"
                      onClick={() => setTemplateMode(!templateMode)}
                      className="flex flex-none items-center gap-1.5 rounded-[10px] border border-line px-3 py-2 text-[13px] font-semibold text-body hover:bg-violet-wash"
                    >
                      {templateMode ? <PenLine className="h-3.5 w-3.5" aria-hidden /> : <FileText className="h-3.5 w-3.5" aria-hidden />}
                      {templateMode ? "Write" : "Template"}
                    </button>
                  )}
                  <button
                    type="submit"
                    aria-label="Send"
                    disabled={sending || contact.opted_out || (useTemplate ? !template : !draft.trim())}
                    className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-xl bg-mint text-mint-ink shadow-[0_6px_14px_rgba(25,195,125,0.35)] transition hover:brightness-95 disabled:opacity-50 disabled:shadow-none"
                  >
                    <Send className="h-[18px] w-[18px]" />
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* contact panel */}
        <aside aria-label="Contact details" className="hidden min-h-0 flex-col gap-[18px] overflow-y-auto border-l border-line px-5 py-6 min-[1360px]:flex">
          {contact ? (
            <>
              <div className="flex flex-col items-center text-center [perspective:600px]">
                <div
                  aria-hidden
                  className={cn(
                    "cc-orb cc-sphere flex h-[92px] w-[92px] items-center justify-center font-display text-[28px] font-extrabold text-white shadow-[0_18px_30px_rgba(46,22,140,0.22)] [text-shadow:0_2px_6px_rgba(0,0,0,0.25)]",
                    sphereFor(contact.id),
                  )}
                >
                  {nameInitials(contact.name, contact.phone)}
                </div>
                <div className="mt-3.5 font-display text-[19px] font-extrabold">{contactLabel}</div>
                <div className="mt-0.5 text-[13px] text-subtle">+{contact.phone}</div>
                {contact.email && <div className="text-[13px] text-subtle">{contact.email}</div>}
                {contact.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                    {contact.tags.map((t) => (
                      <span key={t} className="rounded-full bg-violet-soft px-2.5 py-1 text-xs font-bold text-violet-dark">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-faint">Stage</div>
                {contact.status === "blocked" ? (
                  <span className="rounded-full bg-coral-soft px-2.5 py-1 text-xs font-bold text-coral-text">Blocked</span>
                ) : (
                  <div className="flex gap-1">
                    {STAGES.map((s, i) => {
                      const current = STAGES.findIndex((x) => x.id === contact.status);
                      return (
                        <div key={s.id} className="flex flex-1 flex-col gap-1.5">
                          <div className={cn("h-1.5 rounded", i <= current ? "bg-violet" : "bg-violet-soft")} />
                          <span className={cn("text-xs", i === current ? "font-bold text-ink" : "text-subtle")}>{s.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {Object.keys(contact.attributes ?? {}).length > 0 && (
                <div>
                  <div className="mb-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-faint">Details</div>
                  <dl className="flex flex-col gap-2 text-[13.5px]">
                    {Object.entries(contact.attributes).map(([k, v]) => (
                      <div key={k} className="flex gap-3">
                        <dt className="text-subtle">{k}</dt>
                        <dd className="ml-auto truncate font-semibold">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              <dl className="flex flex-col gap-2.5 text-[13.5px]">
                <div className="flex">
                  <dt className="text-subtle">Assigned to</dt>
                  <dd className="ml-auto font-semibold">{assignee}</dd>
                </div>
                <div className="flex">
                  <dt className="text-subtle">Marketing opt-in</dt>
                  <dd className={cn("ml-auto font-semibold", contact.opted_out ? "text-coral-text" : "text-mint-dark")}>
                    {contact.opted_out ? "No" : "Yes"}
                  </dd>
                </div>
                <div className="flex">
                  <dt className="text-subtle">Customer since</dt>
                  <dd className="ml-auto font-semibold">{new Date(contact.created_at).toLocaleDateString("en", { month: "short", year: "numeric" })}</dd>
                </div>
              </dl>

              <Link href="/contacts" className="mt-auto text-center text-sm font-semibold text-violet hover:text-violet-dark">
                Open contacts →
              </Link>
            </>
          ) : (
            <p className="text-sm text-subtle">Customer details show here when you open a chat.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
