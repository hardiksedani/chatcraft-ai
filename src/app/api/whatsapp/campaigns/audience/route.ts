import { NextResponse } from "next/server";
import { requireMember } from "@/lib/whatsapp/auth";
import { countAudience } from "@/lib/whatsapp/campaigns";
import { workspaceIdFrom } from "@/lib/whatsapp/http";

export const dynamic = "force-dynamic";

/** How many subscribed contacts a tag filter reaches: ?tags=a,b&match=any|all */
export async function GET(request: Request) {
  const access = await requireMember(workspaceIdFrom(request));
  if (!access.ok) return access.response;
  const params = new URL(request.url).searchParams;
  const tags = (params.get("tags") ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 30);
  const match = params.get("match") === "all" ? "all" : "any";
  const count = await countAudience(access.supabase, access.workspaceId, { tags, match });
  return NextResponse.json({ count });
}
