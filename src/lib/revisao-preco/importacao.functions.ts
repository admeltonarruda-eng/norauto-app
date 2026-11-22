import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lancamentoSchema, totalCalculado } from "./lancamento";
import { situacaoPorDecisao, LOTE, type ResultadoLinha } from "./importacao";

const linha = z.object({
  linha: z.number().int(), data: z.string().nullable(), hora: z.string().nullable(), placa: z.string().max(10), motorista: z.string().max(120).nullable(), posto: z.string().max(200),
  produto: z.string().max(40), litros: z.number().nullable(), preco_litro: z.number().nullable(), valor_total: z.number().nullable(), desconto: z.number(), tipo: z.enum(["completo", "parcial"]),
  forma_pagamento: z.string().max(40).nullable(), km: z.number().nullable(), horimetro: z.number().nullable(), nota_serie: z.string().max(10).nullable(), nf_numero: z.string().max(20).nullable(),
  chave_acesso: z.string().max(44).nullable(), observacao: z.string().max(1000).nullable(),
});
const entrada = z.object({ filial_id: z.string().uuid(), linhas: z.array(linha).min(1).max(LOTE) });
type Entrada = z.infer<typeof entrada>;
const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Resolve placa/posto (visíveis ao usuário) e monta o mesmo lançamento da tela manual. */
async function montar(sb: SupabaseClient, d: Entrada) {
  const placas = [...new Set(d.linhas.map((l) => l.placa).filter(Boolean))];
  const [v, p] = await Promise.all([
    sb.from("manut_veiculos").select("id,placa").in("placa", placas),
    sb.from("frota_postos").select("id,nome,cnpj"),
  ]);
  if (v.error) throw new Error(v.error.message); if (p.error) throw new Error(p.error.message);
  const veic = new Map((v.data ?? []).map((x) => [String(x.placa).toUpperCase(), x.id as string]));
  const porNome = new Map<string, string[]>(); const porCnpj = new Map<string, string>();
  for (const x of p.data ?? []) { const k = sem(x.nome); porNome.set(k, [...(porNome.get(k) ?? []), x.id]); if (x.cnpj) porCnpj.set(x.cnpj.replace(/\D/g, ""), x.id); }
  return d.linhas.map((l) => {
    const erros: string[] = [];
    const veiculo_id = veic.get(l.placa); if (!veiculo_id) erros.push(`Placa ${l.placa || "—"} não encontrada nas suas filiais`);
    const dig = l.posto.replace(/\D/g, ""); const nomes = porNome.get(sem(l.posto)) ?? [];
    const posto_id = dig.length === 14 ? porCnpj.get(dig) : nomes.length === 1 ? nomes[0] : undefined;
    if (!posto_id) erros.push(nomes.length > 1 ? `Posto "${l.posto}" tem mais de um cadastro; use o CNPJ` : `Posto "${l.posto}" não cadastrado`);
    const valor = l.valor_total ?? (l.litros && l.preco_litro ? totalCalculado(l.litros, l.preco_litro, l.desconto) : null);
    const parsed = lancamentoSchema.safeParse({ ...l, filial_id: d.filial_id, veiculo_id, posto_id, valor_total: valor, cupom_path: null, cupom_sha256: null });
    if (!parsed.success) erros.push(...parsed.error.issues.map((i) => i.message));
    return { l, erros: [...new Set(erros)], lanc: parsed.success && !erros.length ? parsed.data : null };
  });
}

/** Prévia em lote: cada linha passa pela mesma avaliação do lançamento manual; nada é gravado. */
export const previaImportacao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => entrada.parse(d))
  .handler(async ({ data, context }) => {
    const { previa } = await import("./lancamento-dados.server");
    const out: ResultadoLinha[] = [];
    for (const x of await montar(context.supabase, data)) {
      if (!x.lanc) { out.push({ linha: x.l.linha, situacao: "rejeitada", decisao: null, score: null, mensagens: x.erros }); continue; }
      try {
        const { r } = await previa(context.supabase, x.lanc);
        const duros = r.achados.filter((a) => a.bloqueio_duro);
        out.push({ linha: x.l.linha, situacao: situacaoPorDecisao(r.decisao, duros.length > 0), decisao: r.decisao, score: r.score, mensagens: (duros.length ? duros : r.achados).map((a) => `${a.mensagem}${a.esperado != null ? ` (esperado: ${a.esperado})` : ""}`) });
      } catch (e) { out.push({ linha: x.l.linha, situacao: "rejeitada", decisao: null, score: null, mensagens: [(e as Error).message] }); }
    }
    return out;
  });

/** Gravação em lote: cada linha é reavaliada e gravada pelo mesmo caminho do lançamento manual (bloqueio duro recusa). */
export const gravarImportacao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => entrada.parse(d))
  .handler(async ({ data, context }) => {
    const { gravarLancamento } = await import("./lancamento-dados.server");
    const out: ResultadoLinha[] = [];
    for (const x of await montar(context.supabase, data)) {
      if (!x.lanc) { out.push({ linha: x.l.linha, situacao: "rejeitada", decisao: null, score: null, mensagens: x.erros }); continue; }
      try {
        const r = await gravarLancamento(context.supabase, context.userId, x.lanc, "importacao_rp");
        out.push({ linha: x.l.linha, situacao: situacaoPorDecisao(r.decisao, false), decisao: r.decisao, score: r.score, mensagens: r.avisos, abastecimento_id: r.abastecimento_id });
      } catch (e) { out.push({ linha: x.l.linha, situacao: "rejeitada", decisao: null, score: null, mensagens: [(e as Error).message] }); }
    }
    return out;
  });
