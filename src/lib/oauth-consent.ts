import { supabase } from "@/integrations/supabase/client";

type Details = {
  client?: { name?: string; client_name?: string; client_id?: string };
  redirect_uri?: string;
  scope?: string;
  scopes?: string[];
  redirect_url?: string;
  redirect_to?: string;
};
type Result = { data: Details | null; error: { message: string } | null };
type OAuthApi = {
  getAuthorizationDetails: (id: string) => Promise<Result>;
  approveAuthorization: (id: string) => Promise<Result>;
  denyAuthorization: (id: string) => Promise<Result>;
};

// Typed adapter for the SDK's beta namespace; never implements OAuth endpoints.
export function consentApi(): OAuthApi {
  const auth = supabase.auth as typeof supabase.auth & { oauth?: OAuthApi };
  if (!auth.oauth) throw new Error("A autorização não está disponível.");
  return auth.oauth;
}

export function consentRedirect(details: Details | null): string | null {
  const value = details?.redirect_url ?? details?.redirect_to;
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}