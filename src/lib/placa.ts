// Placa no padrão único do sistema (browser-safe): só letras e números, maiúsculas, sem "-" ou espaço.
// O banco aplica a mesma regra por gatilho (placa_norm) em todas as tabelas com placa.

export const normPlaca = (p: unknown) =>
  String(p ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Placa válida: antiga (ABC1234) ou Mercosul (ABC1D23). */
export const placaValida = (p: unknown) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(normPlaca(p));

/** Busca por placa aceita "ABC-1234", "abc 1234" ou "ABC1234". */
export const buscaTemPlaca = (placa: string | null | undefined, busca: string) => {
  const b = normPlaca(busca);
  return !!b && normPlaca(placa).includes(b);
};

export type Correcao = { placa_origem: string; placa_correta: string | null };

/** Placa a usar depois das correções cadastradas (placa_correta nula = não é da frota, fica como está). */
export function placaCorrigida(placa: string, correcoes: Map<string, string | null>) {
  const p = normPlaca(placa);
  const c = correcoes.get(p);
  return c ? c : p;
}

const PARECIDOS: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", S: "5", B: "8", Z: "2", G: "6", T: "7" };
const canon = (c: string) => PARECIDOS[c] ?? c;

/**
 * Placas da frota que parecem ser a placa digitada: até 1 caractere diferente (letras/números parecidos contam como iguais).
 * Ordena por menos diferenças e prefere veículos ativos.
 */
export function placasParecidas<T extends { placa: string; ativo?: boolean }>(placa: string, frota: T[], max = 3): T[] {
  const p = normPlaca(placa);
  if (p.length !== 7) return [];
  const pontua = (q: string) => {
    let difs = 0, fracas = 0;
    for (let i = 0; i < 7; i++) {
      if (p[i] === q[i]) continue;
      if (canon(p[i]) === canon(q[i])) fracas++; else difs++;
    }
    return { difs, fracas };
  };
  return frota
    .map((v) => ({ v, s: pontua(normPlaca(v.placa)) }))
    .filter(({ v, s }) => normPlaca(v.placa).length === 7 && normPlaca(v.placa) !== p && s.difs + s.fracas <= 1 + (s.difs === 0 ? 1 : 0))
    .sort((a, b) => a.s.difs - b.s.difs || a.s.fracas - b.s.fracas || Number(b.v.ativo !== false) - Number(a.v.ativo !== false))
    .slice(0, max)
    .map(({ v }) => v);
}
