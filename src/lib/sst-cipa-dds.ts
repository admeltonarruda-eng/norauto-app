// CIPA (NR-5) e DDS: situação do mandato, reuniões mensais e participação no DDS. Browser-safe.
export const PAPEL_CIPA_LABEL = { presidente: "Presidente", vice: "Vice-presidente", secretario: "Secretário", titular: "Titular", suplente: "Suplente" } as const;
export type PapelCipa = keyof typeof PAPEL_CIPA_LABEL;

const meses = (de: string, ate: string) => {
  const [a, m] = de.split("-").map(Number) as [number, number], [b, n] = ate.split("-").map(Number) as [number, number];
  return (b - a) * 12 + (n - m);
};

/** Situação do mandato: vigente, a vencer (60 dias — tempo para a eleição), encerrado ou futuro. */
export function situacaoMandato(m: { inicio: string; fim: string }, hoje: string): "futuro" | "vigente" | "a_vencer" | "encerrado" {
  if (hoje < m.inicio) return "futuro";
  if (hoje > m.fim) return "encerrado";
  const dias = (Date.parse(`${m.fim}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000;
  return dias <= 60 ? "a_vencer" : "vigente";
}

/** NR-5: reunião ordinária mensal. Meses do mandato (até hoje) sem reunião ordinária realizada, "AAAA-MM". */
export function mesesSemReuniao(m: { inicio: string; fim: string }, reunioes: { data: string; tipo: string; realizada: boolean }[], hoje: string): string[] {
  const fim = hoje < m.fim ? hoje : m.fim;
  if (fim < m.inicio) return [];
  const feitos = new Set(reunioes.filter((r) => r.realizada && r.tipo === "ordinaria").map((r) => r.data.slice(0, 7)));
  const out: string[] = [];
  const [a, mm] = m.inicio.split("-").map(Number) as [number, number];
  for (let i = 0; i <= meses(m.inicio, fim); i++) {
    const d = new Date(Date.UTC(a, mm - 1 + i, 1));
    const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    if (k === hoje.slice(0, 7)) continue; // mês corrente ainda em aberto
    if (!feitos.has(k)) out.push(k);
  }
  return out;
}

/** Participação no DDS: presentes ÷ colaboradores ativos da filial (null sem base). */
export function participacaoDds(presentes: number, ativosFilial: number): number | null {
  if (!ativosFilial) return null;
  return Math.round((Math.min(presentes, ativosFilial) / ativosFilial) * 1000) / 10;
}

/** CPF digitado no QR confere com o cadastro (só dígitos). */
export const cpfIgual = (a: string | null | undefined, b: string | null | undefined) => {
  const x = String(a ?? "").replace(/\D/g, ""), y = String(b ?? "").replace(/\D/g, "");
  return x.length === 11 && x === y;
};
