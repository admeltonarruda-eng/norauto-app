import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoSync } from "./abastecimento-sharepoint.server";

/** "Sincronizar agora": quem pode editar abastecimento (ou trata SGG/frota) lê a planilha do SharePoint e atualiza a base. A planilha não é alterada. */
export const sincronizarPlanilhaAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultadoSync> => {
    const [{ data: pode }, { data: sgg }] = await Promise.all([
      context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" }),
      context.supabase.rpc("sgg_pode", { _user_id: context.userId }),
    ]);
    if (!pode && !sgg) throw new Error("Sem permissão para sincronizar a planilha de abastecimento.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sincronizarPlanilhaAbastecimento, manutencaoAbastecimento } = await import("./abastecimento-sharepoint.server");
    const r = await sincronizarPlanilhaAbastecimento(supabaseAdmin, "manual", context.userId);
    if (r.status === "erro" || r.status === "ignorado") return r;
    // Manual: a requisição fica aberta, então a manutenção (placas e preços) roda logo em seguida.
    const m = await manutencaoAbastecimento(supabaseAdmin, context.userId).catch((e) => ({ status: "erro" as const, placas_corrigidas: 0, lancamentos_vinculados: 0, precos_corrigidos: 0, erro: e instanceof Error ? e.message : String(e) }));
    return { ...r, placas_corrigidas: m.placas_corrigidas, precos_corrigidos: m.precos_corrigidos, sem_veiculo: Math.max(0, r.sem_veiculo - m.lancamentos_vinculados),
      ...(m.erro && m.status !== "ignorado" ? { status: "parcial" as const, erro: [r.erro, m.erro].filter(Boolean).join(" · ") } : {}) };
  });
