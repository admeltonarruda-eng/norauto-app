import { supabase } from "@/integrations/supabase/client";

/** Registro técnico do erro: console + tabela app_erros (falha ao registrar nunca quebra a tela). */
export function registrarErro(area: string, erro: unknown, extra?: string) {
  const e = erro instanceof Error ? erro : new Error(String(erro));
  const detalhe = [e.stack ?? e.message, extra].filter(Boolean).join("\n---\n").slice(0, 20000);
  console.error(`[erro:${area}]`, e, extra ?? "");
  if (typeof window === "undefined") return;
  void supabase.auth.getSession().then(({ data }) => {
    if (!data.session) return;
    return supabase.from("app_erros").insert({
      area, caminho: window.location.pathname, mensagem: e.message.slice(0, 2000), detalhe, navegador: navigator.userAgent.slice(0, 300),
    });
  }).catch(() => {});
}
