// Importação em massa (browser-safe): campos, mapeamento, conversão e pré-validação local. O servidor reavalia cada linha como no lançamento manual.
import { normPlaca } from "@/lib/placa";

export const CAMPOS = [
  { chave: "data", rotulo: "Data", obrigatorio: true, apelidos: ["data", "dt", "data abastecimento", "emissão", "data emissão", "data/hora"] },
  { chave: "hora", rotulo: "Hora", obrigatorio: true, apelidos: ["hora", "horario", "horário"] },
  { chave: "placa", rotulo: "Placa", obrigatorio: true, apelidos: ["placa", "veiculo", "veículo"] },
  { chave: "motorista", rotulo: "Motorista", obrigatorio: false, apelidos: ["motorista", "condutor"] },
  { chave: "posto", rotulo: "Posto (nome ou CNPJ)", obrigatorio: true, apelidos: ["posto", "estabelecimento", "cnpj"] },
  { chave: "produto", rotulo: "Produto", obrigatorio: true, apelidos: ["produto", "combustivel", "combustível"] },
  { chave: "litros", rotulo: "Litros", obrigatorio: true, apelidos: ["litros", "quantidade", "qtd", "volume", "quant", "qtde"] },
  { chave: "preco_litro", rotulo: "Preço por litro", obrigatorio: true, apelidos: ["preco", "preço", "preco litro", "preço/l", "valor unitario", "valor unitário", "val unit (r$)", "valor unit (r$)"] },
  { chave: "valor_total", rotulo: "Valor total", obrigatorio: false, apelidos: ["valor", "valor total", "total", "valor (r$)"] },
  { chave: "desconto", rotulo: "Desconto", obrigatorio: false, apelidos: ["desconto"] },
  { chave: "tipo", rotulo: "Completo/parcial", obrigatorio: false, apelidos: ["tipo", "completo"] },
  { chave: "forma_pagamento", rotulo: "Forma de pagamento", obrigatorio: false, apelidos: ["pagamento", "forma pagamento"] },
  { chave: "km", rotulo: "Odômetro", obrigatorio: false, apelidos: ["km", "odometro", "odômetro", "hodometro", "hodômetro", "km atual"] },
  { chave: "horimetro", rotulo: "Horímetro", obrigatorio: false, apelidos: ["horimetro", "horímetro"] },
  { chave: "nota_serie", rotulo: "Série da nota", obrigatorio: false, apelidos: ["serie", "série"] },
  { chave: "nf_numero", rotulo: "Número da nota", obrigatorio: false, apelidos: ["nf", "nota", "numero nota", "número nota", "cupom"] },
  { chave: "chave_acesso", rotulo: "Chave de acesso", obrigatorio: false, apelidos: ["chave", "chave acesso", "chave de acesso"] },
  { chave: "observacao", rotulo: "Observação", obrigatorio: false, apelidos: ["observacao", "observação", "obs"] },
] as const;
export type Campo = (typeof CAMPOS)[number]["chave"];
export type Mapeamento = Partial<Record<Campo, number>>;
export const LIMITE_LINHAS = 5000;
export const LOTE = 50;

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, ' ').trim();
/** Sugere o mapeamento pelo nome do cabeçalho (o usuário confirma/ajusta). */
export function sugerirMapeamento(cab: string[]): Mapeamento {
  const m: Mapeamento = {}; const usados = new Set<number>();
  for (const c of CAMPOS) {
    const i = cab.findIndex((h, k) => !usados.has(k) && c.apelidos.some((a) => sem(h) === sem(a)));
    if (i >= 0) { m[c.chave] = i; usados.add(i); }
  }
  return m;
}

