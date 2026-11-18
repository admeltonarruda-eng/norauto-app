/**
 * Liga os bens financiados aos veículos já cadastrados na frota (browser-safe e testável).
 * Mesma regra do gatilho do banco (tg_fin_financ_ativos): o chassi manda — achado o veículo,
 * a placa cadastrada prevalece; sem chassi, liga pela placa e completa o chassi.
 */
import type { AtivoLido } from "./financiamento-leitura";

export type VeiculoFrota = { id: string; placa: string | null; chassi: string | null; renavam?: string | null; ano_modelo?: string | null; modelo?: string | null };
export type AtivoVinculado = AtivoLido & { veiculo_id?: string | null };
export type Vinculo = { veiculo: VeiculoFrota | null; origem: "chassi" | "placa" | null; placaInformada: string | null; chassiSemCadastro: boolean };

export const chassiNorm = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
const placaNorm = chassiNorm;

const tokens = (s: string | null | undefined, min: number) =>
  (s ?? "").toUpperCase().split(/[;,/|\n]+|\s+E\s+|\s{2,}|\s+/).map((t) => t.replace(/[^A-Z0-9]/g, "")).filter((t) => t.length >= min);

/**
 * A leitura às vezes põe todos os chassis (ou placas) de um lote no mesmo bem, repetido em cada unidade.
 * Distribui um chassi/placa por unidade; se faltar unidade, cria uma cópia do bem para cada chassi.
 */
export function separarChassis(ativos: AtivoVinculado[]): AtivoVinculado[] {
  const out: AtivoVinculado[] = [];
  const feitos = new Set<number>();
  ativos.forEach((a, i) => {
    if (feitos.has(i)) return;
    const ch = tokens(a.chassi, 11), pl = tokens(a.placa, 7);
    if (ch.length <= 1 && pl.length <= 1) { out.push(a); return; }
    const grupo = ativos.map((b, j) => ({ b, j })).filter(({ b }) => (b.chassi ?? "") === (a.chassi ?? "") && (b.placa ?? "") === (a.placa ?? "") && (b.descricao ?? "") === (a.descricao ?? ""));
    grupo.forEach(({ j }) => feitos.add(j));
    const n = Math.max(grupo.length, ch.length, pl.length);
    for (let k = 0; k < n; k++) {
      const base = grupo[k]?.b ?? grupo[0].b;
      out.push({ ...base, chassi: ch.length > 1 ? ch[k] ?? null : ch[0] ?? null, placa: pl.length > 1 ? pl[k] ?? null : pl[0] ?? null });
    }
  });
  return out;
}

/** Veículo da frota de um bem: chassi completo, ou final único com 8+ caracteres; sem chassi, pela placa. */
export function veiculoDoBem(a: { chassi: string | null; placa: string | null }, frota: VeiculoFrota[]): Vinculo {
  const c = chassiNorm(a.chassi), p = placaNorm(a.placa);
  if (c) {
    let v = frota.find((x) => chassiNorm(x.chassi) === c) ?? null;
    if (!v && c.length >= 8 && c.length <= 16) {
      const cands = frota.filter((x) => (chassiNorm(x.chassi) ?? "").endsWith(c));
      v = cands.length === 1 ? cands[0] : null;
    }
    return { veiculo: v, origem: v ? "chassi" : null, placaInformada: p, chassiSemCadastro: !v };
  }
  const v = p ? frota.find((x) => placaNorm(x.placa) === p) ?? null : null;
  return { veiculo: v, origem: v ? "placa" : null, placaInformada: p, chassiSemCadastro: false };
}

/** Aplica o vínculo: placa, chassi, RENAVAM e ano do cadastro da frota (placa cadastrada prevalece). */
export function vincularFrota(ativos: AtivoVinculado[], frota: VeiculoFrota[]): { ativo: AtivoVinculado; vinculo: Vinculo }[] {
  return ativos.map((a) => {
    const vinculo = veiculoDoBem(a, frota);
    const v = vinculo.veiculo;
    if (!v) return { ativo: { ...a, veiculo_id: null }, vinculo };
    return {
      ativo: { ...a, veiculo_id: v.id, placa: placaNorm(v.placa) ?? placaNorm(a.placa), chassi: chassiNorm(v.chassi) ?? chassiNorm(a.chassi), renavam: a.renavam || v.renavam || null, ano_modelo: a.ano_modelo || v.ano_modelo || null },
      vinculo,
    };
  });
}
