import type { NextConfig } from "next";

// Vercel and .env.local use plain names (SUPABASE_URL, SUPABASE_ANON_KEY).
// The browser Supabase client needs these two, so they are copied into the
// JavaScript bundle at build time. Both are public by design (Row Level
// Security protects the data). The older NEXT_PUBLIC_ names still work.
// Never add SUPABASE_SERVICE_ROLE_KEY or any other secret here: everything in
// `env` is sent to the browser.
const nextConfig: NextConfig = {
  reactCompiler: true,
  env: {
    SUPABASE_URL:
      process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    SUPABASE_ANON_KEY:
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "",
  },
};

export default nextConfig;
