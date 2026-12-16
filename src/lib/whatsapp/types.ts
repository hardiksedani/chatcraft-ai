/** Row shapes for the ChatCraft AI tables (supabase/migrations/007_chatcraft_whatsapp.sql). */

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
  created_at: string;
}

export type WaMessageVia = "manual" | "automation" | "chatbot" | "campaign" | "flow" | "api";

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
}

export interface WaSettings {
  workspace_id: string;
  auto_reply_enabled: boolean;
  chatbots_enabled: boolean;
  opt_out_keywords: string[];
  opt_out_reply: string;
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
};
