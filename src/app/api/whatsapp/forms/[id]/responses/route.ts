import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** Completed responses, newest first. ?format=csv downloads them. */
export async function GET(request: Request, ctx: RouteContext<"/api/whatsapp/forms/[id]/responses">) {
  const { id } = await ctx.params;
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const { data: form } = await access.supabase
    .from("wa_forms")
    .select("name,fields")
    .eq("workspace_id", access.workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  const { data, error } = await access.supabase
    .from("wa_form_responses")
    .select("id,answers,completed_at,contact:wa_contacts(name,phone)")
    .eq("workspace_id", access.workspaceId)
    .eq("form_id", id)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(2000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []) as unknown as { answers: Record<string, string>; completed_at: string; contact: { name: string | null; phone: string } | null }[];

  if (new URL(request.url).searchParams.get("format") === "csv") {
    const fields = (form.fields as { key: string; label: string }[]) ?? [];
    // Quote every cell; a leading = + - @ is neutralised so spreadsheets don't run it as a formula.
    const cell = (v: unknown) => {
      const s = String(v ?? "");
      return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const lines = [
      ["Submitted", "Name", "Phone", ...fields.map((f) => f.label)].map(cell).join(","),
      ...rows.map((r) =>
        [r.completed_at, r.contact?.name ?? "", r.contact?.phone ?? "", ...fields.map((f) => r.answers?.[f.key] ?? "")].map(cell).join(","),
      ),
    ];
    const filename = `${String(form.name).replace(/[^\w-]+/g, "-").toLowerCase()}-responses.csv`;
    return new Response(lines.join("\n"), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
    });
  }
  return NextResponse.json({ responses: rows });
}
