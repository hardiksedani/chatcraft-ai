"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertCircle, Check, CheckCheck, Clock, FileText, MessageCircle, Search, Send } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { cn, formatRelativeTime } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WaContact, WaConversation, WaMessage, WaTemplate, WorkspaceMember } from "@/lib/whatsapp/types";

type ConversationRow = WaConversation & {
  contact: Pick<WaContact, "id" | "name" | "phone" | "tags" | "status" | "opted_out" | "last_inbound_at"> | null;
};
type Queue = "all" | "me" | "unassigned";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const FALLBACK_POLL_MS = 60_000;

function StatusIcon({ message }: { message: WaMessage }) {
  if (message.direction === "in") return null;
  if (message.status === "failed") return <AlertCircle className="h-3.5 w-3.5 text-red-500" />;
  if (message.status === "read") return <CheckCheck className="h-3.5 w-3.5 text-sky-300" />;
  if (message.status === "delivered") return <CheckCheck className="h-3.5 w-3.5" />;
  if (message.status === "sent") return <Check className="h-3.5 w-3.5" />;
  return <Clock className="h-3.5 w-3.5" />;
}

function fillTemplate(body: string, params: string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n: string) => params[Number(n) - 1] || `{{${n}}}`);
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
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [templateMode, setTemplateMode] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [live, setLive] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<string | null>(null);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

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
    waFetch<{ account: { connected: boolean } }>(`/api/whatsapp/account?workspaceId=${workspaceId}`)
      .then((d) => setConnected(d.account.connected))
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

  async function updateConversation(patch: { assigned_to?: string | null; status?: "open" | "closed" }) {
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

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Every WhatsApp conversation with your customers"
        actions={
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-full", live ? "bg-green-500" : "bg-muted-foreground/40")} />
            {live ? "Live" : "Connecting…"}
          </span>
        }
      />

      {connected === false && (
        <Card className="mb-4 flex flex-col gap-2 border-amber-500/40 bg-amber-500/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span>WhatsApp is not connected yet. Messages will arrive here once you connect a number.</span>
          <Button asChild size="sm" variant="outline">
            <Link href="/settings">Connect WhatsApp</Link>
          </Button>
        </Card>
      )}

      <Card className="grid h-[calc(100vh-14rem)] min-h-[520px] grid-cols-1 overflow-hidden md:grid-cols-[340px_1fr]">
        <div className={cn("flex min-h-0 flex-col border-r", selectedId && "hidden md:flex")}>
          <div className="space-y-2 border-b p-3">
            <div className="flex gap-1">
              {(["all", "me", "unassigned"] as Queue[]).map((q) => (
                <button
                  key={q}
                  onClick={() => setQueue(q)}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm font-medium",
                    queue === q ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  {q === "all" ? "All" : q === "me" ? "Mine" : "Unassigned"}
                </button>
              ))}
              <select
                className="ml-auto rounded-md border bg-background px-2 text-sm"
                value={status}
                onChange={(e) => setStatus(e.target.value as "open" | "closed")}
                aria-label="Conversation status"
              >
                <option value="open">Open</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name or number" className="pl-9" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {visible.length === 0 && (
              <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
                <MessageCircle className="h-8 w-8" />
                No conversations here
              </div>
            )}
            {visible.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={cn(
                  "flex w-full flex-col gap-1 border-b px-4 py-3 text-left transition-colors hover:bg-accent",
                  selectedId === c.id && "bg-accent",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{c.contact?.name || `+${c.contact?.phone ?? ""}`}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeTime(c.last_message_at)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-muted-foreground">{c.last_message_preview}</span>
                  {c.unread > 0 && <Badge className="shrink-0">{c.unread}</Badge>}
                </div>
                {c.assigned_to && <span className="text-xs text-muted-foreground">{memberName(c.assigned_to)}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className={cn("flex min-h-0 flex-col", !selectedId && "hidden md:flex")}>
          {!contact || !selectedId || !conversation ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              Pick a conversation to read and reply
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                <div className="min-w-0">
                  <button className="mr-2 text-sm text-muted-foreground md:hidden" onClick={() => setSelectedId(null)}>
                    Back
                  </button>
                  <span className="font-medium">{contact.name || `+${contact.phone}`}</span>
                  <span className="ml-2 text-sm text-muted-foreground">+{contact.phone}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {contact.opted_out && <Badge variant="warning">Opted out</Badge>}
                  <Badge variant={windowOpen ? "success" : "secondary"}>{windowOpen ? "Reply window open" : "Template only"}</Badge>
                  <select
                    className="rounded-md border bg-background px-2 py-1 text-sm"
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
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void updateConversation({ status: conversation.status === "open" ? "closed" : "open" })}
                  >
                    {conversation.status === "open" ? "Close" : "Reopen"}
                  </Button>
                </div>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto bg-muted/30 p-4">
                {messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[75%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm shadow-sm",
                        m.direction === "out" ? "bg-primary text-primary-foreground" : "bg-background",
                      )}
                    >
                      {m.body}
                      <div className="mt-1 flex items-center justify-end gap-1 text-[11px] opacity-70">
                        {m.via && m.via !== "manual" && <span>{m.via}</span>}
                        <span>{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        <StatusIcon message={m} />
                      </div>
                      {m.error && <div className="mt-1 text-[11px] text-red-200">{m.error}</div>}
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              <form
                className="space-y-2 border-t p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                {useTemplate ? (
                  <div className="space-y-2">
                    {templates.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {windowOpen ? "" : "The 24-hour window is closed, so only an approved template can be sent. "}
                        No approved templates yet. Sync them on the <Link href="/templates" className="underline">Templates</Link> page.
                      </p>
                    ) : (
                      <>
                        <select
                          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                          value={templateId}
                          onChange={(e) => pickTemplate(e.target.value)}
                          disabled={sending || contact.opted_out}
                          aria-label="Template"
                        >
                          <option value="">Choose an approved template…</option>
                          {templates.map((t) => (
                            <option key={t.id} value={t.id}>{t.name} ({t.language})</option>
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
                            <p className="whitespace-pre-wrap rounded-md bg-muted p-2 text-sm">{fillTemplate(template.body, params)}</p>
                          </>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a reply" disabled={sending || contact.opted_out} />
                )}
                <div className="flex justify-between gap-2">
                  {windowOpen ? (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setTemplateMode(!templateMode)}>
                      <FileText /> {templateMode ? "Write a message" : "Use a template"}
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" disabled={sending || contact.opted_out || (useTemplate && !template)}>
                    <Send /> Send
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </Card>
    </>
  );
}
