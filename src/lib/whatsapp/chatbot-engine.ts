/**
 * Chatbot engine: walks a chatbot's React Flow graph ({ nodes, edges }).
 *
 * Node types: trigger, text, button, list, question, delay, condition,
 * handoff, stop. A session pauses on button, list and question nodes and
 * resumes on the contact's next message. A delay node puts the session to sleep
 * and the scheduler (wa_jobs, kind "chatbot_resume") wakes it. Sessions are
 * stored in wa_chatbot_sessions so they survive across serverless instances.
 */

import type { WaChatbot, WaChatbotSession, WaContact } from "./types";
import type { Ctx, OutboundContent } from "./engine";

type FlowNode = { id: string; type?: string; data?: Record<string, unknown> };
type FlowEdge = { source: string; target: string; sourceHandle?: string | null };

interface RunState {
  sessionId: string;
  resumeAt: string | null;
  currentNodeId: string | null;
  waitingVar: string | null;
  waiting: boolean;
  collected: Record<string, string>;
  completed: boolean;
}

const MAX_STEPS = 50;

function nextNodes(nodeId: string, edges: FlowEdge[], nodes: FlowNode[]): FlowNode[] {
  return edges
    .filter((e) => e.source === nodeId)
    .map((e) => nodes.find((n) => n.id === e.target))
    .filter((n): n is FlowNode => !!n);
}

/** Interpolate {{variable}} with answers collected so far. */
function fill(template: string, collected: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => collected[key] ?? "");
}

function keywordsOf(node: FlowNode): string[] {
  const raw = node.data?.keywords;
  if (Array.isArray(raw)) return raw.map((k) => String(k).trim().toLowerCase()).filter(Boolean);
  if (typeof raw === "string") return raw.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);
  return [];
}

const MAX_DELAY_MINUTES = 60 * 24 * 30;

function delayMinutes(node: FlowNode): number {
  const raw = Number(node.data?.minutes ?? 0);
  const unit = String(node.data?.unit ?? "minutes");
  const factor = unit === "hours" ? 60 : unit === "days" ? 1440 : 1;
  return Number.isFinite(raw) && raw > 0 ? Math.min(Math.round(raw * factor), MAX_DELAY_MINUTES) : 0;
}

/** A value a condition can test: an answer collected in this run, or a contact field. */
function lookup(name: string, state: RunState, contact: WaContact): string {
  if (name in state.collected) return state.collected[name];
  if (name === "name") return contact.name ?? "";
  if (name === "phone") return contact.phone;
  if (name === "status") return contact.status;
  if (name === "tags") return contact.tags.join(",");
  if (name.startsWith("attr.")) return contact.attributes?.[name.slice(5)] ?? "";
  return contact.attributes?.[name] ?? "";
}

function evaluateCondition(node: FlowNode, state: RunState, contact: WaContact): boolean {
  const operator = String(node.data?.operator ?? "equals");
  const expected = String(node.data?.value ?? "").trim().toLowerCase();
  if (operator === "has_tag") return contact.tags.some((t) => t.toLowerCase() === expected);
  const actual = lookup(String(node.data?.variable ?? "answer"), state, contact).trim().toLowerCase();
  switch (operator) {
    case "contains":
      return expected !== "" && actual.includes(expected);
    case "not_empty":
      return actual !== "";
    case "is_empty":
      return actual === "";
    case "greater_than":
      return Number(actual) > Number(expected);
    case "less_than":
      return Number(actual) < Number(expected);
    case "equals":
    default:
      return actual === expected;
  }
}

async function send(ctx: Ctx, contact: WaContact, content: OutboundContent): Promise<void> {
  // Imported lazily: engine.ts imports this module.
  const { sendOutbound } = await import("./engine");
  await sendOutbound(ctx, contact, content, "chatbot");
}

