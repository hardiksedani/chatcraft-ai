"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  Clock,
  GitBranch,
  Hand,
  HelpCircle,
  MessageSquare,
  MousePointerClick,
  Octagon,
  Plus,
  Save,
  Trash2,
  Zap,
} from "lucide-react";
import { Panel, Select, Switch } from "@/components/app/fields";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn, parseListInput } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WaChatbot } from "@/lib/whatsapp/types";

type StepType = "text" | "button" | "question" | "condition" | "delay" | "handoff" | "stop";
type Data = Record<string, unknown>;
interface Step {
  id: string;
  type: StepType | "trigger";
  data: Data;
}
/** links[stepId][handle] = target step id. Handles: next, btn-0..2, true, false. */
type Links = Record<string, Record<string, string>>;

const KINDS: Record<StepType, { label: string; hint: string; icon: typeof Zap; tone: string }> = {
  text: { label: "Send a message", hint: "A text message", icon: MessageSquare, tone: "bg-violet-soft text-violet-dark" },
  button: { label: "Ask with buttons", hint: "Up to 3 reply buttons", icon: MousePointerClick, tone: "bg-sky-soft text-sky-text" },
  question: { label: "Ask a question", hint: "Saves their answer", icon: HelpCircle, tone: "bg-mint-soft text-mint-dark" },
  condition: { label: "Check a condition", hint: "Yes and no paths", icon: GitBranch, tone: "bg-sun-soft text-sun-text" },
  delay: { label: "Wait", hint: "Minutes to days", icon: Clock, tone: "bg-background text-body" },
  handoff: { label: "Hand to a person", hint: "Flags the chat for your team", icon: Hand, tone: "bg-coral-soft text-coral-text" },
  stop: { label: "End", hint: "Finish the chatbot", icon: Octagon, tone: "bg-background text-body" },
};

const OPERATORS = [
  ["equals", "is"],
  ["contains", "contains"],
  ["not_empty", "is filled in"],
  ["is_empty", "is empty"],
  ["greater_than", "is more than"],
  ["less_than", "is less than"],
  ["has_tag", "contact has tag"],
] as const;

function handlesOf(step: Step): { handle: string; label: string }[] {
  if (step.type === "stop" || step.type === "handoff") return [];
  if (step.type === "button") {
    const buttons = ((step.data.buttons as string[]) ?? []).filter(Boolean);
    return buttons.map((b, i) => ({ handle: `btn-${i}`, label: `If they tap “${b}”` }));
  }
  if (step.type === "condition") {
    return [
      { handle: "true", label: "If yes" },
      { handle: "false", label: "If no" },
    ];
  }
  return [{ handle: "next", label: step.type === "trigger" ? "First step" : "Then" }];
}

function fromFlow(flow: WaChatbot["flow"]): { steps: Step[]; links: Links } {
  const nodes = (flow?.nodes ?? []) as { id: string; type?: string; data?: Data }[];
  const edges = (flow?.edges ?? []) as { source: string; target: string; sourceHandle?: string | null }[];
  let steps: Step[] = nodes.map((n) => ({ id: n.id, type: (n.type ?? "text") as Step["type"], data: { ...(n.data ?? {}) } }));
  if (!steps.some((s) => s.type === "trigger")) steps = [{ id: "trigger", type: "trigger", data: { keywords: [] } }, ...steps];
  // Keep the trigger first.
  steps.sort((a, b) => (a.type === "trigger" ? -1 : b.type === "trigger" ? 1 : 0));
  const links: Links = {};
  for (const e of edges) {
    (links[e.source] ??= {})[e.sourceHandle || "next"] = e.target;
  }
  // Older button steps with a single unlabelled link: every button goes there.
  for (const s of steps) {
    if (s.type === "button" && links[s.id]?.next) {
      ((s.data.buttons as string[]) ?? []).forEach((_, i) => (links[s.id][`btn-${i}`] ??= links[s.id].next));
      delete links[s.id].next;
    }
  }
  return { steps, links };
}

