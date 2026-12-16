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

function money(value: unknown): number | undefined {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 10_000_000) return undefined;
  return Math.round(n * 100) / 100;
}

/** Build a wa_products row from user input. */
export function productFields(body: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 200);
    if (!name) return "Give the product a name";
    out.name = name;
  }
  if (!partial || "price" in body) {
    const price = money(body.price);
    if (price === undefined) return "Enter a price";
    out.price = price;
  }
  if ("description" in body) out.description = str(body.description, 2000) ?? "";
  if ("sku" in body) out.sku = str(body.sku, 80) ?? null;
  if ("image_url" in body) {
    const url = str(body.image_url, 1000);
    if (url && !/^https:\/\//.test(url)) return "The image link must start with https://";
    out.image_url = url ?? null;
  }
  if ("stock" in body) {
    const stock = body.stock === null || body.stock === "" ? null : Math.round(Number(body.stock));
    if (stock !== null && (!Number.isFinite(stock) || stock < 0)) return "Stock must be 0 or more";
    out.stock = stock;
  }
  if (typeof body.currency === "string" && /^[A-Z]{3}$/.test(body.currency)) out.currency = body.currency;
  if (typeof body.active === "boolean") out.active = body.active;
  return out;
}

const FIELD_TYPES = ["text", "number", "email", "choice", "date"];

/** Build a wa_forms row from user input. */
export function formFields(body: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 120);
    if (!name) return "Give the form a name";
    out.name = name;
  }
  if (typeof body.enabled === "boolean") out.enabled = body.enabled;
  if ("keywords" in body) out.keywords = (strList(body.keywords, 20) ?? []).map((k) => k.toLowerCase());
  if ("intro" in body) out.intro = str(body.intro, 1000) ?? "";
  if ("thank_you" in body) out.thank_you = str(body.thank_you, 1000) ?? "";
  if ("tag_on_submit" in body) out.tag_on_submit = str(body.tag_on_submit, 60)?.toLowerCase() ?? null;
  if (!partial || "fields" in body) {
    if (!Array.isArray(body.fields) || !body.fields.length) return "Add at least one question";
    if (body.fields.length > 25) return "A form can have up to 25 questions";
    const keys = new Set<string>();
    const fields = [];
    for (const raw of body.fields as Record<string, unknown>[]) {
      const label = str(raw?.label, 500);
      if (!label) return "Every question needs text";
      const key = (str(raw?.key, 40) ?? label).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_|_$/g, "") || `q${keys.size + 1}`;
      if (keys.has(key)) return `Two questions save to "${key}". Give each a different name.`;
      keys.add(key);
      const type = FIELD_TYPES.includes(raw?.type as string) ? (raw.type as string) : "text";
      const options = type === "choice" ? (strList(raw?.options, 10) ?? []).map((o) => o.slice(0, 60)) : undefined;
      if (type === "choice" && (!options || options.length < 2)) return "A choice question needs at least two options";
      fields.push({ key, label, type, options, required: raw?.required !== false, save_to_contact: raw?.save_to_contact === true });
    }
    out.fields = fields;
  }
  return out;
}

/** Build a wa_services row from user input. */
export function serviceFields(body: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 120);
    if (!name) return "Give the service a name";
    out.name = name;
  }
  if (!partial || "duration_minutes" in body) {
    const d = Math.round(Number(body.duration_minutes));
    if (!Number.isFinite(d) || d < 5 || d > 720) return "Length must be between 5 minutes and 12 hours";
    out.duration_minutes = d;
  }
  if ("price" in body) out.price = body.price === null || body.price === "" ? null : (money(body.price) ?? null);
  if (typeof body.active === "boolean") out.active = body.active;
  return out;
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Build a wa_booking_settings row from user input. */
export function bookingSettingsFields(body: Record<string, unknown>): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (typeof body.enabled === "boolean") out.enabled = body.enabled;
  if (typeof body.timezone === "string") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: body.timezone });
      out.timezone = body.timezone;
    } catch {
      return "Unknown time zone";
    }
  }
  if (body.hours && typeof body.hours === "object") {
    const hours: Record<string, [string, string][]> = {};
    for (const day of DAYS) {
      const windows = (body.hours as Record<string, unknown>)[day];
      hours[day] = [];
      if (!Array.isArray(windows)) continue;
      for (const w of windows.slice(0, 4)) {
        if (!Array.isArray(w) || !HHMM.test(String(w[0])) || !HHMM.test(String(w[1])) || String(w[0]) >= String(w[1])) {
          return `Check the opening hours for ${day}`;
        }
        hours[day].push([String(w[0]), String(w[1])]);
      }
    }
    out.hours = hours;
  }
  const int = (key: string, min: number, max: number) => {
    if (!(key in body)) return null;
    const n = Math.round(Number(body[key]));
    if (!Number.isFinite(n) || n < min || n > max) return `${key.replace(/_/g, " ")} must be between ${min} and ${max}`;
    out[key] = n;
    return null;
  };
  for (const [k, min, max] of [
    ["slot_minutes", 5, 240],
    ["lead_minutes", 0, 10080],
    ["days_ahead", 1, 60],
    ["reminder_minutes", 0, 10080],
  ] as const) {
    const error = int(k, min, max);
    if (error) return error;
  }
  if ("keywords" in body) out.keywords = (strList(body.keywords, 10) ?? []).map((k) => k.toLowerCase());
  if ("reminder_template" in body) out.reminder_template = str(body.reminder_template, 512) ?? null;
  return out;
}
