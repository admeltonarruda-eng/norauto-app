/** Validação cruzada da importação da folha/comprovantes (browser-safe, nada grava).
 *  Cruza empresa, valores, competência, nome do arquivo e o padrão das importações anteriores.
 *  "bloqueia" = só grava após confirmação de quem importa; "sinaliza" = aviso para conferência. */
import { mesDoNome } from "./fatura-posto-criterios";

export type NivelCriterio = "bloqueia" | "sinaliza";
export type AchadoFolha = { criterio: "empresa" | "valores" | "periodo" | "arquivo" | "historico"; nivel: NivelCriterio; motivo: string };
export type HistoricoFolha = { empresa: string; tipo: string; competencia: string; total: number | null; registros: number | null };
export const TOL_HISTORICO_FOLHA = 0.3;

const mediana = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

export function criteriosFolha(p: {
  tipo: "folha" | "comprovantes"; arquivo: string;
  empresaArquivo: string | null; empresa: string | null;
  competenciaArquivo: string | null; competencia: string | null;
  totalLido: number | null; totalEsperado: number | null; registros: number;
  historico: HistoricoFolha[]; hoje: string;
}): AchadoFolha[] {
  const out: AchadoFolha[] = [];
  const comp = (p.competencia ?? "").slice(0, 7);
  if (p.empresaArquivo && p.empresa && p.empresaArquivo !== p.empresa)
    out.push({ criterio: "empresa", nivel: "bloqueia", motivo: `O arquivo indica ${p.empresaArquivo}, mas será gravado em ${p.empresa}.` });
  if (p.totalLido != null && p.totalEsperado != null && Math.abs(p.totalLido - p.totalEsperado) > 0.05)
    out.push({ criterio: "valores", nivel: "bloqueia", motivo: `Total lido (R$ ${p.totalLido.toFixed(2)}) difere do total do PDF (R$ ${p.totalEsperado.toFixed(2)}).` });
  if (p.competenciaArquivo && comp && p.competenciaArquivo.slice(0, 7) !== comp)
    out.push({ criterio: "periodo", nivel: "bloqueia", motivo: `O arquivo é de ${p.competenciaArquivo.slice(0, 7)}, mas será gravado em ${comp}.` });
  if (comp && comp > p.hoje.slice(0, 7)) out.push({ criterio: "periodo", nivel: "sinaliza", motivo: `Competência ${comp} ainda não chegou.` });
  const n = p.arquivo.toUpperCase();
  const mes = mesDoNome(p.arquivo);
  if (mes && comp && mes !== comp) out.push({ criterio: "arquivo", nivel: "bloqueia", motivo: `O nome do arquivo indica ${mes}, diferente da competência ${comp}.` });
  const nomeEmp = /(?:^|[^A-Z])(NRT|LOG)(?![A-Z])/.exec(n)?.[1];
  if (nomeEmp && p.empresa && nomeEmp !== p.empresa) out.push({ criterio: "arquivo", nivel: "bloqueia", motivo: `O nome do arquivo cita ${nomeEmp}, mas será gravado em ${p.empresa}.` });
  const ant = p.historico.filter((h) => h.empresa === p.empresa && h.tipo === p.tipo && h.competencia.slice(0, 7) < comp)
    .sort((a, b) => b.competencia.localeCompare(a.competencia)).slice(0, 6);
  if (ant.length >= 2) {
    const tot = ant.map((h) => Number(h.total)).filter((v) => v > 0);
    const reg = ant.map((h) => Number(h.registros)).filter((v) => v > 0);
    if (tot.length >= 2 && p.totalLido != null) { const m = mediana(tot); if (Math.abs(p.totalLido - m) / m > TOL_HISTORICO_FOLHA) out.push({ criterio: "historico", nivel: "sinaliza", motivo: `Total R$ ${p.totalLido.toFixed(2)} foge do padrão dos últimos meses (mediana R$ ${m.toFixed(2)}).` }); }
    if (reg.length >= 2) { const m = mediana(reg); if (Math.abs(p.registros - m) / m > TOL_HISTORICO_FOLHA) out.push({ criterio: "historico", nivel: "sinaliza", motivo: `${p.registros} registro(s), longe do padrão dos últimos meses (${Math.round(m)}).` }); }
  }
  return out;
}
export const bloqueia = (a: AchadoFolha[]) => a.some((x) => x.nivel === "bloqueia");
