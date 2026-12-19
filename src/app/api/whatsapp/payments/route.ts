import { NextResponse } from "next/server";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { readJson, str, workspaceIdFrom } from "@/lib/whatsapp/http";
import { paymentSummary, savePaymentAccount, verifyRazorpayKeys } from "@/lib/whatsapp/payments";

export const dynamic = "force-dynamic";

function webhookUrl(request: Request, workspaceId: string): string {
  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  return `${appUrl}/api/payments/razorpay/${workspaceId}`;
}

/** Razorpay connection status (never the secrets) and the webhook URL to paste into Razorpay. */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const summary = await paymentSummary(await serviceDb(), access.workspaceId);
  return NextResponse.json({ razorpay: summary, webhookUrl: webhookUrl(request, access.workspaceId) });
}

/** { workspaceId, keyId, keySecret, webhookSecret }. Owners and admins only. */
export async function PUT(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;
  const keyId = str(body?.keyId, 100);
  const keySecret = str(body?.keySecret, 200);
  const webhookSecret = str(body?.webhookSecret, 200);
  if (!keyId || !/^rzp_(test|live)_\w+$/.test(keyId) || !keySecret || !webhookSecret) {
    return NextResponse.json({ error: "Enter the key ID (rzp_live_… or rzp_test_…), key secret and webhook secret" }, { status: 400 });
  }
  const check = await verifyRazorpayKeys(keyId, keySecret);
  if (!check.ok) return NextResponse.json({ error: `Razorpay rejected these keys: ${check.error}` }, { status: 422 });
  const db = await serviceDb();
  await savePaymentAccount(db, access.workspaceId, { keyId, keySecret, webhookSecret });
  return NextResponse.json({ razorpay: await paymentSummary(db, access.workspaceId), webhookUrl: webhookUrl(request, access.workspaceId) });
}

export async function DELETE(request: Request) {
  const access = await requireMember(workspaceIdFrom(request), { admin: true });
  if (!access.ok) return access.response;
  await (await serviceDb()).from("wa_payment_accounts").delete().eq("workspace_id", access.workspaceId);
  return NextResponse.json({ ok: true });
}
