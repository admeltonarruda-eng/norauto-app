import { supabase } from "@/integrations/supabase/client";

/**
 * Lê a sessão do storage local com timeout.
 *
 * Por que existe: `beforeLoad` que aguarda indefinidamente uma chamada de auth
 * deixa o router em estado "pending" — a tela fica branca e a barra de
 * carregamento nunca chega a 100%. Com o timeout, o gate sempre decide.
 */
export async function getSessionSafe(timeoutMs = 3000) {
  try {
    const result = await Promise.race([
      supabase.auth.getSession().then((r) => r.data.session ?? null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    return result;
  } catch {
    return null;
  }
}
