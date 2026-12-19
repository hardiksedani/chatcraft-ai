import { NextResponse } from "next/server";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { readJson, str } from "@/lib/whatsapp/http";
import { INVITE_ROLES, isEmail, newInviteToken, type InviteRole } from "@/lib/workspace/invites";

export const dynamic = "force-dynamic";

/**
 * Create an invite link for an email address. The link is returned once, for
 * the admin to share; only a hash of its token is stored.
 */
export async function POST(request: Request) {
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined, { admin: true });
  if (!access.ok) return access.response;

  const email = str(body?.email, 254)?.toLowerCase();
  const role = (body?.role as InviteRole) ?? "agent";
  if (!email || !isEmail(email)) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  if (!INVITE_ROLES.includes(role)) return NextResponse.json({ error: "role must be admin or agent" }, { status: 400 });

  const db = await serviceDb();
  const { data: existing } = await db
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", access.workspaceId)
    .ilike("email", email)
    .maybeSingle();
  if (existing) return NextResponse.json({ error: "This person is already in the workspace" }, { status: 409 });

  // A new invite replaces any open one for the same email.
  await db
    .from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", access.workspaceId)
    .eq("email", email)
    .is("accepted_at", null)
    .is("revoked_at", null);

  const { token, hash } = newInviteToken();
  const { data, error } = await db
    .from("workspace_invites")
    .insert({ workspace_id: access.workspaceId, email, role, token_hash: hash, invited_by: access.userId })
    .select("id,workspace_id,email,role,created_at,expires_at,accepted_at,revoked_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  return NextResponse.json({ invite: data, link: `${appUrl}/invite/${token}` }, { status: 201 });
}