/** Número em formato brasileiro ou internacional ("1.234,567", "1234.567"). */
export function numeroBr(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v ?? "").replace(/[R$\s]/g, ""); if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export function dataIso(v: unknown): string | null {
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) ?? s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const iso = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !isNaN(+d) && d.toISOString().slice(0,10) === iso ? iso : null;
}
export function horaHHMM(v: unknown): string | null {
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(11, 16);
  if (typeof v === 'number' && v >= 0 && v < 1) { const n = Math.round(v * 1440); return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`; }
  const m = String(v ?? "").trim().match(/(\d{1,2}):(\d{2})/); return m?.[1] && m[2] ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

export interface LinhaImport {
  linha: number; data: string | null; hora: string | null; placa: string; motorista: string | null; posto: string; produto: string;
  litros: number | null; preco_litro: number | null; valor_total: number | null; desconto: number; tipo: "completo" | "parcial";
  forma_pagamento: string | null; km: number | null; horimetro: number | null; nota_serie: string | null; nf_numero: string | null; chave_acesso: string | null; observacao: string | null;
}
const txt = (v: unknown) => { const s = String(v ?? "").trim(); return s || null; };

/** Converte a linha bruta pelo mapeamento e aponta erros locais (obrigatórios, formato de preço, duplicidade no próprio arquivo). */
export function converter(grade: unknown[][], m: Mapeamento, linhaCab = 1) {
  const vistos = new Map<string, number>();
  return grade.map((r, i) => {
    const g = (c: Campo) => { const i = m[c]; return i == null ? null : r[i]; };
    const preco = numeroBr(g("preco_litro"));
    const tipoTxt = sem(String(g("tipo") ?? ""));
    const l: LinhaImport = {
      linha: linhaCab + 1 + i, data: dataIso(g("data")), hora: horaHHMM(g("hora") ?? g('data')), placa: normPlaca(g("placa") ?? ""), motorista: txt(g("motorista")),
      posto: txt(g("posto")) ?? "", produto: txt(g("produto")) ?? "", litros: numeroBr(g("litros")), preco_litro: preco,
      valor_total: numeroBr(g("valor_total")), desconto: numeroBr(g("desconto")) ?? 0, tipo: tipoTxt.startsWith("parc") ? "parcial" : "completo",
      forma_pagamento: txt(g("forma_pagamento")), km: numeroBr(g("km")), horimetro: numeroBr(g("horimetro")),
      nota_serie: txt(g("nota_serie")), nf_numero: txt(g("nf_numero")), chave_acesso: txt(g("chave_acesso"))?.replace(/\D/g, "") || null, observacao: txt(g("observacao")),
    };
    const erros: string[] = [];
    if (!l.data) erros.push("Data ausente ou inválida");
    if (!l.hora) erros.push("Hora ausente ou inválida");
    if (!l.placa) erros.push("Placa ausente");
    if (!l.posto) erros.push("Posto ausente");
    if (!l.produto) erros.push("Produto ausente");
    if (!l.litros || l.litros <= 0) erros.push("Litros ausentes ou inválidos");
    if (preco == null || preco <= 0) erros.push("Preço por litro ausente");
    else if (Math.round(preco * 1000) / 1000 !== preco) erros.push("Preço com mais de 3 casas decimais");
    if (l.km != null && !Number.isInteger(l.km)) erros.push("Odômetro deve ser inteiro");
    if (l.chave_acesso && l.chave_acesso.length !== 44) erros.push("Chave de acesso deve ter 44 dígitos");
    // A collective invoice can contain multiple vehicles/products. Identity uses the transaction, never only the NF.
    const doc = l.placa && l.data && l.litros != null ? [l.placa,l.data,l.hora,sem(l.posto),sem(l.produto),l.km,l.litros,l.valor_total ?? (l.litros * (l.preco_litro ?? 0) - l.desconto)].join('|') : null;
    if (doc) { const ant = vistos.get(doc); if (ant) erros.push(`Abastecimento duplicado no arquivo (linha ${ant})`); else vistos.set(doc, l.linha); }
    return { ...l, erros };
  });
}

export type Situacao = "aprovada" | "retida" | "rejeitada";
export interface ResultadoLinha { linha: number; situacao: Situacao; decisao: string | null; score: number | null; mensagens: string[]; abastecimento_id?: string }
/** Aprovado/ressalva = aprovada; retido/bloqueado suave = retida (vai à fila); bloqueio duro ou erro = rejeitada. */
export function situacaoPorDecisao(decisao: string, duro: boolean): Situacao {
  if (duro) return "rejeitada";
  return decisao === "aprovado" || decisao === "ressalva" ? "aprovada" : "retida";
}
export const contar = (r: ResultadoLinha[]) => ({ aprovada: r.filter((x) => x.situacao === "aprovada").length, retida: r.filter((x) => x.situacao === "retida").length, rejeitada: r.filter((x) => x.situacao === "rejeitada").length });
