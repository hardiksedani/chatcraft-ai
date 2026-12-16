import { str, strList } from "./http";

/** Build a wa_auto_replies row from user input. Returns an error string when invalid. */
export function autoReplyFields(body: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 120);
    if (!name) return "name is required";
    out.name = name;
  }
  if (typeof body.enabled === "boolean") out.enabled = body.enabled;
  if (body.trigger_type === "keyword" || body.trigger_type === "default") out.trigger_type = body.trigger_type;
  if (["contains", "exact", "starts_with"].includes(body.match_type as string)) out.match_type = body.match_type;
  const keywords = strList(body.keywords, 50);
  if (keywords) out.keywords = keywords.map((k) => k.toLowerCase());
  if (body.response_type === "text" || body.response_type === "template") out.response_type = body.response_type;
  if ("response_text" in body) out.response_text = str(body.response_text, 4096) ?? null;
  if ("response_template" in body) out.response_template = str(body.response_template, 512) ?? null;
  if (typeof body.priority === "number" && Number.isFinite(body.priority)) out.priority = Math.round(body.priority);

  if (!partial) {
    const trigger = (out.trigger_type as string) ?? "keyword";
    if (trigger === "keyword" && !(out.keywords as string[] | undefined)?.length) return "Add at least one keyword";
    const type = (out.response_type as string) ?? "text";
    if (type === "text" && !out.response_text) return "response_text is required";
    if (type === "template" && !out.response_template) return "response_template is required";
  }
  return out;
}

/** Light shape check for a chatbot graph. */
export function chatbotFlow(value: unknown): { nodes: unknown[]; edges: unknown[] } | string {
  if (!value || typeof value !== "object") return "flow must be an object with nodes and edges";
  const flow = value as { nodes?: unknown; edges?: unknown };
  if (!Array.isArray(flow.nodes) || !Array.isArray(flow.edges)) return "flow must have nodes and edges arrays";
  if (flow.nodes.length > 200 || flow.edges.length > 400) return "flow is too large";
  if (JSON.stringify(flow).length > 200_000) return "flow is too large";
  return { nodes: flow.nodes, edges: flow.edges };
}
