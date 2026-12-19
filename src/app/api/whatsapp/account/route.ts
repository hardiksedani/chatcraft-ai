import { NextResponse } from "next/server";
import { deleteAccount, getAccountSummary, phoneNumberTaken, saveAccount, setWabaId } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { verifyCredentials } from "@/lib/whatsapp/cloud-api";
import { getSettings } from "@/lib/whatsapp/engine";
import { readJson, str, workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Connection status (never the token), settings, and what to paste into Meta. */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;

  const db = await serviceDb();
  const [account, settings] = await Promise.all([
    getAccountSummary(db, access.workspaceId),
    getSettings(access.supabase, access.workspaceId),
  ]);
  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

  return NextResponse.json({
    account,
    settings,
    role: access.role,
    ai: { available: !!process.env.ANTHROPIC_API_KEY },
    scheduler: { configured: !!process.env.CRON_SECRET },
    webhook: {
      url: `${appUrl}/api/whatsapp/webhook`,
      verifyTokenConfigured: !!process.env.WHATSAPP_VERIFY_TOKEN,
      appSecretConfigured: !!process.env.META_APP_SECRET,
    },
  });
}

/**
 * Connect a number with a permanent system-user token. The token is checked
 * with Meta, then stored encrypted. It is never written to disk or returned.
 * (Meta Embedded Signup, so customers can connect in a few clicks, is phase 5.)
 */
export async function POST(request: Request) {
  const body = await readJson<{ workspaceId?: string; phoneNumberId?: string; accessToken?: string; businessAccountId?: string }>(request);
  const access = await requireMember(body?.workspaceId, { admin: true });
  if (!access.ok) return access.response;

  const phoneNumberId = str(body?.phoneNumberId, 64);
  const accessToken = str(body?.accessToken, 2048);
  const businessAccountId = str(body?.businessAccountId, 64);
  if (!phoneNumberId || !/^\d+$/.test(phoneNumberId) || !accessToken) {
    return NextResponse.json({ error: "A numeric phoneNumberId and an accessToken are required" }, { status: 400 });
  }

  const db = await serviceDb();
  if (await phoneNumberTaken(db, phoneNumberId, access.workspaceId)) {
    return NextResponse.json({ error: "This number is already connected to another workspace" }, { status: 409 });
  }

  const check = await verifyCredentials({ accessToken, phoneNumberId });
  if (!check.ok) return NextResponse.json({ error: `Meta rejected these credentials: ${check.error}` }, { status: 422 });

  const { error } = await saveAccount(db, {
    workspaceId: access.workspaceId,
    phoneNumberId,
    accessToken,
    wabaId: businessAccountId ?? null,
    displayPhoneNumber: check.displayPhoneNumber,
    verifiedName: check.verifiedName,
    connectionType: "manual",
  });
  if (error) return NextResponse.json({ error: "Could not save the connection" }, { status: 500 });

  return NextResponse.json({ ok: true, account: await getAccountSummary(db, access.workspaceId) });
}

export async function DELETE(request: Request) {
  const access = await requireMember(workspaceIdFrom(request), { admin: true });
  if (!access.ok) return access.response;
  await deleteAccount(await serviceDb(), access.workspaceId);
  return NextResponse.json({ ok: true });
}

/** Set the WhatsApp Business Account ID (needed for template sync) without reconnecting. */
export async function PATCH(request: Request) {
  const body = await readJson<{ workspaceId?: string; businessAccountId?: string }>(request);
  const access = await requireMember(body?.workspaceId, { admin: true });
  if (!access.ok) return access.response;
  const wabaId = str(body?.businessAccountId, 64);
  if (!wabaId || !/^\d+$/.test(wabaId)) {
    return NextResponse.json({ error: "A numeric WhatsApp Business Account ID is required" }, { status: 400 });
  }
  const db = await serviceDb();
  const updated = await setWabaId(db, access.workspaceId, wabaId);
  if (!updated) return NextResponse.json({ error: "Connect WhatsApp first" }, { status: 409 });
  return NextResponse.json({ ok: true, account: await getAccountSummary(db, access.workspaceId) });
}
