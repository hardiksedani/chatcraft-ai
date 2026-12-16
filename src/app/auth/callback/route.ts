import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeRedirect } from "@/lib/safe-redirect";

/** Email confirmation link lands here (PKCE code), then on to `next` (an invite) or onboarding. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeRedirect(url.searchParams.get("next"), "/onboarding"), url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=confirmation_failed", url.origin));
}
