const PLACEHOLDER_VALUES = new Set([
  "your_supabase_project_url",
  "your_supabase_anon_key",
  "your_supabase_service_role_key",
]);

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) return undefined;
  return trimmed;
}

export function getSupabaseEnv() {
  // SUPABASE_URL and SUPABASE_ANON_KEY are copied into the browser bundle by
  // next.config.ts (which also falls back to the older NEXT_PUBLIC_ names).
  // Read them as plain process.env.X so the build can inline them.
  const url = clean(process.env.SUPABASE_URL);
  const anonKey = clean(process.env.SUPABASE_ANON_KEY);
  const serviceRoleKey = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  const isValidUrl =
    typeof url === "string" &&
    (url.startsWith("http://") || url.startsWith("https://"));

  return {
    url: isValidUrl ? url : null,
    anonKey: anonKey || null,
    serviceRoleKey: serviceRoleKey || null,
    isConfigured: isValidUrl && !!anonKey,
  };
}

export const SUPABASE_CONFIG_ERROR =
  "Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY (in .env.local, or in Vercel → Settings → Environment Variables) with the real values from the Supabase dashboard, then restart npm run dev or redeploy.";
