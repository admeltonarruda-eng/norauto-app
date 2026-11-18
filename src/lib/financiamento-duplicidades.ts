/**
 * Verificação de duplicidades do Financiamento (browser-safe e testável): roda em toda importação
 * revisada e na carteira inteira. Bloqueia só o que já está gravado igual; o resto vira aviso
 * com o motivo, para a pessoa decidir.
 */
import { diasEntre } from "./financiamento";
import { normCredor } from "./financiamento-leitura";
import { chassiNorm } from "./financiamento-frota";

export type Duplicidade = { nivel: "bloqueio" | "atencao"; tipo: "arquivo" | "documento" | "contrato" | "bem" | "parcela"; motivo: string; contratoId?: string | null };

export type ImpResumo = { id: string; arquivo_nome: string; status: string; tipo: string | null; credor_codigo: string | null; contrato_numero: string | null; periodo_ref: string | null; hash?: string | null; empresa?: string | null };
export type ContratoResumo = { id: string; numero: string; credorCodigo: string | null; empresa: string | null; valorFinanciado: number; dataLiberacao: string | null; ativos: { chassi: string | null; placa: string | null; descricao?: string | null }[] };

const placaNorm = chassiNorm;
const rot = (c: ContratoResumo) => `${c.numero}${c.empresa ? ` (${c.empresa})` : ""}`;

/** Duplicidades de uma importação em revisão contra o que já existe. */
export function duplicidadesDaImportacao(args: {
  impId: string; hash?: string | null; tipo: string; credor: string | null; numero: string | null; periodoRef: string | null;
  valorFinanciado: number | null; dataLiberacao: string | null; contratoExistenteId: string | null;
  ativos: { chassi: string | null; placa: string | null }[]; parcelas: { numero: number; vencimento: string; principal: number; total: number }[];
  contratos: ContratoResumo[]; importacoes: ImpResumo[];
}): Duplicidade[] {
  const out: Duplicidade[] = [];
  const codigo = normCredor(args.credor);
  // 1) Mesmo arquivo (conteúdo idêntico) ou mesmo documento (banco + contrato + tipo + período).
  for (const i of args.importacoes) {
    if (i.id === args.impId || !["lido", "confirmado"].includes(i.status)) continue;
    if (args.hash && i.hash === args.hash) { out.push({ nivel: "bloqueio", tipo: "arquivo", motivo: `Arquivo idêntico a "${i.arquivo_nome}" (${i.status === "confirmado" ? "já confirmado" : "aguardando revisão"}).` }); continue; }
    if (args.numero && i.contrato_numero === args.numero && i.credor_codigo === codigo && i.tipo === args.tipo && (i.periodo_ref ?? null) === (args.periodoRef ?? null))
      out.push({ nivel: i.status === "confirmado" ? "bloqueio" : "atencao", tipo: "documento", motivo: `Mesmo ${args.tipo === "contrato" ? "contrato" : "extrato"} (banco, nº ${args.numero}${args.periodoRef ? `, período ${args.periodoRef.split("-").reverse().join("/")}` : ""}) que "${i.arquivo_nome}" — ${i.status === "confirmado" ? "já confirmado" : "também aguardando revisão; confirme só um"}.` });
  }
  // 2) Outro contrato com o mesmo valor e liberação no mesmo banco (pode ser o mesmo com outro número).
  if (args.valorFinanciado && !args.contratoExistenteId) {
    for (const c of args.contratos) {
      if (c.credorCodigo !== codigo || c.numero === args.numero || Math.abs(c.valorFinanciado - args.valorFinanciado) >= 1) continue;
      if (args.dataLiberacao && c.dataLiberacao && Math.abs(diasEntre(args.dataLiberacao, c.dataLiberacao)) <= 15)
        out.push({ nivel: "atencao", tipo: "contrato", contratoId: c.id, motivo: `O contrato ${rot(c)} do mesmo banco tem o mesmo valor financiado e liberação próxima — confira se não é o mesmo contrato com outro número.` });
    }
  }
  // 3) Mesmo bem (chassi ou placa) já em outro contrato.
  const vistos = new Map<string, number>();
  for (const a of args.ativos) {
    const ch = chassiNorm(a.chassi), pl = placaNorm(a.placa);
    for (const k of [ch && `c:${ch}`, pl && `p:${pl}`].filter(Boolean) as string[]) vistos.set(k, (vistos.get(k) ?? 0) + 1);
    for (const c of args.contratos) {
      if (c.id === args.contratoExistenteId) continue;
      const hit = c.ativos.find((b) => (ch && chassiNorm(b.chassi) === ch) || (!ch && pl && placaNorm(b.placa) === pl));
      if (hit) out.push({ nivel: "atencao", tipo: "bem", contratoId: c.id, motivo: `${ch ? `Chassi ${ch}` : `Placa ${pl}`} já está no contrato ${rot(c)}${hit.descricao ? ` (${hit.descricao})` : ""}. Normal só se um contrato financia o chassi e o outro a carroceria.` });
    }
  }
  for (const [k, n] of vistos) if (n > 1) out.push({ nivel: "atencao", tipo: "bem", motivo: `${k.startsWith("c:") ? "Chassi" : "Placa"} ${k.slice(2)} aparece ${n} vezes neste documento.` });
  // 4) Parcelas repetidas na leitura.
  const porNumero = new Map<number, number>(), porVenc = new Map<string, number>();
  for (const p of args.parcelas) { porNumero.set(p.numero, (porNumero.get(p.numero) ?? 0) + 1); if (p.principal > 0) porVenc.set(p.vencimento, (porVenc.get(p.vencimento) ?? 0) + 1); }
  for (const [nr, n] of porNumero) if (n > 1) out.push({ nivel: "bloqueio", tipo: "parcela", motivo: `A parcela nº ${nr} foi lida ${n} vezes — corrija a leitura antes de gravar.` });
  for (const [v, n] of porVenc) if (n > 1) out.push({ nivel: "atencao", tipo: "parcela", motivo: `${n} amortizações com o mesmo vencimento ${v.split("-").reverse().join("/")} — confira se não é linha repetida (ou amortização extraordinária).` });
  return out;
}

