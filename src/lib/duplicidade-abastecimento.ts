// Duplicidade de abastecimentos (browser-safe): uma regra para o robô horário, o botão e a tela de revisão.
// Mesmo abastecimento = mesma placa e dia, mesmos litros e valor (idêntico) ou um deles com vírgula/ponto deslocado
// (×/÷ 10, 100, 1000 em litros ou valor). Km diferente (>50) = abastecimentos distintos. Mantém-se a fonte mais confiável.
import { normPlaca } from "./placa";

export type LancDup = { id: string; placa: string; data: string; litros: number; valor_total: number; km: number | null; origem: string; fatura_id?: string | null; foto_cupom?: string | null };
export type ParDuplicado = { manter: LancDup; excluir: LancDup; tipo: "identico" | "formato"; confianca: "alta" | "media"; motivo: string };

export const PRIORIDADE_ORIGEM: Record<string, number> = { planilha_sharepoint: 5, fatura_posto: 4, motorista: 3, qr: 3, manual: 2, monday: 1 };
const FATORES = [10, 100, 1000];
const igual = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const plausivel = (l: LancDup) => l.litros > 0 && l.valor_total / l.litros >= 3 && l.valor_total / l.litros <= 12;

/** "identico", "formato" ou null quando os dois não são o mesmo abastecimento. */
export function mesmoAbastecimento(a: LancDup, b: LancDup): "identico" | "formato" | null {
  if (a.id === b.id || normPlaca(a.placa) !== normPlaca(b.placa) || a.data !== b.data) return null;
  if (a.km != null && b.km != null && Math.abs(a.km - b.km) > 50) return null;
  const l1 = Number(a.litros), v1 = Number(a.valor_total), l2 = Number(b.litros), v2 = Number(b.valor_total);
  if (igual(l1, l2, 0.01) && igual(v1, v2, 0.01)) return "identico";
  for (const f of FATORES) {
    if (igual(v1, v2, 0.01) && (igual(l1 * f, l2, 0.05 * f) || igual(l1, l2 * f, 0.05 * f))) return "formato";
    if (igual(l1, l2, 0.01) && (igual(v1 * f, v2, 0.05 * f) || igual(v1, v2 * f, 0.05 * f))) return "formato";
  }
  return null;
}

const nota = (l: LancDup) => (PRIORIDADE_ORIGEM[l.origem] ?? 0) * 10 + (plausivel(l) ? 5 : 0) + (l.fatura_id ? 2 : 0) + (l.foto_cupom ? 1 : 0);

/** Pares duplicados. Alta confiança (exclusão automática) só quando as fontes são diferentes, o excluído é de fonte menos confiável
 *  e não é da planilha (a planilha é a fonte da verdade e seria lida de novo); o resto fica para revisão. */
export function encontrarDuplicados(lancs: LancDup[], ignorar: Set<string> = new Set()): ParDuplicado[] {
  const grupos = new Map<string, LancDup[]>();
  for (const l of lancs) { const k = `${normPlaca(l.placa)}|${l.data}`; (grupos.get(k) ?? grupos.set(k, []).get(k)!).push(l); }
  const out: ParDuplicado[] = []; const usados = new Set<string>();
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const ord = [...g].sort((x, y) => nota(y) - nota(x) || x.id.localeCompare(y.id));
    for (let i = 0; i < ord.length; i++) {
      const manter = ord[i]!; if (usados.has(manter.id)) continue;
      for (let j = i + 1; j < ord.length; j++) {
        const excluir = ord[j]!; if (usados.has(excluir.id) || ignorar.has(excluir.id)) continue;
        const tipo = mesmoAbastecimento(manter, excluir); if (!tipo) continue;
        if (tipo === "formato" && !plausivel(manter)) continue;
        usados.add(excluir.id);
        const fontes = manter.origem !== excluir.origem && (PRIORIDADE_ORIGEM[manter.origem] ?? 0) > (PRIORIDADE_ORIGEM[excluir.origem] ?? 0);
        const alta = fontes && excluir.origem !== "planilha_sharepoint";
        out.push({ manter, excluir, tipo, confianca: alta ? "alta" : "media",
          motivo: `Duplicidade (${tipo === "identico" ? "lançamento idêntico" : "vírgula/ponto no lugar errado"}): ${excluir.origem} ${excluir.litros} L / R$ ${excluir.valor_total} repete ${manter.origem} ${manter.litros} L / R$ ${manter.valor_total} (placa ${normPlaca(manter.placa)}, ${manter.data}). Mantido o lançamento de ${manter.origem}.` });
      }
    }
  }
  return out;
}