async function execute(
  ctx: Ctx,
  contact: WaContact,
  state: RunState,
  node: FlowNode,
  nodes: FlowNode[],
  edges: FlowEdge[],
  steps: { n: number },
): Promise<void> {
  if (state.completed || state.waiting || ++steps.n > MAX_STEPS) return;
  state.currentNodeId = node.id;
  const type = node.type ?? "text";
  const continueAll = async () => {
    for (const next of nextNodes(node.id, edges, nodes)) {
      await execute(ctx, contact, state, next, nodes, edges, steps);
    }
  };

  switch (type) {
    case "text": {
      const text = fill(String(node.data?.text ?? ""), state.collected).trim();
      if (text) await send(ctx, contact, { type: "text", text });
      await continueAll();
      return;
    }
    case "button": {
      const body = fill(String(node.data?.body ?? ""), state.collected).trim() || "Please choose an option";
      const buttons = ((node.data?.buttons as unknown[]) ?? []).map(String).filter(Boolean);
      if (buttons.length >= 1 && buttons.length <= 3) {
        await send(ctx, contact, { type: "buttons", text: body, buttons });
      } else {
        await send(ctx, contact, { type: "text", text: [body, ...buttons.map((b, i) => `${i + 1}. ${b}`)].join("\n") });
      }
      state.waiting = true;
      return;
    }
    case "list": {
      const body = fill(String(node.data?.body ?? ""), state.collected).trim();
      const sections = Array.isArray(node.data?.sections)
        ? (node.data!.sections as Array<{ rows?: Array<{ title: string; description?: string }> }>)
        : null;
      const rows = sections
        ? sections.flatMap((s) => s.rows ?? [])
        : ((node.data?.rows as Array<{ title: string; description?: string }>) ?? []);
      const lines = [body, ...rows.map((r, i) => `${i + 1}. ${r.title}${r.description ? `: ${r.description}` : ""}`)];
      const text = lines.filter(Boolean).join("\n");
      if (text) await send(ctx, contact, { type: "text", text });
      state.waiting = true;
      return;
    }
    case "question": {
      const question = fill(String(node.data?.question ?? node.data?.text ?? ""), state.collected).trim();
      if (question) await send(ctx, contact, { type: "text", text: question });
      state.waitingVar = String(node.data?.variable ?? "answer");
      state.waiting = true;
      return;
    }
    case "stop":
      state.completed = true;
      return;
    case "handoff": {
      const text = fill(String(node.data?.text ?? ""), state.collected).trim();
      if (text) await send(ctx, contact, { type: "text", text });
      await ctx.db
        .from("wa_conversations")
        .update({ needs_human: true, ai_paused: true, handoff_reason: "Chatbot handed over", status: "open" })
        .eq("workspace_id", ctx.workspaceId)
        .eq("contact_id", contact.id);
      state.completed = true;
      return;
    }
    case "condition": {
      const out = edges.filter((e) => e.source === node.id);
      const handled = out.some((e) => e.sourceHandle === "true" || e.sourceHandle === "false");
      const pass = evaluateCondition(node, state, contact);
      const edge = handled ? out.find((e) => e.sourceHandle === (pass ? "true" : "false")) : out[0];
      const next = edge ? nodes.find((n) => n.id === edge.target) : undefined;
      if (next) await execute(ctx, contact, state, next, nodes, edges, steps);
      return;
    }
    case "delay": {
      const minutes = delayMinutes(node);
      if (minutes > 0) {
        const runAt = new Date(Date.now() + minutes * 60_000).toISOString();
        await ctx.db.from("wa_jobs").insert({
          workspace_id: ctx.workspaceId,
          kind: "chatbot_resume",
          payload: { session_id: state.sessionId, node_id: node.id },
          run_at: runAt,
        });
        state.resumeAt = runAt;
        state.waiting = true;
        return;
      }
      await continueAll();
      return;
    }
    case "trigger":
    default:
      await continueAll();
  }
}

/** After a button or list reply, follow the matching branch when edges carry handles. */
function branchFor(node: FlowNode, edges: FlowEdge[], input: string): FlowEdge[] {
  const out = edges.filter((e) => e.source === node.id);
  if (out.length <= 1 || !out.some((e) => e.sourceHandle)) return out;
  const options = ((node.data?.buttons as unknown[]) ?? []).map((b) => String(b).trim().toLowerCase());
  const t = input.trim().toLowerCase();
  let index = options.indexOf(t);
  if (index < 0 && /^\d+$/.test(t)) index = Number(t) - 1;
  if (index < 0) return out;
  const match = out.find((e) => e.sourceHandle != null && new RegExp(`(^|[^0-9])${index}$`).test(e.sourceHandle));
  return match ? [match] : out;
}

/** A question node can keep its answer on the contact, e.g. as their email or city. */
async function saveAnswer(ctx: Ctx, contact: WaContact, node: FlowNode, text: string): Promise<void> {
  const key = String(node.data?.save_to ?? "").trim();
  if (node.type !== "question" || !key) return;
  const value = text.trim().slice(0, 500);
  if (key === "name" || key === "email") {
    await ctx.db.from("wa_contacts").update({ [key]: value, updated_at: new Date().toISOString() }).eq("id", contact.id);
    return;
  }
  const attributes = { ...(contact.attributes ?? {}), [key]: value };
  contact.attributes = attributes;
  await ctx.db.from("wa_contacts").update({ attributes, updated_at: new Date().toISOString() }).eq("id", contact.id);
}

