// Reconhece sozinho placas digitadas errado nas fontes de abastecimento (browser-safe, testado).
// Aprende com o dia a dia: compara a placa desconhecida com veículos de placa parecida usando o histórico real
// de cada veículo (evolução do hodômetro, motoristas que costumam abastecê-lo e postos). Só corrige sozinho quando
// as evidências apontam um único veículo; correções desfeitas pelo usuário nunca voltam a ser aplicadas.
import { normPlaca, placaValida, placasParecidas } from "./placa";

export type Ocorrencia = { data: string; km: number | null; motorista: string | null; posto: string | null };
export type CandidatoHist = { placa: string; ativo: boolean; km_atual: number; eventos: Ocorrencia[] };
export type Avaliacao = {
  placa: string; pontos: number; evidencias: string[];
  km: "compativel" | "incompativel" | "sem_dado"; motorista: boolean;
};
export type Decisao = { decisao: "automatica" | "sugestao" | "sem_candidato"; melhor: Avaliacao | null; avaliacoes: Avaliacao[] };

/** Regras de confiança (ajuste aqui). */
export const APRENDIZADO = { kmPorDiaMax: 1000, folgaKm: 50, diasMotorista: 90, minimoAutomatico: 75, vantagemMinima: 30 };

const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const fmtKm = (n: number) => n.toLocaleString("pt-BR");

/** Nome do motorista comparável: sem acento, sem "MOT/", só palavras de 3+ letras. */
export function tokensMotorista(m: string | null | undefined): string[] {
  return String(m ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
    .replace(/\bMOT(ORISTA)?\b\.?\/?/g, " ").replace(/[^A-Z ]/g, " ").split(/\s+/).filter((t) => t.length >= 3);
}
/** Mesmo motorista: nome igual, ou 2 palavras em comum, ou nome de uma palavra igual à primeira do outro. */
export function mesmoMotorista(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = tokensMotorista(a), y = tokensMotorista(b);
  if (!x.length || !y.length) return false;
  if (x.join(" ") === y.join(" ")) return true;
  const comuns = x.filter((t) => y.includes(t)).length;
  if (comuns >= 2) return true;
  return (x.length === 1 || y.length === 1) && x[0] === y[0];
}

/** O km do lançamento cabe na evolução do hodômetro do veículo (entre o abastecimento anterior e o seguinte)? */
export function kmCabe(o: Ocorrencia, eventos: Ocorrencia[]): boolean | null {
  if (o.km == null || o.km <= 0) return null;
  const comKm = eventos.filter((e) => e.km != null && e.km > 0);
  const ant = comKm.filter((e) => e.data <= o.data).sort((a, b) => b.data.localeCompare(a.data) || (b.km! - a.km!))[0];
  const seg = comKm.filter((e) => e.data >= o.data).sort((a, b) => a.data.localeCompare(b.data) || (a.km! - b.km!))[0];
  if (!ant && !seg) return null;
  const { kmPorDiaMax: max, folgaKm: folga } = APRENDIZADO;
  if (ant && (o.km < ant.km! - folga || o.km - ant.km! > max * (dias(o.data, ant.data) + 1))) return false;
  if (seg && (o.km > seg.km! + folga || seg.km! - o.km > max * (dias(seg.data, o.data) + 1))) return false;
  return true;
}

export function avaliarCandidato(origem: string, ocorrencias: Ocorrencia[], c: CandidatoHist): Avaliacao {
  const ev: string[] = [];
  const p = normPlaca(origem), q = normPlaca(c.placa);
  const pos = [...p].findIndex((ch, i) => ch !== q[i]);
  let pontos = 40;
  ev.push(`Placa com 1 caractere diferente (${p[pos] ?? "?"} → ${q[pos] ?? "?"}).`);

  const testes = ocorrencias.map((o) => ({ o, ok: kmCabe(o, c.eventos) })).filter((t) => t.ok !== null);
  let km: Avaliacao["km"] = "sem_dado";
  if (testes.length) {
    const ruins = testes.filter((t) => !t.ok);
    if (ruins.length) {
      km = "incompativel"; pontos -= 100;
      ev.push(`Hodômetro não combina: ${fmtKm(ruins[0].o.km!)} km em ${ruins[0].o.data.split("-").reverse().join("/")} fora da evolução do ${q}.`);
    } else {
      km = "compativel"; pontos += 35;
      ev.push(`Hodômetro combina com a evolução do ${q} em ${testes.length} lançamento(s).`);
    }
  }
  const motorista = ocorrencias.some((o) => o.motorista && c.eventos.some((e) => dias(e.data, o.data) <= APRENDIZADO.diasMotorista && mesmoMotorista(o.motorista, e.motorista)));
  if (motorista) { pontos += 20; ev.push(`Mesmo motorista que costuma abastecer o ${q}.`); }
  const postos = new Set(c.eventos.map((e) => tokensMotorista(e.posto).join(" ")).filter(Boolean));
  if (ocorrencias.some((o) => o.posto && postos.has(tokensMotorista(o.posto).join(" ")))) { pontos += 5; ev.push("Posto onde o veículo costuma abastecer."); }
  if (!c.ativo) { pontos -= 15; ev.push(`${q} está inativo.`); }
  return { placa: q, pontos, evidencias: ev, km, motorista };
}

/**
 * Decide a correção de uma placa desconhecida. Automática só quando: um candidato com pontuação ≥ mínimo,
 * hodômetro sem conflito, evidência real (km ou motorista) e vantagem clara sobre o segundo. Senão, sugestão.
 */
export function decidirCorrecao(origem: string, ocorrencias: Ocorrencia[], frota: CandidatoHist[], rejeitadas: ReadonlySet<string> = new Set()): Decisao {
  if (!placaValida(origem)) return { decisao: "sem_candidato", melhor: null, avaliacoes: [] };
  const cands = placasParecidas(origem, frota, 5).filter((c) => !rejeitadas.has(normPlaca(c.placa)));
  const av = cands.map((c) => avaliarCandidato(origem, ocorrencias, c)).sort((a, b) => b.pontos - a.pontos);
  if (!av.length) return { decisao: "sem_candidato", melhor: null, avaliacoes: [] };
  const [m, s] = av;
  const auto = m.pontos >= APRENDIZADO.minimoAutomatico && m.km !== "incompativel" && (m.km === "compativel" || m.motorista)
    && (!s || m.pontos - s.pontos >= APRENDIZADO.vantagemMinima);
  return { decisao: auto ? "automatica" : "sugestao", melhor: m, avaliacoes: av };
}

/** Confiança 0–100 para exibir. */
export const confianca = (a: Avaliacao) => Math.max(0, Math.min(100, a.pontos));
