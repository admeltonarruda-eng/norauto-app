// Multas da frota: condutor na data da infração e prazo de indicação D-5/D-2. Browser-safe, uma regra para tela e robô.
export type EscalaCond = { placa: string | null; motorista: string | null; inicio: string | null; fim: string | null };
export type AbastCond = { placa: string | null; data: string | null; motorista: string | null };
export type Condutor = { nome: string; origem: "escala" | "abastecimento" } | null;

export const normPlaca = (p: string | null | undefined) => (p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const dia = (s: string) => s.slice(0, 10);

/** Escala vigente da placa na data (vários = ambíguo, não escolhe); senão abastecimento da placa no mesmo dia (um só motorista). */
export function condutorNaData(placa: string, dataInfracao: string, escalas: EscalaCond[], abast: AbastCond[]): Condutor {
  const p = normPlaca(placa), d = dia(dataInfracao);
  const esc = new Set(escalas.filter((e) => normPlaca(e.placa) === p && e.motorista && (!e.inicio || e.inicio <= d) && (!e.fim || e.fim >= d)).map((e) => e.motorista!.trim()));
  if (esc.size === 1) return { nome: [...esc][0]!, origem: "escala" };
  if (esc.size > 1) return null;
  const ab = new Set(abast.filter((a) => normPlaca(a.placa) === p && a.data && dia(a.data) === d && a.motorista).map((a) => a.motorista!.trim()));
  return ab.size === 1 ? { nome: [...ab][0]!, origem: "abastecimento" } : null;
}

export type MarcoMulta = "D-5" | "D-2" | "vencido" | "ok" | "sem_prazo";
const DAY = 86_400_000;
export function marcoPrazoMulta(prazo: string | null, hoje: string, situacao = "aberta"): { marco: MarcoMulta; dias: number | null } {
  if (situacao !== "aberta") return { marco: "ok", dias: null };
  if (!prazo) return { marco: "sem_prazo", dias: null };
  const dias = Math.round((Date.parse(`${dia(prazo)}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / DAY);
  if (dias < 0) return { marco: "vencido", dias };
  if (dias <= 2) return { marco: "D-2", dias };
  if (dias <= 5) return { marco: "D-5", dias };
  return { marco: "ok", dias };
}
