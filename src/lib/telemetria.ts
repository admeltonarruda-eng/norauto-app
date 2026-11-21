/** Gestão de consequência da telemetria (browser-safe).
 *  Reincidência = ocorrências não improcedentes do mesmo motorista e mesma gravidade dentro da janela (inclui a atual).
 *  Medida = degrau do plano da gravidade com a maior reincidência ≤ n (acima do último degrau, vale o último). */
export type Gravidade = "leve" | "media" | "grave" | "gravissima";
export const GRAVIDADES: Gravidade[] = ["leve", "media", "grave", "gravissima"];
export const GRAVIDADE_LABEL: Record<Gravidade, string> = { leve: "Leve", media: "Média", grave: "Grave", gravissima: "Gravíssima" };
export type Degrau = { gravidade: string; reincidencia: number; medida: string; responsavel: string; prazo_dias: number; ativo: boolean };
export type OcorrenciaRef = { motorista: string; gravidade: string; ocorrido_em: string; status: string };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replace(/\s+/g, " ");

export function reincidencia(historico: OcorrenciaRef[], atual: { motorista: string; gravidade: string; ocorrido_em: string }, janelaDias: number): number {
  const fim = new Date(atual.ocorrido_em).getTime();
  const ini = fim - janelaDias * 86400000;
  const m = norm(atual.motorista);
  return 1 + historico.filter((o) => o.status !== "improcedente" && o.gravidade === atual.gravidade && norm(o.motorista) === m
    && new Date(o.ocorrido_em).getTime() >= ini && new Date(o.ocorrido_em).getTime() <= fim).length;
}

export function medidaSugerida(plano: Degrau[], gravidade: string, n: number): Degrau | null {
  const d = plano.filter((p) => p.ativo && p.gravidade === gravidade).sort((a, b) => a.reincidencia - b.reincidencia);
  if (!d.length) return null;
  return [...d].reverse().find((p) => p.reincidencia <= n) ?? d[0]!;
}

export function prazoVencido(criadoEm: string, prazoDias: number, status: string, hoje = new Date()): boolean {
  if (status === "concluida" || status === "improcedente") return false;
  return hoje.getTime() > new Date(criadoEm).getTime() + prazoDias * 86400000;
}
