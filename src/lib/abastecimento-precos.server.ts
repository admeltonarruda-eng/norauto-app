// Correção automática de preço por litro (baldes de Arla, nome do produto…) usando as regras de `abastecimento-precos`.
// Roda depois de cada sincronização da planilha e quando alguém abre a revisão. Usa o cliente administrativo; quem chama já verificou o acesso.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { automaticos, revisarPrecos, type LancRevisao } from "./abastecimento-precos";

type Db = SupabaseClient<Database>;
export type ResultadoAjustePrecos = { analisados: number; corrigidos: number; pendentes: number; falhas: string[] };

async function todos<T>(q: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export async function autoAjustarPrecos(db: Db, usuario: string | null = null, aplicarAutenticado = false, ids?: string[]): Promise<ResultadoAjustePrecos> {
  const [lancs, ajustes] = await Promise.all([
    todos<LancRevisao>((f) => db.from("frota_abastecimentos").select("id,placa,data,km,litros,valor_total,combustivel,posto,origem,validado_fornecedor_em").order("id").range(f, f + 999)),
    todos<{ abastecimento_id: string | null; status: string }>((f) => db.from("frota_abastecimento_ajustes").select("abastecimento_id,status").in("status", ["aplicada", "mantido", "desfeita"]).order("id").range(f, f + 999)),
  ]);
  const conferidos = new Set(ajustes.map((a) => a.abastecimento_id).filter((x): x is string => !!x));
  const achados = revisarPrecos(lancs, conferidos);
  const auto = automaticos(achados).filter((x) => !ids || ids.includes(x.id));
  const falhas: string[] = [];
  let corrigidos = 0;
  for (let i = 0; i < auto.length; i += 10) {
    await Promise.all(auto.slice(i, i + 10).map(async (x) => {
      const s = x.sugestao!;
      const args = {
        _id: x.id, _litros: s.litros ?? (null as unknown as number), _valor: null as unknown as number, _combustivel: s.combustivel ?? (null as unknown as string),
        _excluir: false, _regra: x.regra, _motivo: x.motivo, _confianca: x.confianca,
      };
      try {
        const { data, error } = aplicarAutenticado
          ? await db.rpc("abastecimento_ajustar", args)
          : await db.rpc("abastecimento_aplicar_ajuste_interno", { ...args, _automatica: true, _usuario: usuario as string });
        if (error) falhas.push(error.message);
        else if (data) corrigidos++;
        else falhas.push(`Correção não confirmada para ${x.id}.`);
      } catch (e) { falhas.push(e instanceof Error ? e.message : "Falha ao aplicar correção."); }
    }));
  }
  return { analisados: lancs.length, corrigidos, pendentes: achados.length - corrigidos, falhas: falhas.slice(0, 10) };
}
