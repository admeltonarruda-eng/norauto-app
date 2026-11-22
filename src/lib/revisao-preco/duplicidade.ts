// Detectores de duplicidade e sobreabastecimento (browser-safe, puros). Dado ausente vira "não avaliado", nunca achado.
export interface LancPosto { id: string; veiculo_id: string | null; litros: number | null; valor_total: number | null; hora: string | null; tipo: "parcial" | "completo" | null }
export interface DuplicidadeFeatures {
  /** null = sem número de nota no lançamento. */
  documental: { chave: string; originais: string[] } | null;
  /** Mesmo veículo, mesma data, mesmo posto. */
  candidatos: LancPosto[];
  /** Outros lançamentos do mesmo posto no mesmo dia (qualquer veículo). */
  posto_dia: LancPosto[];
  janela7: { litros_total: number; km_rodados: number | null } | null;
  /** null = lançamento sem foto do cupom. */
  cupom_reuso: string[] | null;
  tipo: "parcial" | "completo" | null;
}
export interface ParamDup { litros_pct: number; valor_abs: number; minutos: number; similaridade_min: number; folga_sobre: number; parcial_min: number; identico_min: number }
export const PARAM_DUP: ParamDup = { litros_pct: 0.02, valor_abs: 0.05, minutos: 10, similaridade_min: 0.9, folga_sobre: 1.02, parcial_min: 30, identico_min: 15 };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
export const minutos = (h: string | null) => { if (!h) return null; const [a, b] = h.split(":").map(Number); return Number.isFinite(a) && Number.isFinite(b) ? a! * 60 + b! : null; };
export const chaveDocumental = (cnpj: string | null, serie: string | null, numero: string | null, chaveAcesso?: string | null) => {
  const ac = (chaveAcesso ?? "").replace(/\D/g, ""); if (ac.length === 44) return `NFE:${ac}`;
  const n = (numero ?? "").replace(/\D/g, "").replace(/^0+/, ""); if (!n) return null;
  return `${(cnpj ?? "").replace(/\D/g, "") || "SEM_CNPJ"}|${(serie ?? "").trim().toUpperCase() || "-"}|${n}`;
};

/** Similaridade 0–1: cada critério dentro da tolerância vale ≥ 0,95; fora dela vale 0. Hora ausente fica fora da média. */
export function similaridade(a: LancPosto, b: LancPosto, p: ParamDup = PARAM_DUP): { score: number; usou_hora: boolean } | null {
  if (a.litros == null || b.litros == null || a.valor_total == null || b.valor_total == null || !a.litros) return null;
  const comp = (d: number, lim: number) => (d <= lim + 1e-9 ? 1 - Math.min(d, lim) / (20 * lim) : 0);
  const s = [comp(Math.abs(a.litros - b.litros) / a.litros, p.litros_pct), comp(Math.abs(a.valor_total - b.valor_total), p.valor_abs)];
  const ma = minutos(a.hora), mb = minutos(b.hora);
  if (ma != null && mb != null) s.push(comp(Math.abs(ma - mb), p.minutos));
  return { score: s.includes(0) ? 0 : r3(s.reduce((x, y) => x + y, 0) / s.length), usou_hora: s.length === 3 };
}

type Add = (codigo: string, observado: string | number | null, esperado: string | number | null, referencia: string, chave_excecao?: string) => void;
type Nao = (regra: string, motivo: string) => void;
const par = (x: string, y: string) => [x, y].sort().join("|");

export function detectarDuplicidade(atual: LancPosto, d: DuplicidadeFeatures | undefined, v: { capacidade_tanque_l: number | null; consumo_homologado_km_l: number | null } | null, add: Add, nao: Nao, p: ParamDup = PARAM_DUP) {
  if (!d) { nao("DUP_DOCUMENTAL", "Detectores de duplicidade não executados"); return; }
  // 1 — Documental (bloqueio duro)
  if (!d.documental) nao("DUP_DOCUMENTAL", "Lançamento sem número de nota");
  else if (d.documental.originais.length) add("DUP_DOCUMENTAL", d.documental.chave, `original ${d.documental.originais[0]}`, `nota já lançada (${d.documental.originais.join(", ")})`);
  // 2 — Aproximada (retenção)
  let semHora = false;
  for (const c of d.candidatos) {
    if (c.id === atual.id) continue;
    const s = similaridade(atual, c, p); if (!s) continue;
    if (!s.usou_hora) semHora = true;
    if (s.score > p.similaridade_min) add("DUP_APROXIMADA", s.score, `≤ ${p.similaridade_min}`, `lançamento ${c.id}`, par(atual.id, c.id));
  }
  if (semHora) nao("DUP_APROXIMADA", "Hora não informada; similaridade calculada só por litros e valor");
  // 3 — Sobreabastecimento acumulado em 7 dias (bloqueio duro)
  if (!d.janela7 || !v?.capacidade_tanque_l || !v.consumo_homologado_km_l || d.janela7.km_rodados == null) nao("SOBREABASTECIMENTO_FISICO", "Sem tanque, consumo homologado ou km da janela de 7 dias");
  else {
    const limite = r3(v.capacidade_tanque_l + d.janela7.km_rodados / v.consumo_homologado_km_l);
    if (d.janela7.litros_total > limite * p.folga_sobre) add("SOBREABASTECIMENTO_FISICO", r3(d.janela7.litros_total), r3(limite * p.folga_sobre), `7 dias: tanque ${v.capacidade_tanque_l} L + ${d.janela7.km_rodados} km ÷ ${v.consumo_homologado_km_l} km/l`);
  }
  // Padrões sinalizados
  const ma = minutos(atual.hora);
  if (ma == null) { nao("DUP_PARCIAL_COMPLETO", "Hora não informada"); nao("DUP_VOLUME_IDENTICO", "Hora não informada"); }
  else {
    if (!d.tipo) nao("DUP_PARCIAL_COMPLETO", "Tipo parcial/completo não informado");
    else for (const o of d.candidatos) {
      const mo = minutos(o.hora); if (o.id === atual.id || mo == null || !o.tipo || o.tipo === d.tipo) continue;
      const [parc, comp, dt] = d.tipo === "completo" ? [o, atual, ma - mo] : [atual, o, mo - ma];
      if (dt >= 0 && dt < p.parcial_min) add("DUP_PARCIAL_COMPLETO", `${dt} min`, `≥ ${p.parcial_min} min`, `parcial ${parc.id} → completo ${comp.id}`, par(atual.id, o.id));
    }
    for (const o of d.posto_dia) {
      const mo = minutos(o.hora);
      if (o.id === atual.id || mo == null || !o.veiculo_id || o.veiculo_id === atual.veiculo_id || o.litros == null || atual.litros == null) continue;
      if (Math.abs(o.litros - atual.litros) < 0.0005 && Math.abs(mo - ma) <= p.identico_min) add("DUP_VOLUME_IDENTICO", `${atual.litros} L`, `outro veículo em ≤ ${p.identico_min} min`, `lançamento ${o.id}`, par(atual.id, o.id));
    }
  }
  if (d.cupom_reuso == null) nao("DUP_CUPOM_REUSO", "Lançamento sem foto do cupom");
  else for (const id of d.cupom_reuso) add("DUP_CUPOM_REUSO", "mesmo arquivo de cupom", "cupom exclusivo", `lançamento ${id}`, par(atual.id, id));
}
