import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeRedirect } from "@/lib/safe-redirect";
import { getSupabaseEnv, SUPABASE_CONFIG_ERROR } from "./env";

const PROTECTED = ["/overview", "/inbox", "/contacts", "/campaigns", "/forms", "/orders", "/bookings", "/automations", "/templates", "/analytics", "/team", "/settings", "/onboarding"];
const AUTH_PAGES = ["/login", "/signup"];

/** Refresh the Supabase session cookie and guard the app pages. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    console.error(`[Supabase] ${SUPABASE_CONFIG_ERROR}`);
    return response;
  }

  const supabase = createServerClient(url!, anonKey!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const matches = (prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

  if (!user && matches(PROTECTED)) {
    const target = request.nextUrl.clone();
    target.pathname = "/login";
    target.search = "";
    target.searchParams.set("redirect", path);
    return NextResponse.redirect(target);
  }
  if (user && matches(AUTH_PAGES)) {
    const destination = safeRedirect(request.nextUrl.searchParams.get("redirect"), "/overview");
    return NextResponse.redirect(new URL(destination, request.url));
  }
  return response;
}
