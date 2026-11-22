// Robô de duplicidade: exclui sozinho só pares de alta confiança, sempre por `abastecimento_aplicar_ajuste_interno`
// (registrado com os valores originais, desfazer restaura; desfeito/conferido nunca se repete). Quem chama já verificou o acesso.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { encontrarDuplicados, type LancDup, type ParDuplicado } from "./duplicidade-abastecimento";

type Db = SupabaseClient<Database>;
export const REGRA_DUPLICADO = "duplicado_auto";

async function todos<T>(q: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from);
    if (error) throw new Error(error.message);
    out.push(...(data ?? [])); if (!data || data.length < 1000) return out;
  }
}

export async function calcularDuplicados(db: Db): Promise<(ParDuplicado & { filial_id: string | null })[]> {
  const [lancs, mantidos] = await Promise.all([
    todos<LancDup & { filial_id: string | null }>((f) => db.from("frota_abastecimentos").select("id,placa,data,litros,valor_total,km,origem,fatura_id,foto_cupom,filial_id").order("id").range(f, f + 999)),
    // Conferido ("está certo"/"não é duplicado", qualquer regra) ou exclusão de duplicado desfeita: nunca volta a ser excluído.
    todos<{ abastecimento_id: string | null }>((f) => db.from("frota_abastecimento_ajustes").select("abastecimento_id").or(`status.eq.mantido,and(status.eq.desfeita,regra.in.(${REGRA_DUPLICADO},duplicado_monday,duplicado_manual))`).order("id").range(f, f + 999)),
  ]);
  const ignorar = new Set(mantidos.map((m) => m.abastecimento_id).filter((x): x is string => !!x));
  const filial = new Map(lancs.map((l) => [l.id, l.filial_id]));
  return encontrarDuplicados(lancs.map((l) => ({ ...l, litros: Number(l.litros), valor_total: Number(l.valor_total) })), ignorar)
    .map((p) => ({ ...p, filial_id: filial.get(p.excluir.id) ?? null }));
}

export async function autoExcluirDuplicados(db: Db, usuario: string | null = null): Promise<{ excluidos: number; pendentes: number; falhas: string[] }> {
  const pares = await calcularDuplicados(db);
  const altas = pares.filter((p) => p.confianca === "alta");
  const falhas: string[] = []; let excluidos = 0;
  for (let i = 0; i < altas.length; i += 10) {
    await Promise.all(altas.slice(i, i + 10).map(async (p) => {
      const { data, error } = await db.rpc("abastecimento_aplicar_ajuste_interno", {
        _id: p.excluir.id, _litros: null as unknown as number, _valor: null as unknown as number, _combustivel: null as unknown as string, _excluir: true,
        _regra: REGRA_DUPLICADO, _motivo: `${p.excluir.origem === "monday" ? "Monday: " : ""}${p.motivo}`, _confianca: "alta", _automatica: true, _usuario: usuario as string,
      });
      if (error) falhas.push(error.message); else if (data) excluidos++;
    }));
  }
  return { excluidos, pendentes: pares.length - altas.length, falhas: falhas.slice(0, 10) };
}