async function saveSession(ctx: Ctx, sessionId: string, state: RunState): Promise<void> {
  await ctx.db
    .from("wa_chatbot_sessions")
    .update({
      current_node_id: state.currentNodeId,
      waiting_var: state.waitingVar,
      resume_at: state.resumeAt,
      collected: state.collected,
      // A run that is not waiting for input has reached the end of the graph.
      completed: state.completed || !state.waiting,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId);
}

/** Returns true when a chatbot handled the message (so auto-replies are skipped). */
export async function runChatbots(ctx: Ctx, contact: WaContact, text: string): Promise<boolean> {
  const { data: active } = await ctx.db
    .from("wa_chatbot_sessions")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("contact_id", contact.id)
    .eq("completed", false)
    .maybeSingle();

  if (active) {
    const session = active as WaChatbotSession;
    // Asleep on a delay step: the scheduler continues it, so this message goes to the other automations.
    if (session.resume_at) return false;
    const { data: bot } = await ctx.db
      .from("wa_chatbots")
      .select("*")
      .eq("workspace_id", ctx.workspaceId)
      .eq("id", session.chatbot_id)
      .maybeSingle();
    const flow = (bot as WaChatbot | null)?.flow as { nodes?: FlowNode[]; edges?: FlowEdge[] } | undefined;
    const nodes = flow?.nodes ?? [];
    const edges = flow?.edges ?? [];
    const current = nodes.find((n) => n.id === session.current_node_id);
    if (!bot || !(bot as WaChatbot).enabled || !current) {
      await ctx.db.from("wa_chatbot_sessions").update({ completed: true }).eq("id", session.id);
    } else {
      const state: RunState = {
        sessionId: session.id,
        resumeAt: null,
        currentNodeId: session.current_node_id,
        waitingVar: null,
        waiting: false,
        collected: { ...(session.collected ?? {}) },
        completed: false,
      };
      if (session.waiting_var) {
        state.collected[session.waiting_var] = text;
        await saveAnswer(ctx, contact, current, text);
      }
      const steps = { n: 0 };
      for (const edge of branchFor(current, edges, text)) {
        const next = nodes.find((n) => n.id === edge.target);
        if (next) await execute(ctx, contact, state, next, nodes, edges, steps);
      }
      await saveSession(ctx, session.id, state);
      return true;
    }
  }

  const { data: bots } = await ctx.db
    .from("wa_chatbots")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("enabled", true)
    .order("created_at", { ascending: true });

  const t = text.trim().toLowerCase();
  for (const bot of (bots as WaChatbot[] | null) ?? []) {
    const flow = bot.flow as { nodes?: FlowNode[]; edges?: FlowEdge[] };
    const nodes = flow?.nodes ?? [];
    const edges = flow?.edges ?? [];
    const trigger = nodes.find((n) => n.type === "trigger");
    if (!trigger) continue;
    const kws = keywordsOf(trigger);
    // A trigger without keywords would capture every message, so it never starts a bot.
    if (!kws.length || !kws.some((k) => (trigger.data?.exactMatch ? t === k : t.includes(k)))) continue;

    const { data: created, error } = await ctx.db
      .from("wa_chatbot_sessions")
      .insert({ workspace_id: ctx.workspaceId, chatbot_id: bot.id, contact_id: contact.id, current_node_id: trigger.id })
      .select("id")
      .single();
    if (error || !created) return false; // a parallel message already started a session
    await ctx.db.from("wa_chatbots").update({ triggered_count: bot.triggered_count + 1 }).eq("id", bot.id);

    const state: RunState = {
      sessionId: created.id as string,
      resumeAt: null,
      currentNodeId: trigger.id,
      waitingVar: null,
      waiting: false,
      collected: {},
      completed: false,
    };
    await execute(ctx, contact, state, trigger, nodes, edges, { n: 0 });
    await saveSession(ctx, created.id as string, state);
    return true;
  }
  return false;
}

/** Wake a session that slept on a delay node. Called by the scheduler. */
export async function resumeChatbot(ctx: Ctx, sessionId: string, nodeId: string): Promise<void> {
  const { data: row } = await ctx.db
    .from("wa_chatbot_sessions")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", sessionId)
    .maybeSingle();
  const session = row as WaChatbotSession | null;
  if (!session || session.completed || !session.resume_at || session.current_node_id !== nodeId) return;

  const [{ data: bot }, { data: contactRow }] = await Promise.all([
    ctx.db.from("wa_chatbots").select("*").eq("workspace_id", ctx.workspaceId).eq("id", session.chatbot_id).maybeSingle(),
    ctx.db.from("wa_contacts").select("*").eq("workspace_id", ctx.workspaceId).eq("id", session.contact_id).maybeSingle(),
  ]);
  const contact = contactRow as WaContact | null;
  const flow = (bot as WaChatbot | null)?.flow as { nodes?: FlowNode[]; edges?: FlowEdge[] } | undefined;
  if (!bot || !(bot as WaChatbot).enabled || !contact || contact.opted_out || contact.status === "blocked") {
    await ctx.db.from("wa_chatbot_sessions").update({ completed: true, resume_at: null }).eq("id", session.id);
    return;
  }
  const nodes = flow?.nodes ?? [];
  const edges = flow?.edges ?? [];
  const state: RunState = {
    sessionId: session.id,
    resumeAt: null,
    currentNodeId: nodeId,
    waitingVar: null,
    waiting: false,
    collected: { ...(session.collected ?? {}) },
    completed: false,
  };
  const steps = { n: 0 };
  for (const next of nextNodes(nodeId, edges, nodes)) {
    await execute(ctx, contact, state, next, nodes, edges, steps);
  }
  await saveSession(ctx, session.id, state);
}
