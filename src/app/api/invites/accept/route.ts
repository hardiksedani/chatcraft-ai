import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { serviceDb } from "@/lib/whatsapp/auth";
import { readJson, str } from "@/lib/whatsapp/http";
import { hashInviteToken } from "@/lib/workspace/invites";

export const dynamic = "force-dynamic";

interface InviteRow {
  id: string;
  workspace_id: string;
  email: string;
  role: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  workspace: { name: string } | null;
}

async function findInvite(token: string | undefined) {
  if (!token || token.length > 100) return null;
  const db = await serviceDb();
  const { data } = await db
    .from("workspace_invites")
    .select("id,workspace_id,email,role,expires_at,accepted_at,revoked_at,workspace:workspaces(name)")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  return { db, invite: data as unknown as InviteRow | null };
}

function problem(invite: InviteRow | null): string | null {
  if (!invite) return "This invite link is not valid.";
  if (invite.revoked_at) return "This invite was cancelled. Ask for a new link.";
  if (invite.accepted_at) return "This invite has already been used.";
  if (new Date(invite.expires_at).getTime() < Date.now()) return "This invite has expired. Ask for a new link.";
  return null;
}

/** Look up an invite (for the join page). Shows only the workspace name and invited email. */
export async function GET(request: Request) {
  const token = str(new URL(request.url).searchParams.get("token"), 100);
  const found = await findInvite(token);
  const invite = found?.invite ?? null;
  const error = problem(invite);
  if (error) return NextResponse.json({ error }, { status: 404 });
  return NextResponse.json({ workspaceName: invite!.workspace?.name ?? "a workspace", email: invite!.email, role: invite!.role });
}

/** Join the workspace. The signed-in account's email must match the invite. */
export async function POST(request: Request) {
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const body = await readJson(request);
  const found = await findInvite(str(body?.token, 100));
  const invite = found?.invite ?? null;
  const error = problem(invite);
  if (error || !found || !invite) return NextResponse.json({ error }, { status: 404 });

  if ((user.email ?? "").toLowerCase() !== invite.email) {
    return NextResponse.json(
      { error: `This invite is for ${invite.email}. Sign in with that email to accept it.` },
      { status: 403 },
    );
  }

  const { db } = found;
  // Mark used first, so one link can't be accepted twice in parallel.
  const { data: claimed } = await db
    .from("workspace_invites")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invite.id)
    .is("accepted_at", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return NextResponse.json({ error: "This invite has already been used." }, { status: 409 });

  const meta = user.user_metadata as { full_name?: string } | undefined;
  const { error: joinError } = await db.from("workspace_members").upsert(
    {
      workspace_id: invite.workspace_id,
      user_id: user.id,
      role: invite.role,
      email: user.email,
      display_name: meta?.full_name || (user.email ?? "").split("@")[0],
    },
    { onConflict: "workspace_id,user_id", ignoreDuplicates: true },
  );
  if (joinError) return NextResponse.json({ error: "Could not join the workspace" }, { status: 500 });

  return NextResponse.json({ ok: true, workspaceId: invite.workspace_id });
}
