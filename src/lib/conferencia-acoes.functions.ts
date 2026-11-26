import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { carregarFatura, carregarFontes, montarAnalise } from "./aprovacao-posto-dados";
import { resultadoRevalidacao } from "./conferencia-acoes";
import { buscarTodasEmLotes } from "./buscar-todas";

export const revalidarConferencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ faturaId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const permitido = await db.rpc("sgg_pode", { _user_id: context.userId });
    if (permitido.error || !permitido.data) throw new Error("Sem permissão para revalidar a conferência.");
    const fat = await carregarFatura(db, data.faturaId);
    const assinatura = await db.from("frota_fatura_aprovacoes").select("id").eq("fatura_id", data.faturaId).maybeSingle();
    if (assinatura.error) throw assinatura.error;
    if (assinatura.data) throw new Error("Fatura já assinada: o registro final permanece imutável.");
    const fontes = await carregarFontes(db, fat.fatura, fat.itens);
    const analise = montarAnalise({ ...fat, ...fontes });
    const edicoes = await db.from("frota_fatura_posto_itens").select("id,diferencas").eq("fatura_id", data.faturaId);
    if (edicoes.error) throw edicoes.error;
    const ids = fontes.lancamentos.map((l) => l.id);
    const ajustes = await buscarTodasEmLotes(ids, 200, (lote, de, ate) => db.from("frota_abastecimento_ajustes").select("abastecimento_id").in("abastecimento_id", lote).eq("status", "aplicada").order("id").range(de, ate));
    const alterados = new Set(ajustes.map((a) => a.abastecimento_id));
    const itensEditados = new Set((edicoes.data ?? []).filter((i) => i.diferencas && typeof i.diferencas === "object" && !Array.isArray(i.diferencas) && (i.diferencas["editado_em"] || i.diferencas["km_original"] || i.diferencas["produto_original"])).map((i) => i.id));
    const linhas = analise.linhas.filter((l) => (l.item_id && itensEditados.has(l.item_id)) || (l.planilha && alterados.has(l.planilha.id)) || (l.motorista && alterados.has(l.motorista.id)) || fat.itens.some((i) => i.id === l.item_id && i.abastecimento_id && alterados.has(i.abastecimento_id))).map(resultadoRevalidacao);
    if (!linhas.length) return { confirmadas: 0, pendentes: 0, total: 0 };
    const perfil = await db.from("profiles").select("full_name,email").eq("id", context.userId).maybeSingle();
    if (perfil.error) throw perfil.error;
    // Só a gravação do histórico é privilegiada; todas as fontes respeitam o acesso do solicitante.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.from("abastecimento_revalidacoes").insert({ fatura_id: data.faturaId, filial_id: fat.fatura.filial_id, conferido_por: context.userId, conferido_nome: perfil.data?.full_name || perfil.data?.email || "Usuário", linhas });
    if (r.error) throw r.error;
    return { confirmadas: linhas.filter((l) => l.confirmada).length, pendentes: linhas.filter((l) => !l.confirmada).length, total: linhas.length };
  });

export const solicitarExclusaoConferencia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ faturaId: z.string().uuid(), abastecimentoId: z.string().uuid(), motivo: z.string().trim().min(10).max(2000) }).parse(input))
  .handler(async ({ data, context }) => {
    const fat = await carregarFatura(context.supabase, data.faturaId);
    const fontes = await carregarFontes(context.supabase, fat.fatura, fat.itens);
    const analise = montarAnalise({ ...fat, ...fontes });
    if (!analise.soInterno.some((l) => l.id === data.abastecimentoId)) throw new Error("Este lançamento não está mais na lista de lançados e não faturados. Atualize a conferência.");
    const ab = fontes.lancamentos.find((l) => l.id === data.abastecimentoId);
    if (!ab) throw new Error("Lançamento não encontrado.");
    const acesso = await context.supabase.from("frota_abastecimentos").select("filial_id").eq("id", ab.id).single();
    if (acesso.error) throw acesso.error;
    const perm = await context.supabase.rpc("abastecimento_pode_ajustar", { _u: context.userId, _filial: acesso.data.filial_id as string });
    if (perm.error || !perm.data) throw new Error("Sem permissão para solicitar exclusão.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc("abastecimento_solicitar_exclusao_conferencia", { _fatura: data.faturaId, _abastecimento: ab.id, _motivo: data.motivo, _usuario: context.userId });
    if (r.error) throw new Error(r.error.code === "23505" ? "Este lançamento já tem pedido aguardando autorização." : r.error.message);
    return { id: r.data };
  });