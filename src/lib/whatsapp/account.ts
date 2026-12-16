/**
 * Per-workspace WhatsApp credentials, stored in wa_accounts.
 *
 * The access token is encrypted (src/lib/encryption.ts) and only decrypted
 * here, server-side. wa_accounts has no RLS policies, so always pass the
 * service-role client, after the caller's access has been checked.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { encrypt, safeDecrypt } from "@/lib/encryption";
import type { WhatsAppCredentials } from "./cloud-api";

interface WaAccountRow {
  workspace_id: string;
  phone_number_id: string;
  waba_id: string | null;
  display_phone_number: string | null;
  verified_name: string | null;
  access_token: string;
  connection_type: string;
  token_expires_at: string | null;
  status: string;
  connected_at: string | null;
}

export interface WhatsAppAccountSummary {
  connected: boolean;
  phoneNumber: string | null;
  displayName: string | null;
  phoneNumberId: string | null;
  connectionType: string | null;
  tokenExpiresAt: string | null;
  connectedAt: string | null;
  businessAccountId: string | null;
}

const COLUMNS =
  "workspace_id,phone_number_id,waba_id,display_phone_number,verified_name,access_token,connection_type,token_expires_at,status,connected_at";

async function loadRow(db: SupabaseClient, workspaceId: string): Promise<WaAccountRow | null> {
  const { data } = await db.from("wa_accounts").select(COLUMNS).eq("workspace_id", workspaceId).maybeSingle();
  return (data as WaAccountRow | null) ?? null;
}

function toCredentials(row: WaAccountRow | null): WhatsAppCredentials | null {
  if (!row || row.status !== "connected") return null;
  const accessToken = safeDecrypt(row.access_token);
  if (!accessToken) return null;
  return { accessToken, phoneNumberId: row.phone_number_id, businessAccountId: row.waba_id };
}

export async function getCredentials(db: SupabaseClient, workspaceId: string): Promise<WhatsAppCredentials | null> {
  return toCredentials(await loadRow(db, workspaceId));
}

/** Safe-to-show connection details. Never includes the token. */
export async function getAccountSummary(db: SupabaseClient, workspaceId: string): Promise<WhatsAppAccountSummary> {
  const row = await loadRow(db, workspaceId);
  const connected = !!toCredentials(row);
  return {
    connected,
    phoneNumber: row?.display_phone_number ?? null,
    displayName: row?.verified_name ?? null,
    phoneNumberId: connected ? row?.phone_number_id ?? null : null,
    connectionType: row?.connection_type ?? null,
    tokenExpiresAt: row?.token_expires_at ?? null,
    connectedAt: row?.connected_at ?? null,
    businessAccountId: row?.waba_id ?? null,
  };
}

/** Webhook routing: which workspace owns this WhatsApp phone number id. */
export async function findWorkspaceByPhoneNumberId(
  db: SupabaseClient,
  phoneNumberId: string,
): Promise<{ workspaceId: string; creds: WhatsAppCredentials | null } | null> {
  const { data } = await db.from("wa_accounts").select(COLUMNS).eq("phone_number_id", phoneNumberId).maybeSingle();
  const row = data as WaAccountRow | null;
  if (!row) return null;
  return { workspaceId: row.workspace_id, creds: toCredentials(row) };
}

/** Is this number already connected to a different workspace? */
export async function phoneNumberTaken(db: SupabaseClient, phoneNumberId: string, workspaceId: string): Promise<boolean> {
  const { data } = await db
    .from("wa_accounts")
    .select("workspace_id")
    .eq("phone_number_id", phoneNumberId)
    .neq("workspace_id", workspaceId)
    .maybeSingle();
  return !!data;
}

export async function saveAccount(
  db: SupabaseClient,
  input: {
    workspaceId: string;
    phoneNumberId: string;
    accessToken: string;
    wabaId?: string | null;
    displayPhoneNumber: string;
    verifiedName: string;
    connectionType: "manual" | "embedded_signup";
    tokenExpiresAt?: string | null;
  },
): Promise<{ error: string | null }> {
  const now = new Date().toISOString();
  const { error } = await db.from("wa_accounts").upsert(
    {
      workspace_id: input.workspaceId,
      phone_number_id: input.phoneNumberId,
      waba_id: input.wabaId ?? null,
      display_phone_number: input.displayPhoneNumber,
      verified_name: input.verifiedName,
      access_token: encrypt(input.accessToken),
      connection_type: input.connectionType,
      token_expires_at: input.tokenExpiresAt ?? null,
      status: "connected",
      connected_at: now,
      updated_at: now,
    },
    { onConflict: "workspace_id" },
  );
  return { error: error?.message ?? null };
}

/** Disconnect and forget the number, so it can be connected elsewhere. */
export async function deleteAccount(db: SupabaseClient, workspaceId: string): Promise<void> {
  await db.from("wa_accounts").delete().eq("workspace_id", workspaceId);
}

export async function setWabaId(db: SupabaseClient, workspaceId: string, wabaId: string): Promise<boolean> {
  const { data } = await db
    .from("wa_accounts")
    .update({ waba_id: wabaId, updated_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .select("workspace_id")
    .maybeSingle();
  return !!data;
}
