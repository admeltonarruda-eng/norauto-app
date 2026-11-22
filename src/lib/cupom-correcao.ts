// Decide se o robô pode corrigir sozinho o lançamento pelo cupom (aprovado pelo usuário: inclusive R$).
// Só corrige quando o cupom é legível, sem sinais de rasura/manuscrito, e placa + data batem (prova de que é o mesmo abastecimento).
// Corrige litros, valor total e combustível (quando o lançamento não tem). Placa, data e km divergentes ficam para uma pessoa.
export type ItemComp = { campo: string; cupom: string; lancamento: string; status: string };
export type CorrecaoCupom = { litros: number | null; valor: number | null; combustivel: string | null; motivo: string };

const num = (s: string) => { const n = Number(s.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };
const SUSPEITO = /rasur|emend|manuscrit|à mão|a mao|ilegív|ilegiv|promiss/i;

export function correcaoPeloCupom(comp: ItemComp[], legivel: boolean, observacoes: string[] = []): CorrecaoCupom | null {
  if (!legivel || observacoes.some((o) => SUSPEITO.test(o))) return null;
  const st = (c: string) => comp.find((x) => x.campo === c);
  if (st("Placa")?.status !== "ok" || st("Data")?.status !== "ok") return null;
  const l = st("Litros"), v = st("Valor total (R$)"), cb = st("Combustível");
  const litros = l?.status === "divergente" ? num(l.cupom) : null;
  const valor = v?.status === "divergente" ? num(v.cupom) : null;
  const combustivel = cb && cb.cupom !== "—" && cb.lancamento === "—" ? cb.cupom : null;
  if (litros == null && valor == null && combustivel == null) return null;
  if (litros != null || valor != null) {
    const pl = (valor ?? num(v?.lancamento ?? "") ?? 0) / (litros ?? num(l?.lancamento ?? "") ?? 1);
    if (!(pl >= 2 && pl <= 15)) return null; // resultado precisa ter preço por litro possível
  }
  const partes = [litros != null && `litros ${l!.lancamento} → ${l!.cupom}`, valor != null && `valor R$ ${v!.lancamento} → ${v!.cupom}`, combustivel && `combustível → ${combustivel}`].filter(Boolean);
  return { litros, valor, combustivel, motivo: `Cupom: ${partes.join("; ")} (placa e data conferem)` };
}