function toFlow(steps: Step[], links: Links): WaChatbot["flow"] {
  const ids = new Set(steps.map((s) => s.id));
  const nodes = steps.map((s, i) => ({ id: s.id, type: s.type, position: { x: 0, y: i * 180 }, data: s.data }));
  const edges = steps.flatMap((s) =>
    handlesOf(s)
      .map(({ handle }) => ({ handle, target: links[s.id]?.[handle] }))
      .filter((l): l is { handle: string; target: string } => !!l.target && ids.has(l.target))
      .map(({ handle, target }) => ({
        id: `e-${s.id}-${handle}`,
        source: s.id,
        target,
        ...(handle === "next" ? {} : { sourceHandle: handle }),
      })),
  );
  return { nodes, edges };
}

function newId(): string {
  return `n${Math.random().toString(36).slice(2, 8)}`;
}

function defaults(type: StepType): Data {
  switch (type) {
    case "text":
      return { text: "" };
    case "button":
      return { body: "", buttons: ["Yes", "No"] };
    case "question":
      return { question: "", variable: "answer", save_to: "" };
    case "condition":
      return { variable: "answer", operator: "equals", value: "" };
    case "delay":
      return { minutes: 1, unit: "hours" };
    case "handoff":
      return { text: "Connecting you with our team now." };
    default:
      return {};
  }
}

