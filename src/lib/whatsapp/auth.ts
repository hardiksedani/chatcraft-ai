/**
 * Access control for ChatCraft AI API routes.
 *
 * Two ways in:
 *   - A signed-in member (Supabase session cookie) of the workspace.
 *   - A server such as n8n with an API key (Authorization: Bearer cc_live_...),
 *     scoped to the one workspace the key was created for.
 */

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type MemberRole = "owner" | "admin" | "agent";
export type MemberAccess = { ok: true; supabase: SupabaseClient; userId: string; workspaceId: string; role: MemberRole };
export type Denied = { ok: false; response: NextResponse };

export function jsonError(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status });
}

/**
 * Require a signed-in member of `workspaceId`. Pass `admin: true` for actions
 * that only owners and admins may take (connecting a number, API keys).
 */
export async function requireMember(
  workspaceId: string | null | undefined,
  options: { admin?: boolean } = {},
): Promise<MemberAccess | Denied> {
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: jsonError("Unauthorized", 401) };
  if (!workspaceId) return { ok: false, response: jsonError("workspaceId required", 400) };

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return { ok: false, response: jsonError("Workspace not found", 404) };
  const role = membership.role as MemberRole;
  if (options.admin && role === "agent") {
    return { ok: false, response: jsonError("Only workspace owners and admins can do this", 403) };
  }

  return { ok: true, supabase, userId: user.id, workspaceId, role };
}

export async function serviceDb(): Promise<SupabaseClient> {
  return (await createServiceClient()) as unknown as SupabaseClient;
}

/* -------------------------------------------------------------------------- */
/*  API keys                                                                   */
/* -------------------------------------------------------------------------- */

const KEY_PREFIX = "cc_live_";

export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

/** A new random key. Only its hash is stored; the full key is shown once. */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = KEY_PREFIX + crypto.randomBytes(24).toString("hex");
  return { key, prefix: key.slice(0, KEY_PREFIX.length + 6), hash: hashApiKey(key) };
}

/** Resolve the workspace for a Bearer API key, or null if missing, unknown or revoked. */
export async function workspaceFromApiKey(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(cc_live_[a-f0-9]{48})$/.exec(header.trim());
  if (!match) return null;

  const db = await serviceDb();
  const { data } = await db
    .from("wa_api_keys")
    .select("id,workspace_id")
    .eq("key_hash", hashApiKey(match[1]))
    .is("revoked_at", null)
    .maybeSingle();
  if (!data) return null;

  await db.from("wa_api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return data.workspace_id as string;
}
