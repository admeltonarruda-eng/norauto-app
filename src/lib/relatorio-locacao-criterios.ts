/** Validação cruzada do relatório de locação antes de importar (browser-safe, nada grava).
 *  Cruza contrato, km/valores, data do relatório, nome do arquivo e o padrão das importações anteriores.
 *  "bloqueia" = só grava após confirmação; "sinaliza" = aviso para conferência. */
import { mesDoNome } from "./fatura-posto-criterios";
import type { ContratoRef, GrupoContrato, Plano } from "./relatorio-locacao";

export type AchadoLoc = { criterio: "contrato" | "valores" | "periodo" | "arquivo" | "historico"; nivel: "bloqueia" | "sinaliza"; motivo: string };
export type ImportacaoAnterior = { data_relatorio: string | null; qtd_linhas: number; created_at: string };
export const SALTO_KM_RELATORIO = 50000;
export const TOL_HIST_RELATORIO = 0.3;
const lista = (a: string[]) => `${a.slice(0, 6).join(", ")}${a.length > 6 ? "…" : ""}`;

export function criteriosRelatorioLocacao(p: { plano: Plano; grupos: GrupoContrato[]; contratos: ContratoRef[]; arquivo: string; anteriores: ImportacaoAnterior[]; hoje: string }): AchadoLoc[] {
  const { plano, grupos, arquivo, anteriores, hoje } = p;
  const out: AchadoLoc[] = [];
  const ctr = new Map(p.contratos.map((c) => [c.id, c]));
  // Contrato
  const amb = grupos.filter((g) => !g.contract_id && g.candidatos.length > 1);
  if (amb.length) out.push({ criterio: "contrato", nivel: "bloqueia", motivo: `${amb.length} contrato(s) comercial(is) com mais de um contrato possível no sistema: ${lista(amb.map((g) => `${g.cliente} ${g.contratoComercial}`))}.` });
  const sem = grupos.filter((g) => !g.contract_id && g.candidatos.length <= 1);
  if (sem.length) out.push({ criterio: "contrato", nivel: "sinaliza", motivo: `${sem.length} contrato(s) comercial(is) sem contrato no sistema (ficam como pendência).` });
  const trocas = plano.itens.filter((i) => i.mudaContrato);
  if (trocas.length) out.push({ criterio: "contrato", nivel: "bloqueia", motivo: `${trocas.length} veículo(s) trocariam de contrato: ${lista(trocas.map((i) => i.l.placa))}.` });
  const encerrados = plano.itens.filter((i) => i.contratoNovo && ["encerrado", "cancelado", "inativo"].includes((ctr.get(i.contratoNovo)?.status ?? "").toLowerCase()));
  if (encerrados.length) out.push({ criterio: "contrato", nivel: "sinaliza", motivo: `${encerrados.length} veículo(s) ligados a contrato encerrado: ${lista(encerrados.map((i) => i.l.placa))}.` });
  // Valores (km e linhas repetidas)
  const dup = plano.itens.filter((i) => i.acao === "duplicada");
  if (dup.length) out.push({ criterio: "valores", nivel: "bloqueia", motivo: `Placa repetida no relatório: ${lista(dup.map((i) => i.l.placa))}.` });
  const salto = plano.itens.filter((i) => i.veiculo && i.l.km != null && i.l.km - i.veiculo.km_atual > SALTO_KM_RELATORIO);
  if (salto.length) out.push({ criterio: "valores", nivel: "bloqueia", motivo: `Km mais de ${SALTO_KM_RELATORIO.toLocaleString("pt-BR")} acima do atual: ${lista(salto.map((i) => `${i.l.placa} (${i.veiculo!.km_atual} → ${i.l.km})`))}.` });
  const desce = plano.itens.filter((i) => i.veiculo && i.l.km != null && i.l.km < i.veiculo.km_atual);
  if (desce.length) out.push({ criterio: "valores", nivel: "sinaliza", motivo: `${desce.length} veículo(s) com km do relatório abaixo do atual (o km não desce): ${lista(desce.map((i) => i.l.placa))}.` });
  // Período
  const ultima = anteriores.map((a) => a.data_relatorio).filter((d): d is string => !!d).sort().pop();
  if (ultima && plano.dataRelatorio < ultima) out.push({ criterio: "periodo", nivel: "bloqueia", motivo: `Relatório de ${plano.dataRelatorio} é mais antigo que o último importado (${ultima}).` });
  if (plano.dataRelatorio > hoje) out.push({ criterio: "periodo", nivel: "sinaliza", motivo: `Data do relatório (${plano.dataRelatorio}) está no futuro.` });
  const vencido = plano.itens.filter((i) => i.l.termino && i.l.termino < plano.dataRelatorio && /LOCADO/i.test(i.l.situacao));
  if (vencido.length) out.push({ criterio: "periodo", nivel: "sinaliza", motivo: `${vencido.length} veículo(s) LOCADO com término de contrato já passado: ${lista(vencido.map((i) => i.l.placa))}.` });
  // Nome do arquivo
  const mes = mesDoNome(arquivo);
  if (mes && mes !== plano.dataRelatorio.slice(0, 7)) out.push({ criterio: "arquivo", nivel: "bloqueia", motivo: `O nome do arquivo indica ${mes}, mas os dados são de ${plano.dataRelatorio.slice(0, 7)}.` });
  // Padrão histórico
  const qs = anteriores.slice(0, 6).map((a) => a.qtd_linhas).filter((n) => n > 0).sort((a, b) => a - b);
  if (qs.length >= 2) { const m = qs[qs.length >> 1]!; const n = plano.itens.length; if (Math.abs(n - m) / m > TOL_HIST_RELATORIO) out.push({ criterio: "historico", nivel: "sinaliza", motivo: `${n} veículo(s) no relatório, longe do habitual (${m}).` }); }
  const comContrato = plano.itens.filter((i) => i.veiculo?.contract_id).length + plano.foraDoRelatorio.length;
  if (comContrato && plano.foraDoRelatorio.length / comContrato > 0.2) out.push({ criterio: "historico", nivel: "sinaliza", motivo: `${plano.foraDoRelatorio.length} veículo(s) com contrato não aparecem no relatório (mais de 20% da frota locada): pode ser um relatório parcial.` });
  return out;
}
export const bloqueiaLoc = (a: AchadoLoc[]) => a.some((x) => x.nivel === "bloqueia");
