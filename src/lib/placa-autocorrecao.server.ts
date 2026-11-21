// Corrige sozinho placas digitadas errado (planilha do SharePoint, fatura do posto) usando as regras de `placa-aprendizado`.
// Roda depois de cada sincronização da planilha e quando alguém pede na tela. Usa o cliente administrativo; quem chama já verificou o acesso.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normPlaca, placaCorrigida, placasParecidas } from "./placa";
import { confianca, decidirCorrecao, type CandidatoHist, type Ocorrencia } from "./placa-aprendizado";

type Db = SupabaseClient<Database>;
export type ResultadoAutoCorrecao = {
  analisadas: number; sugestoes: number;
  corrigidas: { origem: string; correta: string; confianca: number; lancamentos: number; evidencias: string[] }[];
};

async function todos<T>(q: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export async function autoCorrigirPlacas(db: Db, usuario: string | null = null): Promise<ResultadoAutoCorrecao> {
  const [frota, corr, orfaos, itens] = await Promise.all([
    todos((f) => db.from("manut_veiculos").select("id,placa,ativo,km_atual,filial_id").order("id").range(f, f + 999)),
    todos((f) => db.from("frota_placa_correcoes").select("placa_origem,placa_correta,rejeitada,origem").range(f, f + 999)),
    todos((f) => db.from("frota_abastecimentos").select("placa,data,km,motorista,posto").is("veiculo_id", null).order("id").range(f, f + 999)),
    todos((f) => db.from("frota_fatura_posto_itens").select("placa,data,km,motorista,fatura_id").is("veiculo_id", null).order("id").range(f, f + 999)),
  ]);
  const naFrota = new Map(frota.map((v) => [normPlaca(v.placa), v]));
  const ativas = new Map(corr.filter((c) => !c.rejeitada).map((c) => [c.placa_origem, c.placa_correta]));
  const rejeitadas = new Map<string, Set<string>>();
  corr.filter((c) => c.rejeitada && c.placa_correta).forEach((c) => rejeitadas.set(c.placa_origem, new Set([c.placa_correta!])));

  // Ocorrências por placa desconhecida (sem correção ativa).
  const grupos = new Map<string, Ocorrencia[]>();
  const add = (placa: string | null, o: Ocorrencia) => {
    const p = normPlaca(placa);
    if (!p || naFrota.has(p) || ativas.has(p) || naFrota.has(placaCorrigida(p, ativas))) return;
    grupos.set(p, [...(grupos.get(p) ?? []), o]);
  };
  orfaos.forEach((a) => add(a.placa, { data: a.data, km: a.km, motorista: a.motorista, posto: a.posto }));
  itens.forEach((i) => i.data && add(i.placa, { data: i.data, km: i.km, motorista: i.motorista, posto: null }));

  const res: ResultadoAutoCorrecao = { analisadas: grupos.size, sugestoes: 0, corrigidas: [] };
  if (!grupos.size) return res;

  // Histórico só dos veículos candidatos (placas parecidas).
  const candIds = new Set<string>();
  for (const p of grupos.keys()) placasParecidas(p, frota, 5).forEach((v) => candIds.add(v.id));
  const eventos = new Map<string, Ocorrencia[]>();
  const ids = [...candIds];
  for (let i = 0; i < ids.length; i += 100) {
    const lote = ids.slice(i, i + 100);
    const rows = await todos((f) => db.from("frota_abastecimentos").select("veiculo_id,data,km,motorista,posto").in("veiculo_id", lote).order("id").range(f, f + 999));
    rows.forEach((r) => r.veiculo_id && eventos.set(r.veiculo_id, [...(eventos.get(r.veiculo_id) ?? []), { data: r.data, km: r.km, motorista: r.motorista, posto: r.posto }]));
  }
  const hist: (CandidatoHist & { id: string; filial_id: string | null })[] = frota.filter((v) => candIds.has(v.id))
    .map((v) => ({ id: v.id, filial_id: v.filial_id, placa: v.placa, ativo: v.ativo, km_atual: v.km_atual, eventos: eventos.get(v.id) ?? [] }));

  for (const [origem, ocs] of grupos) {
    const d = decidirCorrecao(origem, ocs, hist, rejeitadas.get(origem));
    if (d.decisao === "sugestao") res.sugestoes++;
    if (d.decisao !== "automatica" || !d.melhor) continue;
    const v = hist.find((h) => normPlaca(h.placa) === d.melhor!.placa)!;
    const conf = confianca(d.melhor);
    const { error: e1 } = await db.from("frota_placa_correcoes").upsert({
      placa_origem: origem, placa_correta: v.placa, origem: "automatica", confianca: conf, rejeitada: false, created_by: usuario,
      evidencias: { evidencias: d.melhor.evidencias, alternativas: d.avaliacoes.slice(1).map((a) => ({ placa: a.placa, pontos: a.pontos })) },
      motivo: `Correção automática ${origem} → ${v.placa}: ${d.melhor.evidencias.join(" ")}`,
    }, { onConflict: "placa_origem" });
    if (e1) throw new Error(`Falha ao gravar correção de placa: ${e1.message}`);
    const { data: upd, error: e2 } = await db.from("frota_abastecimentos")
      .update({ placa: v.placa, placa_lida: origem, veiculo_id: v.id, filial_id: v.filial_id })
      .eq("placa", origem).is("veiculo_id", null).select("id");
    if (e2) throw new Error(`Falha ao vincular lançamentos de ${origem}: ${e2.message}`);
    // Hodômetro do veículo só sobe.
    const kmMax = Math.max(0, ...ocs.map((o) => o.km ?? 0));
    const evidencias = [...d.melhor.evidencias];
    if (kmMax > v.km_atual) {
      const { error: e3 } = await db.rpc("subir_km_veiculo", { _veiculo: v.id, _km: Math.round(kmMax), _origem: "correcao_placa" });
      // A placa já foi corrigida; o km recusado não desfaz a correção, mas fica visível para conferência.
      if (e3) {
        console.error(`[placa-autocorrecao] km de ${v.placa} não atualizado: ${e3.message}`);
        evidencias.push(`Km ${Math.round(kmMax)} não foi aplicado ao veículo: ${e3.message}`);
      }
    }
    res.corrigidas.push({ origem, correta: v.placa, confianca: conf, lancamentos: upd?.length ?? 0, evidencias });
  }
  return res;
}