/** Varredura da carteira inteira (todas as empresas): contratos, bens e arquivos repetidos. */
export function duplicidadesDaCarteira(contratos: ContratoResumo[], importacoes: ImpResumo[]): Duplicidade[] {
  const out: Duplicidade[] = [];
  for (let i = 0; i < contratos.length; i++) for (let j = i + 1; j < contratos.length; j++) {
    const a = contratos[i], b = contratos[j];
    if (a.credorCodigo === b.credorCodigo && Math.abs(a.valorFinanciado - b.valorFinanciado) < 1 && a.dataLiberacao && b.dataLiberacao && Math.abs(diasEntre(a.dataLiberacao, b.dataLiberacao)) <= 15)
      out.push({ nivel: "atencao", tipo: "contrato", contratoId: b.id, motivo: `Contratos ${rot(a)} e ${rot(b)}: mesmo banco, mesmo valor e liberação próxima.` });
  }
  const bens = new Map<string, ContratoResumo[]>();
  for (const c of contratos) for (const a of c.ativos) { const ch = chassiNorm(a.chassi); if (ch) bens.set(ch, [...(bens.get(ch) ?? []), c]); }
  for (const [ch, cs] of bens) {
    const unicos = [...new Map(cs.map((c) => [c.id, c])).values()];
    if (cs.length > unicos.length) out.push({ nivel: "atencao", tipo: "bem", contratoId: unicos[0].id, motivo: `Chassi ${ch} aparece mais de uma vez no contrato ${rot(unicos[0])}.` });
    if (unicos.length > 1) out.push({ nivel: "atencao", tipo: "bem", contratoId: unicos[1].id, motivo: `Chassi ${ch} está em ${unicos.map(rot).join(" e ")} — normal só se um financia o chassi e o outro a carroceria.` });
  }
  const pend = importacoes.filter((i) => i.status === "lido" || i.status === "confirmado");
  const porChave = new Map<string, ImpResumo[]>();
  for (const i of pend) {
    if (!i.contrato_numero) continue;
    const k = [i.credor_codigo, i.contrato_numero, i.tipo, i.periodo_ref].join("|");
    porChave.set(k, [...(porChave.get(k) ?? []), i]);
  }
  for (const l of porChave.values()) if (l.length > 1) out.push({ nivel: l.filter((i) => i.status === "confirmado").length > 1 ? "bloqueio" : "atencao", tipo: "documento", motivo: `O mesmo documento do contrato ${l[0].contrato_numero} foi enviado ${l.length} vezes: ${l.map((i) => `"${i.arquivo_nome}"`).join(", ")}.` });
  return out;
}
