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

const RATE_MIN = 1;
const RATE_MAX = 1000;

/** Build a wa_campaigns row from user input. */
export function campaignFields(body: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 120);
    if (!name) return "Give the campaign a name";
    out.name = name;
  }
  if (!partial || "template_name" in body) {
    const template = str(body.template_name, 512);
    if (!template) return "Pick an approved template";
    out.template_name = template;
  }
  if ("template_language" in body) out.template_language = str(body.template_language, 15) ?? null;
  if ("params" in body) out.params = (strList(body.params, 20) ?? []).map((p) => p.slice(0, 1000));
  if ("audience" in body) {
    const a = (body.audience ?? {}) as Record<string, unknown>;
    out.audience = { tags: (strList(a.tags, 30) ?? []).map((t) => t.toLowerCase()), match: a.match === "all" ? "all" : "any" };
  }
  if (typeof body.rate_per_minute === "number" && Number.isFinite(body.rate_per_minute)) {
    out.rate_per_minute = Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(body.rate_per_minute)));
  }
  return out;
}

/** Build a wa_drips row from user input. */
export function dripFields(body: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 120);
    if (!name) return "Give the sequence a name";
    out.name = name;
  }
  if (typeof body.enabled === "boolean") out.enabled = body.enabled;
  if (["new_contact", "tag_added", "keyword"].includes(body.trigger_type as string)) out.trigger_type = body.trigger_type;
  else if (!partial) return "Pick what starts the sequence";
  if ("trigger_value" in body) out.trigger_value = str(body.trigger_value, 500)?.toLowerCase() ?? null;
  if (!partial || "steps" in body) {
    if (!Array.isArray(body.steps) || body.steps.length === 0) return "Add at least one step";
    if (body.steps.length > 20) return "A sequence can have up to 20 steps";
    const steps = [];
    for (const raw of body.steps as Record<string, unknown>[]) {
      const delay = Math.round(Number(raw?.delay_minutes ?? 0));
      if (!Number.isFinite(delay) || delay < 0 || delay > 60 * 24 * 90) return "Each delay must be between 0 minutes and 90 days";
      if (raw?.type === "template") {
        const template = str(raw.template, 512);
        if (!template) return "Every template step needs a template";
        steps.push({ delay_minutes: delay, type: "template", template, params: strList(raw.params, 20) ?? [] });
      } else {
        const text = str(raw?.text, 4096);
        if (!text) return "Every text step needs a message";
        steps.push({ delay_minutes: delay, type: "text", text });
      }
    }
    out.steps = steps;
  }
  const trigger = out.trigger_type as string | undefined;
  if (!partial && trigger !== "new_contact" && !out.trigger_value) {
    return trigger === "keyword" ? "Add the keywords that start it" : "Add the tag that starts it";
  }
  return out;
}
