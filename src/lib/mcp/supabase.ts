import { createClient } from "@supabase/supabase-js";
import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";

function configuredUrl() {
  const url = process.env["SUPABASE_URL"] ?? import.meta.env["VITE_SUPABASE_URL"];
  if (!url) throw new ToolError("Data service unavailable.");
  return url;
}

function configuredKey() {
  const direct = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (direct) return direct;
  try {
    const keys: unknown = JSON.parse(process.env["SUPABASE_PUBLISHABLE_KEYS"] ?? "{}");
    if (keys && typeof keys === "object") {
      const key = Object.values(keys).find((value): value is string => typeof value === "string" && value.startsWith("sb_publishable_"));
      if (key) return key;
    }
  } catch { /* A legacy public key may still be configured. */ }
  const legacy = process.env["SUPABASE_ANON_KEY"] ?? import.meta.env["VITE_SUPABASE_ANON_KEY"];
  if (!legacy) throw new ToolError("Data service unavailable.");
  return legacy;
}

export function supabaseForUser(ctx: ToolContext) {
  const token = ctx.getToken();
  if (!ctx.isAuthenticated() || !token || !ctx.getUserId()) throw new ToolError("Sign in to access robots.");
  return createClient(configuredUrl(), configuredKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}