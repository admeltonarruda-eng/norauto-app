import { ehArla, kmPorLitroArla } from "@/lib/media-arla";
import { mediasPorVeiculo, type Abast } from "@/lib/abastecimento";
import { ehCombustivel } from "@/lib/fatura-posto";
import { precosMedios } from "@/lib/preco-medio";

type Lancamento = Abast & { filial_id: string | null; combustivel: string | null };

/** Partition only by the recorded branch; never infer it from today's vehicle/station. */
export function demonstrativoFiliais(lancamentos: Lancamento[], filiais: { id: string; nome: string }[], turnos: { filial_id: string | null }[]) {
  const grupos = new Map<string | null, Lancamento[]>();
  for (const filial of filiais) grupos.set(filial.id, []);
  for (const lancamento of lancamentos) {
    const grupo = grupos.get(lancamento.filial_id) ?? [];
    grupo.push(lancamento);
    grupos.set(lancamento.filial_id, grupo);
  }
  for (const turno of turnos) if (!grupos.has(turno.filial_id)) grupos.set(turno.filial_id, []);
  const total = lancamentos.reduce((s, a) => s + Number(a.valor_total), 0);
  return [...grupos].map(([id, base]) => {
    const combustivel = base.filter((a) => !a.combustivel || ehCombustivel(a.combustivel));
    const litros = combustivel.reduce((s, a) => s + Number(a.litros), 0);
    const valor = base.reduce((s, a) => s + Number(a.valor_total), 0);
    const valorCombustivel = combustivel.reduce((s, a) => s + Number(a.valor_total), 0);
    const comKml = mediasPorVeiculo(base).filter((m) => m.kml);
    return {
      id, nome: id == null ? "Sem filial informada" : filiais.find((f) => f.id === id)?.nome ?? "Filial não identificada",
      lancamentos: base.length, litros, valor,
      preco: litros ? valorCombustivel / litros : null,
      kmlArla: kmPorLitroArla(comKml.reduce((s, m) => s + (m.km ?? 0), 0), base.filter((a) => ehArla(a.combustivel)).reduce((s, a) => s + Number(a.litros), 0)),
      kml: comKml.length ? comKml.reduce((s, m) => s + (m.kml ?? 0), 0) / comKml.length : null,
      participacao: total > 0 ? valor / total * 100 : null,
      turnos: turnos.filter((t) => t.filial_id === id).length,
      produtos: precosMedios(base),
      semProduto: base.filter((a) => !a.combustivel?.trim()).length,
    };
  }).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome));
}