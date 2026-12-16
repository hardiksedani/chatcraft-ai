"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { MessageCircle, Send, Search, CheckCheck, Check, AlertCircle, Clock } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import { cn, formatRelativeTime } from "@/lib/utils";
import type { WaContact, WaConversation, WaMessage } from "@/lib/whatsapp/types";

type ConversationRow = WaConversation & {
  contact: Pick<WaContact, "id" | "name" | "phone" | "tags" | "status" | "opted_out" | "last_inbound_at"> | null;
};

const WINDOW_MS = 24 * 60 * 60 * 1000;

function StatusIcon({ message }: { message: WaMessage }) {
  if (message.direction === "in") return null;
  if (message.status === "failed") return <AlertCircle className="h-3.5 w-3.5 text-red-500" />;
  if (message.status === "read") return <CheckCheck className="h-3.5 w-3.5 text-sky-500" />;
  if (message.status === "delivered") return <CheckCheck className="h-3.5 w-3.5" />;
  if (message.status === "sent") return <Check className="h-3.5 w-3.5" />;
  return <Clock className="h-3.5 w-3.5" />;
}

export default function WhatsAppInboxPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [contact, setContact] = useState<WaContact | null>(null);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ conversations: ConversationRow[] }>(
        `/api/whatsapp/conversations?workspaceId=${workspaceId}`,
      );
      setConversations(data.conversations);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load conversations");
    }
  }, [workspaceId]);

  const loadThread = useCallback(
    async (id: string) => {
      if (!workspaceId) return;
      try {
        const data = await waFetch<{ conversation: ConversationRow & { contact: WaContact }; messages: WaMessage[] }>(
          `/api/whatsapp/conversations/${id}?workspaceId=${workspaceId}`,
        );
        setMessages(data.messages);
        setContact(data.conversation.contact);
        setCheckedAt(Date.now());
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load messages");
      }
    },
    [workspaceId],
  );

  useEffect(() => {
    if (!workspaceId) return;
    const first = setTimeout(() => void loadConversations(), 0);
    waFetch<{ account: { connected: boolean } }>(`/api/whatsapp/account?workspaceId=${workspaceId}`)
      .then((d) => setConnected(d.account.connected))
      .catch(() => setConnected(false));
    // Phase 1 refreshes by polling; Supabase Realtime replaces this in phase 2.
    const timer = setInterval(() => void loadConversations(), 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [workspaceId, loadConversations]);

  useEffect(() => {
    if (!selectedId) return;
    const first = setTimeout(() => void loadThread(selectedId), 0);
    const timer = setInterval(() => void loadThread(selectedId), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [selectedId, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const windowOpen =
    !!contact?.last_inbound_at && checkedAt - new Date(contact.last_inbound_at).getTime() < WINDOW_MS;

  async function send() {
    if (!workspaceId || !contact) return;
    const useTemplate = !windowOpen;
    if (useTemplate ? !templateName.trim() : !draft.trim()) return;
    setSending(true);
    try {
      const data = await waFetch<{ message: WaMessage }>("/api/whatsapp/messages", {
        method: "POST",
        body: JSON.stringify(
          useTemplate
            ? { workspaceId, contactId: contact.id, template: { name: templateName.trim() } }
            : { workspaceId, contactId: contact.id, text: draft.trim() },
        ),
      });
      setMessages((prev) => [...prev, data.message]);
      setDraft("");
      void loadConversations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Send failed");
    } finally {
      setSending(false);
    }
  }

  const visible = conversations.filter((c) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (c.contact?.name ?? "").toLowerCase().includes(q) || (c.contact?.phone ?? "").includes(q);
  });

  return (
    <>
      <PageHeader title="Inbox" description="Every WhatsApp conversation with your customers" />

      {connected === false && (
        <Card className="mb-4 flex flex-col gap-2 border-amber-500/40 bg-amber-500/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span>WhatsApp is not connected yet. Messages will arrive here once you connect a number.</span>
          <Button asChild size="sm" variant="outline">
            <Link href="/settings">Connect WhatsApp</Link>
          </Button>
        </Card>
      )}

      <Card className="grid h-[calc(100vh-16rem)] min-h-[480px] grid-cols-1 overflow-hidden md:grid-cols-[320px_1fr]">
        <div className={cn("flex min-h-0 flex-col border-r", selectedId && "hidden md:flex")}>
          <div className="border-b p-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name or number" className="pl-9" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {visible.length === 0 && (
              <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
                <MessageCircle className="h-8 w-8" />
                No conversations yet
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
              </button>
            ))}
          </div>
        </div>

        <div className={cn("flex min-h-0 flex-col", !selectedId && "hidden md:flex")}>
          {!contact || !selectedId ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              Pick a conversation to read and reply
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                <div className="min-w-0">
                  <button className="mr-2 text-sm text-muted-foreground md:hidden" onClick={() => setSelectedId(null)}>
                    Back
                  </button>
                  <span className="font-medium">{contact.name || `+${contact.phone}`}</span>
                  <span className="ml-2 text-sm text-muted-foreground">+{contact.phone}</span>
                </div>
                <div className="flex gap-2">
                  {contact.opted_out && <Badge variant="warning">Opted out</Badge>}
                  <Badge variant={windowOpen ? "success" : "secondary"}>{windowOpen ? "Reply window open" : "Template only"}</Badge>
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
                className="flex gap-2 border-t p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                {windowOpen ? (
                  <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a reply" disabled={sending || contact.opted_out} />
                ) : (
                  <Input
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="Approved template name (the 24-hour window is closed)"
                    disabled={sending || contact.opted_out}
                  />
                )}
                <Button type="submit" disabled={sending || contact.opted_out}>
                  <Send /> Send
                </Button>
              </form>
            </>
          )}
        </div>
      </Card>
    </>
  );
}
