/** Shapes and formatting for the wa_analytics report (supabase/migrations/003_phase2_team_realtime_analytics.sql). */

export interface DailyRow {
  day: string;
  inbound: number;
  outbound: number;
}

export interface Analytics {
  days: number;
  daily: DailyRow[];
  outbound: { total: number; sent: number; delivered: number; read: number; failed: number };
  by_source: Record<string, number>;
  inbound_total: number;
  new_contacts: number;
  conversations_open: number;
  conversations_unassigned: number;
  median_first_reply_seconds: number | null;
  replied_inbound: number;
}

export const RANGES = [7, 30, 90] as const;

export const SOURCE_LABELS: Record<string, string> = {
  manual: "Team replies",
  automation: "Auto-replies",
  chatbot: "Chatbots",
  campaign: "Campaigns",
  flow: "Flows",
  api: "API",
  ai: "AI replies",
};

const numberFormat = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const fullNumber = new Intl.NumberFormat("en");

export function compact(value: number) {
  return numberFormat.format(value);
}

export function percent(part: number, whole: number) {
  if (!whole) return "–";
  return `${Math.round((part / whole) * 100)}%`;
}

export function duration(seconds: number | null) {
  if (seconds == null) return "–";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  const hours = seconds / 3600;
  return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)}h`;
}

export function dayLabel(day: string, withYear = false) {
  const date = new Date(`${day}T00:00:00`);
  return date.toLocaleDateString("en", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}