export default function ChatbotBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const { id: workspaceId } = useCurrentWorkspace();
  const [bot, setBot] = useState<WaChatbot | null>(null);
  const [name, setName] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [links, setLinks] = useState<Links>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!workspaceId || !id) return;
    waFetch<{ chatbot: WaChatbot }>(`/api/whatsapp/chatbots/${id}?workspaceId=${workspaceId}`)
      .then(({ chatbot }) => {
        const parsed = fromFlow(chatbot.flow);
        setBot(chatbot);
        setName(chatbot.name);
        setEnabled(chatbot.enabled);
        setSteps(parsed.steps);
        setLinks(parsed.links);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Could not load the chatbot"));
  }, [id, workspaceId]);

  const variables = useMemo(() => {
    const fromQuestions = steps.filter((s) => s.type === "question").map((s) => String(s.data.variable || "answer"));
    return Array.from(new Set([...fromQuestions, "name", "tags", "status"]));
  }, [steps]);

  function change(fn: () => void) {
    fn();
    setDirty(true);
  }

  function updateData(stepId: string, patch: Data) {
    change(() => setSteps((prev) => prev.map((s) => (s.id === stepId ? { ...s, data: { ...s.data, ...patch } } : s))));
  }

  function link(stepId: string, handle: string, target: string) {
    change(() =>
      setLinks((prev) => {
        const next = { ...prev, [stepId]: { ...(prev[stepId] ?? {}) } };
        if (target) next[stepId][handle] = target;
        else delete next[stepId][handle];
        return next;
      }),
    );
  }

  function addStep(type: StepType) {
    const step: Step = { id: newId(), type, data: defaults(type) };
    change(() => {
      // Link the last step that has an open "next" to the new one, so simple flows build themselves.
      const last = [...steps].reverse().find((s) => handlesOf(s).some((h) => h.handle === "next"));
      if (last && !links[last.id]?.next) setLinks((prev) => ({ ...prev, [last.id]: { ...(prev[last.id] ?? {}), next: step.id } }));
      setSteps((prev) => [...prev, step]);
    });
    setTimeout(() => document.getElementById(`step-${step.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }

  function removeStep(stepId: string) {
    change(() => {
      setSteps((prev) => prev.filter((s) => s.id !== stepId));
      setLinks((prev) => {
        const next: Links = {};
        for (const [src, handles] of Object.entries(prev)) {
          if (src === stepId) continue;
          next[src] = Object.fromEntries(Object.entries(handles).filter(([, t]) => t !== stepId));
        }
        return next;
      });
    });
  }

  async function save() {
    if (!workspaceId || !bot) return;
    const trigger = steps.find((s) => s.type === "trigger");
    if (enabled && !(trigger?.data.keywords as string[] | undefined)?.length) {
      toast.error("Add at least one keyword that starts this chatbot");
      return;
    }
    setSaving(true);
    try {
      const data = await waFetch<{ chatbot: WaChatbot }>(`/api/whatsapp/chatbots/${bot.id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, name, enabled, flow: toFlow(steps, links) }),
      });
      setBot(data.chatbot);
      setDirty(false);
      toast.success("Chatbot saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  const numberOf = (stepId: string) => steps.findIndex((s) => s.id === stepId);
  const label = (s: Step) => (s.type === "trigger" ? "Start" : `${numberOf(s.id)}. ${KINDS[s.type as StepType]?.label ?? s.type}`);

  if (!bot) {
    return <div className="h-[60vh] animate-pulse rounded-3xl border border-line bg-white" />;
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link href="/automations" className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-body hover:text-ink" aria-label="Back to automations">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wide text-violet">Chatbot builder</p>
          <input
            aria-label="Chatbot name"
            value={name}
            onChange={(e) => change(() => setName(e.target.value))}
            className="w-full bg-transparent font-display text-2xl font-extrabold tracking-tight text-ink outline-none focus:ring-0"
          />
        </div>
        <Switch checked={enabled} onChange={(v) => change(() => setEnabled(v))} label={enabled ? "Live" : "Off"} />
        <Button onClick={() => void save()} disabled={saving || !dirty}>
          <Save className="h-4 w-4" /> {saving ? "Saving…" : dirty ? "Save" : "Saved"}
        </Button>
      </div>

      <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Canvas */}
        <div className="cc-dots min-w-0 rounded-3xl border border-line p-4 sm:p-6">
          <ol className="mx-auto flex max-w-[640px] flex-col items-stretch">
            {steps.map((step, i) => {
              const kind = step.type === "trigger" ? null : KINDS[step.type as StepType];
              const Icon = kind?.icon ?? Zap;
              const others = steps.filter((s) => s.id !== step.id && s.type !== "trigger");
              return (
                <li key={step.id} id={`step-${step.id}`} className="flex flex-col items-center">
                  {i > 0 && <span aria-hidden className="h-6 w-0.5 bg-line-strong" />}
                  <div className={cn("w-full rounded-[22px] border bg-white p-4 shadow-[0_10px_24px_rgba(46,22,140,0.07)]", step.type === "trigger" ? "border-violet/40" : "border-line")}>
                    <div className="mb-3 flex items-center gap-2.5">
                      <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", kind?.tone ?? "bg-violet text-white")}>
                        <Icon className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <span className="font-semibold text-ink">{label(step)}</span>
                      {step.type !== "trigger" && (
                        <Button variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label={`Delete step ${numberOf(step.id)}`} onClick={() => removeStep(step.id)}>
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                    <StepFields step={step} variables={variables} onChange={(patch) => updateData(step.id, patch)} />
                    {handlesOf(step).length > 0 && (
                      <div className="mt-3 space-y-2 border-t border-dashed border-line pt-3">
                        {handlesOf(step).map(({ handle, label: hl }) => (
                          <div key={handle} className="flex items-center gap-2 text-[13px]">
                            <span className="w-[130px] flex-none truncate text-subtle" title={hl}>{hl}</span>
                            <Select
                              className="h-9"
                              aria-label={`${label(step)}: ${hl}`}
                              value={links[step.id]?.[handle] ?? ""}
                              onChange={(e) => link(step.id, handle, e.target.value)}
                            >
                              <option value="">{step.type === "button" || step.type === "condition" ? "End here" : "End the chatbot"}</option>
                              {others.map((o) => (
                                <option key={o.id} value={o.id}>
                                  Go to {label(o)}
                                </option>
                              ))}
                            </Select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mx-auto mt-6 max-w-[640px] rounded-[22px] border border-dashed border-violet/40 bg-white/80 p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
              <Plus className="h-4 w-4 text-violet" /> Add a step
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(KINDS) as StepType[]).map((t) => {
                const k = KINDS[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => addStep(t)}
                    className="cc-lift flex flex-col items-start gap-1.5 rounded-2xl border border-line bg-white p-3 text-left"
                  >
                    <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", k.tone)}>
                      <k.icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="text-[13px] font-semibold text-ink">{k.label}</span>
                    <span className="text-xs text-subtle">{k.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Preview */}
        <div className="space-y-[18px]">
          <Panel title="Preview" description="The first path through your chatbot, as the customer sees it.">
            <Preview steps={steps} links={links} />
          </Panel>
          <Panel title="How it runs">
            <ul className="space-y-2 text-[13px] text-body">
              <li>It starts when a message matches one of the start keywords.</li>
              <li>Button and question steps wait for the customer&apos;s reply.</li>
              <li>Use {"{{answer}}"} or any saved variable in later messages.</li>
              <li>Wait steps need the per-minute scheduler to be set up.</li>
              <li>“Hand to a person” flags the chat in the inbox and pauses AI replies.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}

function StepFields({ step, variables, onChange }: { step: Step; variables: string[]; onChange: (patch: Data) => void }) {
  const d = step.data;
  switch (step.type) {
    case "trigger":
      return (
        <div className="space-y-2">
          <Label htmlFor={`kw-${step.id}`}>Start keywords (comma separated)</Label>
          <Input
            id={`kw-${step.id}`}
            defaultValue={((d.keywords as string[]) ?? []).join(", ")}
            onChange={(e) => onChange({ keywords: parseListInput(e.target.value).map((k) => k.toLowerCase()) })}
            placeholder="menu, hi, order"
          />
          <label className="flex items-center gap-2 text-[13px] text-body">
            <input type="checkbox" checked={!!d.exactMatch} onChange={(e) => onChange({ exactMatch: e.target.checked })} />
            Only when the whole message is the keyword
          </label>
        </div>
      );
    case "text":
    case "handoff":
      return (
        <Textarea
          aria-label="Message"
          rows={3}
          value={String(d.text ?? "")}
          onChange={(e) => onChange({ text: e.target.value })}
          placeholder={step.type === "handoff" ? "Message before handing over (optional)" : "Hi {{name}}! How can we help?"}
        />
      );
    case "button": {
      const buttons = ((d.buttons as string[]) ?? []).slice(0, 3);
      return (
        <div className="space-y-2">
          <Textarea aria-label="Question" rows={2} value={String(d.body ?? "")} onChange={(e) => onChange({ body: e.target.value })} placeholder="What would you like to do?" />
          <div className="flex flex-wrap gap-2">
            {buttons.map((b, i) => (
              <div key={i} className="flex items-center gap-1">
                <Input
                  aria-label={`Button ${i + 1}`}
                  className="h-9 w-[150px]"
                  maxLength={20}
                  value={b}
                  onChange={(e) => onChange({ buttons: buttons.map((x, j) => (j === i ? e.target.value : x)) })}
                />
                {buttons.length > 1 && (
                  <button type="button" className="text-xs text-subtle hover:text-coral-text" aria-label={`Remove button ${i + 1}`} onClick={() => onChange({ buttons: buttons.filter((_, j) => j !== i) })}>
                    ✕
                  </button>
                )}
              </div>
            ))}
            {buttons.length < 3 && (
              <Button type="button" variant="outline" size="sm" onClick={() => onChange({ buttons: [...buttons, `Option ${buttons.length + 1}`] })}>
                <Plus className="h-4 w-4" /> Button
              </Button>
            )}
          </div>
          <p className="text-xs text-subtle">WhatsApp allows up to 3 buttons of 20 characters.</p>
        </div>
      );
    }
    case "question":
      return (
        <div className="space-y-2">
          <Textarea aria-label="Question" rows={2} value={String(d.question ?? "")} onChange={(e) => onChange({ question: e.target.value })} placeholder="What's your email address?" />
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`var-${step.id}`} className="text-xs">Save answer as</Label>
              <Input id={`var-${step.id}`} className="h-9" value={String(d.variable ?? "")} onChange={(e) => onChange({ variable: e.target.value.replace(/[^\w]/g, "") })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`save-${step.id}`} className="text-xs">Also keep on the contact</Label>
              <Select id={`save-${step.id}`} className="h-9" value={String(d.save_to ?? "")} onChange={(e) => onChange({ save_to: e.target.value })}>
                <option value="">No</option>
                <option value="name">As their name</option>
                <option value="email">As their email</option>
                <option value={String(d.variable || "answer")}>As a contact field</option>
              </Select>
            </div>
          </div>
        </div>
      );
    case "condition":
      return (
        <div className="grid gap-2 sm:grid-cols-3">
          {d.operator !== "has_tag" && (
            <Select aria-label="Variable" className="h-9" value={String(d.variable ?? "answer")} onChange={(e) => onChange({ variable: e.target.value })}>
              {variables.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          )}
          <Select aria-label="Operator" className="h-9" value={String(d.operator ?? "equals")} onChange={(e) => onChange({ operator: e.target.value })}>
            {OPERATORS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          {!["not_empty", "is_empty"].includes(String(d.operator)) && (
            <Input aria-label="Value" className="h-9" value={String(d.value ?? "")} onChange={(e) => onChange({ value: e.target.value })} placeholder="Value" />
          )}
        </div>
      );
    case "delay":
      return (
        <div className="flex items-center gap-2 text-sm text-body">
          Wait
          <Input aria-label="Wait for" type="number" min={1} className="h-9 w-24" value={Number(d.minutes ?? 1)} onChange={(e) => onChange({ minutes: Number(e.target.value) })} />
          <Select aria-label="Unit" className="h-9 w-auto" value={String(d.unit ?? "minutes")} onChange={(e) => onChange({ unit: e.target.value })}>
            <option value="minutes">minutes</option>
            <option value="hours">hours</option>
            <option value="days">days</option>
          </Select>
          then continue
        </div>
      );
    default:
      return <p className="text-sm text-subtle">The chatbot ends here.</p>;
  }
}

function Preview({ steps, links }: { steps: Step[]; links: Links }) {
  const items: { kind: "bot" | "user" | "note"; text: string; buttons?: string[] }[] = [];
  const byId = new Map(steps.map((s) => [s.id, s]));
  const trigger = steps.find((s) => s.type === "trigger");
  const keyword = ((trigger?.data.keywords as string[]) ?? [])[0];
  items.push({ kind: "user", text: keyword || "(start keyword)" });
  let current = trigger ? byId.get(links[trigger.id]?.next ?? "") : undefined;
  const seen = new Set<string>();
  while (current && !seen.has(current.id) && items.length < 16) {
    seen.add(current.id);
    const d = current.data;
    let nextHandle = "next";
    if (current.type === "text") items.push({ kind: "bot", text: String(d.text || "…") });
    if (current.type === "button") {
      const buttons = ((d.buttons as string[]) ?? []).filter(Boolean);
      items.push({ kind: "bot", text: String(d.body || "…"), buttons });
      if (buttons[0]) items.push({ kind: "user", text: buttons[0] });
      nextHandle = "btn-0";
    }
    if (current.type === "question") {
      items.push({ kind: "bot", text: String(d.question || "…") });
      items.push({ kind: "user", text: "(their answer)" });
    }
    if (current.type === "delay") items.push({ kind: "note", text: `Waits ${d.minutes ?? 1} ${d.unit ?? "minutes"}` });
    if (current.type === "condition") {
      items.push({ kind: "note", text: `Checks ${d.operator === "has_tag" ? "tag" : d.variable} → yes path` });
      nextHandle = "true";
    }
    if (current.type === "handoff") {
      if (d.text) items.push({ kind: "bot", text: String(d.text) });
      items.push({ kind: "note", text: "Handed to your team" });
      break;
    }
    if (current.type === "stop") break;
    current = byId.get(links[current.id]?.[nextHandle] ?? "");
  }

  return (
    <div className="cc-chat-wall space-y-2 rounded-2xl p-3">
      {items.map((it, i) =>
        it.kind === "note" ? (
          <p key={i} className="mx-auto w-fit rounded-full bg-white/90 px-3 py-1 text-[11.5px] font-semibold text-subtle">{it.text}</p>
        ) : (
          <div key={i} className={cn("flex", it.kind === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] shadow-sm",
                it.kind === "user" ? "rounded-br-md bg-bubble-out text-ink" : "rounded-bl-md bg-white text-ink",
              )}
            >
              {it.text}
              {it.buttons?.length ? (
                <div className="mt-2 space-y-1 border-t border-line pt-2">
                  {it.buttons.map((b) => (
                    <div key={b} className="text-center text-[12.5px] font-semibold text-sky-text">{b}</div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ),
      )}
    </div>
  );
}
