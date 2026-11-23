import { NEXT_STEP } from "@/lib/measurement-flow";
import { documentoAtual, type DocVeiculo } from "@/lib/frota-documentos";
import { avariasNovas, entregaDoRetorno, type Avaria } from "@/lib/vistoria";
import { marcoPrazoMulta } from "@/lib/multas";

/** Etapas da medição em que a pessoa pode agir (segue o mesmo mapa de papéis da tela de medições). */
export function etapasMedicaoDaPessoa(papeis: readonly string[]): string[] {
  return Object.entries(NEXT_STEP)
    .filter(([de, p]) => de !== "rascunho" && p.roles.some((r) => papeis.includes(r)))
    .map(([de]) => de);
}

/** Avaliações de preço que ainda esperam conferência humana. */
export function avaliacoesPendentes<T extends { id: string }>(avaliacoes: T[], decididas: Iterable<string>): T[] {
  const d = new Set(decididas);
  return avaliacoes.filter((a) => !d.has(a.id));
}


/** Aviso Frota → Contratos/Medição: veículo em contrato com documento vigente vencido. Só informa. */
export function docsVencidosEmContrato<D extends DocVeiculo & { veiculo_id: string; tipo_id: string }>(
  docs: D[], veiculosEmContrato: Set<string>, hoje: string,
): D[] {
  const porChave = new Map<string, D[]>();
  for (const d of docs) {
    if (!veiculosEmContrato.has(d.veiculo_id)) continue;
    const k = `${d.veiculo_id}|${d.tipo_id}`;
    porChave.set(k, [...(porChave.get(k) ?? []), d]);
  }
  const out: D[] = [];
  for (const l of porChave.values()) { const a = documentoAtual(l); if (a?.validade && a.validade < hoje) out.push(a); }
  return out;
}

type Vist = { id: string; veiculo_id: string; tipo: string; realizada_em: string; avarias: Avaria[] };
/** Aviso Vistoria → Manutenção: devolução recente com avaria que não existia na entrega. Só sugere avaliar O.S. */
export function devolucoesComAvariaNova(vistorias: Vist[], desde: string): { retorno: Vist; novas: Avaria[] }[] {
  const out: { retorno: Vist; novas: Avaria[] }[] = [];
  for (const r of vistorias) {
    if (r.tipo !== "retorno" || r.realizada_em < desde) continue;
    const e = entregaDoRetorno(vistorias.filter((v) => v.veiculo_id === r.veiculo_id), r);
    const novas = avariasNovas(e?.avarias ?? [], r.avarias ?? []);
    if (novas.length) out.push({ retorno: r, novas });
  }
  return out;
}

/** Aviso Multas → RH/condutor: prazo de indicação em D-5, D-2 ou vencido. */
export function multasNoPrazo<M extends { prazo_indicacao: string | null; situacao: string }>(multas: M[], hoje: string) {
  return multas.map((m) => ({ m, p: marcoPrazoMulta(m.prazo_indicacao, hoje, m.situacao) }))
    .filter((x) => x.p.marco === "D-5" || x.p.marco === "D-2" || x.p.marco === "vencido");
}
