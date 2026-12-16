"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bot, Pencil, Plus, Sparkles, Trash2, Zap } from "lucide-react";
import { Switch } from "@/components/app/fields";
import { PageHeader } from "@/components/layout/page-header";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { parseListInput } from "@/lib/utils";
import type { WaAutoReply, WaChatbot, WaSettings } from "@/lib/whatsapp/types";

const EMPTY_RULE = {
  name: "",
  trigger_type: "keyword" as WaAutoReply["trigger_type"],
  keywords: "",
  match_type: "contains" as WaAutoReply["match_type"],
  response_type: "text" as WaAutoReply["response_type"],
  response_text: "",
  response_template: "",
};

export default function WhatsAppAutomationsPage() {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const [rules, setRules] = useState<WaAutoReply[]>([]);
  const [chatbots, setChatbots] = useState<WaChatbot[]>([]);
  const [settings, setSettings] = useState<WaSettings | null>(null);
  const [form, setForm] = useState(EMPTY_RULE);
  const [saving, setSaving] = useState(false);
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [aiForm, setAiForm] = useState({ ai_instructions: "", ai_knowledge: "", ai_handoff_message: "" });
  const router = useRouter();

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const [r, b, a] = await Promise.all([
        waFetch<{ rules: WaAutoReply[] }>(`/api/whatsapp/auto-replies?workspaceId=${workspaceId}`),
        waFetch<{ chatbots: WaChatbot[] }>(`/api/whatsapp/chatbots?workspaceId=${workspaceId}`),
        waFetch<{ settings: WaSettings; ai?: { available: boolean } }>(`/api/whatsapp/account?workspaceId=${workspaceId}`),
      ]);
      setRules(r.rules);
      setChatbots(b.chatbots);
      setSettings(a.settings);
      setAiAvailable(a.ai?.available ?? false);
      setAiForm({
        ai_instructions: a.settings.ai_instructions ?? "",
        ai_knowledge: a.settings.ai_knowledge ?? "",
        ai_handoff_message: a.settings.ai_handoff_message ?? "",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load automations");
    }
  }, [workspaceId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function saveSettings(patch: Partial<WaSettings>) {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ settings: WaSettings }>("/api/whatsapp/settings", {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, ...patch }),
      });
      setSettings(data.settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    }
  }

  async function addRule(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSaving(true);
    try {
      await waFetch("/api/whatsapp/auto-replies", {
        method: "POST",
        body: JSON.stringify({ workspaceId, ...form, keywords: parseListInput(form.keywords) }),
      });
      setForm(EMPTY_RULE);
      toast.success("Auto-reply added");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add rule");
    } finally {
      setSaving(false);
    }
  }

  async function toggleRule(rule: WaAutoReply) {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ rule: WaAutoReply }>(`/api/whatsapp/auto-replies/${rule.id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, enabled: !rule.enabled }),
      });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? data.rule : r)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update rule");
    }
  }

  async function deleteRule(rule: WaAutoReply) {
    if (!workspaceId || !window.confirm(`Delete "${rule.name}"?`)) return;
    try {
      await waFetch(`/api/whatsapp/auto-replies/${rule.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete rule");
    }
  }

  async function newChatbot() {
    if (!workspaceId) return;
    try {
      const { chatbot } = await waFetch<{ chatbot: WaChatbot }>("/api/whatsapp/chatbots", {
        method: "POST",
        body: JSON.stringify({
          workspaceId,
          name: "New chatbot",
          flow: {
            nodes: [
              { id: "trigger", type: "trigger", position: { x: 0, y: 0 }, data: { keywords: [] } },
              { id: "welcome", type: "text", position: { x: 0, y: 180 }, data: { text: "Hi {{name}}! Thanks for messaging us." } },
            ],
            edges: [{ id: "e-trigger-next", source: "trigger", target: "welcome" }],
          },
        }),
      });
      router.push(`/automations/chatbots/${chatbot.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create a chatbot");
    }
  }

  async function deleteChatbot(bot: WaChatbot) {
    if (!workspaceId || !window.confirm(`Delete "${bot.name}"?`)) return;
    try {
      await waFetch(`/api/whatsapp/chatbots/${bot.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      setChatbots((prev) => prev.filter((b) => b.id !== bot.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the chatbot");
    }
  }

  async function saveAi(e: React.FormEvent) {
    e.preventDefault();
    await saveSettings(aiForm);
    toast.success("AI settings saved");
  }

  async function toggleChatbot(bot: WaChatbot) {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ chatbot: WaChatbot }>(`/api/whatsapp/chatbots/${bot.id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, enabled: !bot.enabled }),
      });
      setChatbots((prev) => prev.map((b) => (b.id === bot.id ? data.chatbot : b)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update chatbot");
    }
  }

  return (
    <>
      <PageHeader
        title="Automations"
        description="Replies that go out automatically, in this order: opt-out, chatbots, keyword replies, AI, the default reply"
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Zap className="h-5 w-5" /> Auto-replies</CardTitle>
              <CardDescription>
                The first keyword rule that matches replies. A &quot;default&quot; rule answers anything else.
              </CardDescription>
              {settings && (
                <label className="flex items-center gap-2 pt-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.auto_reply_enabled}
                    disabled={role === "agent"}
                    onChange={(e) => void saveSettings({ auto_reply_enabled: e.target.checked })}
                  />
                  Auto-replies on
                </label>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {rules.length === 0 && <p className="text-sm text-muted-foreground">No auto-replies yet.</p>}
              {rules.map((rule) => (
                <div key={rule.id} className="flex items-start justify-between gap-4 rounded-lg border p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{rule.name}</span>
                      <Badge variant={rule.enabled ? "success" : "secondary"}>{rule.enabled ? "On" : "Off"}</Badge>
                      <span className="text-xs text-muted-foreground">Used {rule.triggered_count} times</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {rule.trigger_type === "default"
                        ? "Any message that no other rule answers"
                        : `${rule.match_type.replace("_", " ")}: ${rule.keywords.join(", ")}`}
                    </p>
                    <p className="truncate text-sm">
                      {rule.response_type === "template" ? `Template: ${rule.response_template}` : rule.response_text}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="outline" size="sm" onClick={() => void toggleRule(rule)}>
                      {rule.enabled ? "Turn off" : "Turn on"}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => void deleteRule(rule)} aria-label="Delete rule">
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Bot className="h-5 w-5" /> Chatbots</CardTitle>
              <CardDescription>
                Multi-step conversations that start on a keyword: menus, lead capture, FAQs, hand-offs.
              </CardDescription>
              <div className="pt-2">
                <Button size="sm" onClick={() => void newChatbot()}>
                  <Plus className="h-4 w-4" /> New chatbot
                </Button>
              </div>
              {settings && (
                <label className="flex items-center gap-2 pt-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.chatbots_enabled}
                    disabled={role === "agent"}
                    onChange={(e) => void saveSettings({ chatbots_enabled: e.target.checked })}
                  />
                  Chatbots on
                </label>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {chatbots.length === 0 && <p className="text-sm text-muted-foreground">No chatbots yet.</p>}
              {chatbots.map((bot) => (
                <div key={bot.id} className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div>
                    <span className="font-medium">{bot.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {bot.flow.nodes.length} steps, started {bot.triggered_count} times
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Badge variant={bot.enabled ? "success" : "secondary"}>{bot.enabled ? "On" : "Off"}</Badge>
                    <Button variant="outline" size="sm" onClick={() => void toggleChatbot(bot)}>
                      {bot.enabled ? "Turn off" : "Turn on"}
                    </Button>
                    <Button asChild variant="ghost" size="icon" aria-label={`Edit ${bot.name}`}>
                      <Link href={`/automations/chatbots/${bot.id}`}>
                        <Pencil />
                      </Link>
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${bot.name}`} onClick={() => void deleteChatbot(bot)}>
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-violet" /> AI replies</CardTitle>
              <CardDescription>
                Claude answers messages that no chatbot or keyword reply handled, using what you write below. When it
                can&apos;t help, or the customer asks for a person, it hands the chat to your team.
              </CardDescription>
              {settings && (
                <div className="pt-2">
                  <Switch
                    checked={settings.ai_enabled}
                    disabled={role === "agent" || aiAvailable === false}
                    onChange={(v) => void saveSettings({ ai_enabled: v })}
                    label={settings.ai_enabled ? "AI replies on" : "AI replies off"}
                  />
                </div>
              )}
              {aiAvailable === false && (
                <p className="rounded-xl bg-sun-soft px-3 py-2 text-sm text-sun-text">
                  AI is not set up on the server yet. Add <code className="font-mono">ANTHROPIC_API_KEY</code> to turn it on.
                </p>
              )}
            </CardHeader>
            <CardContent>
              <form onSubmit={saveAi} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="ai-instructions">How it should talk</Label>
                  <Textarea
                    id="ai-instructions"
                    rows={3}
                    disabled={role === "agent"}
                    value={aiForm.ai_instructions}
                    onChange={(e) => setAiForm({ ...aiForm, ai_instructions: e.target.value })}
                    placeholder="Friendly and short. Reply in Hindi when the customer writes in Hindi. Never offer discounts."
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ai-knowledge">What it should know</Label>
                  <Textarea
                    id="ai-knowledge"
                    rows={7}
                    disabled={role === "agent"}
                    value={aiForm.ai_knowledge}
                    onChange={(e) => setAiForm({ ...aiForm, ai_knowledge: e.target.value })}
                    placeholder={"Opening hours, prices, delivery areas, return policy, FAQs…"}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ai-handoff">Message when handing to a person</Label>
                  <Input
                    id="ai-handoff"
                    disabled={role === "agent"}
                    value={aiForm.ai_handoff_message}
                    onChange={(e) => setAiForm({ ...aiForm, ai_handoff_message: e.target.value })}
                  />
                </div>
                {role !== "agent" && <Button type="submit">Save AI settings</Button>}
              </form>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>New auto-reply</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={addRule} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="rule-name">Name</Label>
                <Input id="rule-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Pricing question" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="trigger">When</Label>
                <select
                  id="trigger"
                  className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                  value={form.trigger_type}
                  onChange={(e) => setForm({ ...form, trigger_type: e.target.value as WaAutoReply["trigger_type"] })}
                >
                  <option value="keyword">A message has a keyword</option>
                  <option value="default">Any other message (default)</option>
                </select>
              </div>
              {form.trigger_type === "keyword" && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="keywords">Keywords (comma separated)</Label>
                    <Input id="keywords" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} placeholder="price, cost, plans" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="match">Match</Label>
                    <select
                      id="match"
                      className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                      value={form.match_type}
                      onChange={(e) => setForm({ ...form, match_type: e.target.value as WaAutoReply["match_type"] })}
                    >
                      <option value="contains">Message contains the keyword</option>
                      <option value="exact">Message is exactly the keyword</option>
                      <option value="starts_with">Message starts with the keyword</option>
                    </select>
                  </div>
                </>
              )}
              <div className="space-y-1">
                <Label htmlFor="response-type">Reply with</Label>
                <select
                  id="response-type"
                  className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                  value={form.response_type}
                  onChange={(e) => setForm({ ...form, response_type: e.target.value as WaAutoReply["response_type"] })}
                >
                  <option value="text">A text message</option>
                  <option value="template">An approved template</option>
                </select>
              </div>
              {form.response_type === "text" ? (
                <div className="space-y-1">
                  <Label htmlFor="reply">Reply</Label>
                  <Textarea id="reply" rows={4} value={form.response_text} onChange={(e) => setForm({ ...form, response_text: e.target.value })} />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="template">Template name</Label>
                  <Input id="template" value={form.response_template} onChange={(e) => setForm({ ...form, response_template: e.target.value })} />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={saving}>Add auto-reply</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
