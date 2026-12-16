/** Row shapes for the ChatCraft AI tables (supabase/migrations). */

export interface WaContact {
  id: string;
  workspace_id: string;
  phone: string;
  name: string | null;
  email: string | null;
  tags: string[];
  status: "lead" | "active" | "customer" | "blocked";
  opted_out: boolean;
  attributes: Record<string, string>;
  last_inbound_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WaConversation {
  id: string;
  workspace_id: string;
  contact_id: string;
  status: "open" | "closed";
  unread: number;
  assigned_to: string | null;
  last_message_at: string;
  last_message_preview: string;
  ai_paused: boolean;
  needs_human: boolean;
  handoff_reason: string | null;
  created_at: string;
}

export type WaMessageVia = "manual" | "automation" | "chatbot" | "campaign" | "flow" | "api" | "ai";

export interface WaMessage {
  id: string;
  workspace_id: string;
  conversation_id: string;
  contact_id: string;
  direction: "in" | "out";
  type: string;
  body: string;
  status: "queued" | "sent" | "delivered" | "read" | "failed" | "received";
  wamid: string | null;
  via: WaMessageVia | null;
  template_name: string | null;
  error: string | null;
  delivered_at: string | null;
  read_at: string | null;
  created_at: string;
}

export interface WaTemplate {
  id: string;
  workspace_id: string;
  name: string;
  language: string;
  category: "marketing" | "utility" | "authentication";
  status: "approved" | "pending" | "rejected" | "paused" | "disabled";
  body: string;
  components: unknown[];
  param_count: number;
  meta_template_id: string | null;
  synced_at: string | null;
  created_at: string;
}

export interface WorkspaceMember {
  workspace_id: string;
  user_id: string;
  role: "owner" | "admin" | "agent";
  email: string | null;
  display_name: string | null;
  created_at: string;
}

export interface WorkspaceInvite {
  id: string;
  workspace_id: string;
  email: string;
  role: "admin" | "agent";
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

export interface WaAutoReply {
  id: string;
  workspace_id: string;
  name: string;
  enabled: boolean;
  trigger_type: "keyword" | "default";
  keywords: string[];
  match_type: "contains" | "exact" | "starts_with";
  response_type: "text" | "template";
  response_text: string | null;
  response_template: string | null;
  priority: number;
  triggered_count: number;
  created_at: string;
}

export interface WaChatbot {
  id: string;
  workspace_id: string;
  name: string;
  enabled: boolean;
  flow: { nodes: unknown[]; edges: unknown[] };
  triggered_count: number;
  created_at: string;
  updated_at: string;
}

export interface WaChatbotSession {
  id: string;
  workspace_id: string;
  chatbot_id: string;
  contact_id: string;
  current_node_id: string | null;
  waiting_var: string | null;
  collected: Record<string, string>;
  completed: boolean;
  resume_at: string | null;
}

export interface WaSettings {
  workspace_id: string;
  auto_reply_enabled: boolean;
  chatbots_enabled: boolean;
  opt_out_keywords: string[];
  opt_out_reply: string;
  ai_enabled: boolean;
  ai_instructions: string;
  ai_knowledge: string;
  ai_handoff_message: string;
}

export interface WaApiKey {
  id: string;
  workspace_id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export const DEFAULT_WA_SETTINGS: Omit<WaSettings, "workspace_id"> = {
  auto_reply_enabled: true,
  chatbots_enabled: true,
  opt_out_keywords: ["stop", "unsubscribe"],
  opt_out_reply: "You have been unsubscribed. Reply START to subscribe again.",
  ai_enabled: false,
  ai_instructions: "",
  ai_knowledge: "",
  ai_handoff_message: "Thanks for your patience. A member of our team will reply shortly.",
};

export type CampaignStatus = "draft" | "scheduled" | "sending" | "paused" | "completed" | "cancelled";

export interface WaCampaign {
  id: string;
  workspace_id: string;
  name: string;
  template_name: string;
  template_language: string | null;
  params: string[];
  audience: { tags?: string[]; match?: "any" | "all" };
  status: CampaignStatus;
  rate_per_minute: number;
  scheduled_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface WaCampaignStats {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  skipped: number;
  delivered: number;
  read: number;
}

export interface DripStep {
  delay_minutes: number;
  type: "template" | "text";
  template?: string;
  params?: string[];
  text?: string;
}

export interface WaDrip {
  id: string;
  workspace_id: string;
  name: string;
  enabled: boolean;
  trigger_type: "new_contact" | "tag_added" | "keyword";
  trigger_value: string | null;
  steps: DripStep[];
  enrolled_count: number;
  created_at: string;
  updated_at: string;
}

export interface WaDripEnrollment {
  id: string;
  workspace_id: string;
  drip_id: string;
  contact_id: string;
  next_step: number;
  next_run_at: string;
  status: "active" | "completed" | "cancelled";
}

export interface WaJob {
  id: string;
  workspace_id: string;
  kind: string;
  payload: Record<string, unknown>;
  run_at: string;
  attempts: number;
}
