import { NextResponse } from "next/server";
import { getCredentials } from "@/lib/whatsapp/account";
import { requireMember, serviceDb } from "@/lib/whatsapp/auth";
import { insideSessionWindow } from "@/lib/whatsapp/engine";
import { startForm } from "@/lib/whatsapp/forms";
import { errorResponse, readJson, str } from "@/lib/whatsapp/http";
import type { WaContact, WaForm } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

/** Send a form to one contact now: { workspaceId, contactId }. Needs the 24-hour window. */
export async function POST(request: Request, ctx: RouteContext<"/api/whatsapp/forms/[id]/send">) {
  const { id } = await ctx.params;
  const body = await readJson(request);
  const access = await requireMember(body?.workspaceId as string | undefined);
  if (!access.ok) return access.response;
  const contactId = str(body?.contactId, 64);
  const [{ data: form }, { data: contact }] = await Promise.all([
    access.supabase.from("wa_forms").select("*").eq("workspace_id", access.workspaceId).eq("id", id).maybeSingle(),
    access.supabase.from("wa_contacts").select("*").eq("workspace_id", access.workspaceId).eq("id", contactId ?? "").maybeSingle(),
  ]);
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!contact) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  if (!insideSessionWindow(contact as WaContact)) {
    return NextResponse.json(
      { error: "Forms are asked as normal messages, so the customer must have written in the last 24 hours. Send a template first." },
      { status: 409 },
    );
  }
  try {
    const creds = await getCredentials(await serviceDb(), access.workspaceId);
    await startForm({ db: access.supabase, workspaceId: access.workspaceId, creds }, contact as WaContact, form as WaForm);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
