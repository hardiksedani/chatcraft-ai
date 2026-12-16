/**
 * Razorpay payment links, paid into each business's own Razorpay account.
 *
 * Keys live in wa_payment_accounts, encrypted with ENCRYPTION_KEY. That table
 * has no RLS policies, so always pass the service-role client.
 */

import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { encrypt, safeDecrypt } from "@/lib/encryption";

export interface PaymentAccount {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export async function getPaymentAccount(db: SupabaseClient, workspaceId: string): Promise<PaymentAccount | null> {
  const { data } = await db
    .from("wa_payment_accounts")
    .select("key_id,key_secret,webhook_secret")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return null;
  const keySecret = safeDecrypt(data.key_secret as string);
  const webhookSecret = safeDecrypt(data.webhook_secret as string);
  if (!keySecret || !webhookSecret) return null;
  return { keyId: data.key_id as string, keySecret, webhookSecret };
}

/** What the dashboard may see: never the secrets. */
export async function paymentSummary(db: SupabaseClient, workspaceId: string) {
  const { data } = await db
    .from("wa_payment_accounts")
    .select("key_id,updated_at")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return { connected: false as const, keyId: null, mode: null, updatedAt: null };
  const keyId = data.key_id as string;
  return {
    connected: true as const,
    keyId: `${keyId.slice(0, 12)}…`,
    mode: keyId.startsWith("rzp_live_") ? ("live" as const) : ("test" as const),
    updatedAt: data.updated_at as string,
  };
}

function authHeader(account: Pick<PaymentAccount, "keyId" | "keySecret">): string {
  return `Basic ${Buffer.from(`${account.keyId}:${account.keySecret}`).toString("base64")}`;
}

/** Check keys by listing one payment link. */
export async function verifyRazorpayKeys(keyId: string, keySecret: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("https://api.razorpay.com/v1/payment_links?count=1", {
      headers: { Authorization: authHeader({ keyId, keySecret }) },
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
    return { ok: false, error: body.error?.description ?? `Razorpay answered ${res.status}` };
  } catch {
    return { ok: false, error: "Could not reach Razorpay" };
  }
}

export async function savePaymentAccount(
  db: SupabaseClient,
  workspaceId: string,
  input: { keyId: string; keySecret: string; webhookSecret: string },
): Promise<void> {
  const { error } = await db.from("wa_payment_accounts").upsert({
    workspace_id: workspaceId,
    provider: "razorpay",
    key_id: input.keyId,
    key_secret: encrypt(input.keySecret),
    webhook_secret: encrypt(input.webhookSecret),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Could not save the payment keys: ${error.message}`);
}

export interface PaymentLink {
  id: string;
  url: string;
}

export async function createPaymentLink(
  account: PaymentAccount,
  input: {
    amount: number; // in rupees
    currency: string;
    description: string;
    referenceId: string;
    customer: { name?: string | null; phone: string };
    workspaceId: string;
    orderId: string;
  },
): Promise<PaymentLink> {
  const res = await fetch("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    headers: { Authorization: authHeader(account), "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: Math.round(input.amount * 100),
      currency: input.currency,
      description: input.description.slice(0, 2048),
      reference_id: input.referenceId.slice(0, 40),
      customer: { name: input.customer.name ?? undefined, contact: `+${input.customer.phone}` },
      // The link goes out on WhatsApp, so Razorpay doesn't need to send it too.
      notify: { sms: false, email: false },
      reminder_enable: true,
      notes: { workspace_id: input.workspaceId, order_id: input.orderId },
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; short_url?: string; error?: { description?: string } };
  if (!res.ok || !body.id || !body.short_url) {
    throw new Error(body.error?.description ?? `Razorpay could not create the link (${res.status})`);
  }
  return { id: body.id, url: body.short_url };
}

/** X-Razorpay-Signature is HMAC-SHA256 of the raw body with the webhook secret. */
export function verifyRazorpaySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
