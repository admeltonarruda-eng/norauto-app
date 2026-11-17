// Documentos impressos junto com a O.S. (browser-safe, sem dependências de tela):
// - Plano de preventiva: os itens desta O.S. por plano, marcados OK / NC / NA (modelo "Plano de manutenção preventiva de veículos/equipamentos").
// - Atestado de sistema de freio, rodas e direção: obrigatório em toda O.S. (exceto preventiva só de lavagem).
// - Plano de manutenção do veículo: histórico de execuções + próximas preventivas num cronograma por quilometragem.
// O banco confere as mesmas pendências do atestado na conclusão da O.S. (trigger tg_manut_os_atestado_conclusao).
import { TOLERANCIA_PADRAO_KM, intervaloLabel, planoAplica, preverPlano, textoNorauto, type Agendamento, type OsHistorico, type Plano, type VeiculoManut } from "./manutencao";

// ---------- Atestado de freio, rodas e direção ----------
export type EstadoAtestado = "ok" | "nc" | "na";
export const ESTADO_ATESTADO_LABEL: Record<EstadoAtestado, string> = { ok: "Conforme (OK)", nc: "Não conforme (NC)", na: "Não se aplica (NA)" };

export const ITENS_ATESTADO_FREIO: { codigo: string; grupo: "Freios" | "Rodas e pneus" | "Direção"; descricao: string }[] = [
  { codigo: "F01", grupo: "Freios", descricao: "Lonas de freio" },
  { codigo: "F02", grupo: "Freios", descricao: "Pastilhas e discos de freio" },
  { codigo: "F03", grupo: "Freios", descricao: "Nível do fluido de freio" },
  { codigo: "F04", grupo: "Freios", descricao: "Cilindros do sistema de freio" },
  { codigo: "F05", grupo: "Freios", descricao: "Sistema pneumático do freio" },
  { codigo: "F06", grupo: "Freios", descricao: "Freio estacionário" },
  { codigo: "R01", grupo: "Rodas e pneus", descricao: "Estrutura das rodas" },
  { codigo: "R02", grupo: "Rodas e pneus", descricao: "Parafusos das rodas" },
  { codigo: "R03", grupo: "Rodas e pneus", descricao: "Condições dos pneus" },
  { codigo: "D01", grupo: "Direção", descricao: "Tubulações da direção" },
  { codigo: "D02", grupo: "Direção", descricao: "Caixa de direção" },
  { codigo: "D03", grupo: "Direção", descricao: "Barra e terminal de direção" },
];
const PNEUMATICO = "F05";

export type ItemAtestado = { codigo: string; descricao: string; estado: EstadoAtestado | null; obs?: string | null };
export type Atestado = { itens: ItemAtestado[]; km: number | null; inspecao_em: string | null; responsavel: string | null; funcao: string | null; observacoes?: string | null };

/** Veículo com freio a ar (ônibus, caminhão, carreta): o item pneumático se aplica. */
export const veiculoPesado = (tipo: string | null | undefined) =>
  /onibus|ônibus|caminh|carreta|cavalo|truck|rodovi/i.test(tipo ?? "") && !/micro/i.test(tipo ?? "");

/** Itens do atestado na ordem padrão, preservando o que já foi avaliado. */
export function itensAtestado(salvos: ItemAtestado[] = []): ItemAtestado[] {
  return ITENS_ATESTADO_FREIO.map((m) => {
    const s = salvos.find((x) => x.codigo === m.codigo);
    return { codigo: m.codigo, descricao: m.descricao, estado: s?.estado ?? null, obs: s?.obs ?? null };
  });
}

/** "Todos conformes": marca OK o que ainda não foi avaliado; sistema pneumático = NA em veículo leve. NC já marcado não muda. */
export function marcarTodosConformes(itens: ItemAtestado[], pesado: boolean): ItemAtestado[] {
  return itens.map((i) => (i.estado ? i : { ...i, estado: i.codigo === PNEUMATICO && !pesado ? "na" : "ok" }));
}

/** Preventiva só de lavagem (todo plano com prazo em dias) não leva atestado de freio; todas as outras O.S. levam. */
export function exigeAtestado(os: { tipo: string; planos: string[] | null }, planos: Pick<Plano, "codigo" | "intervalo_dias">[]): boolean {
  if (os.tipo !== "preventiva" || !os.planos?.length) return true;
  return !os.planos.every((c) => { const p = planos.find((x) => x.codigo === c); return !!p && p.intervalo_dias != null; });
}

export const OBS_NC_MIN = 3;
/** O que falta para o atestado valer: existir, cada item avaliado, NC com observação, responsável pela inspeção. */
export function pendenciasAtestado(a: Pick<Atestado, "itens" | "responsavel"> | null): string[] {
  if (!a) return ["atestado de freio, rodas e direção"];
  const p: string[] = [];
  const itens = itensAtestado(a.itens);
  const sem = itens.filter((i) => !i.estado).length;
  if (sem) p.push(`avaliação em ${sem} item(ns) do atestado de freio`);
  const nc = itens.filter((i) => i.estado === "nc" && (i.obs ?? "").trim().length < OBS_NC_MIN).length;
  if (nc) p.push(`observação em ${nc} item(ns) não conforme(s) do atestado de freio`);
  if (!(a.responsavel ?? "").trim()) p.push("responsável pela inspeção de freio");
  return p;
}

/** Itens NC do atestado (para destacar e para o aceite com ressalva). */
export const naoConformesAtestado = (a: Pick<Atestado, "itens"> | null) => (a ? itensAtestado(a.itens).filter((i) => i.estado === "nc") : []);

// ---------- Plano de preventiva (itens da O.S. por plano, OK / NC / NA) ----------
/** Resultado do checklist da O.S. no formato do plano impresso. */
export function marcaPlano(resultado: string | null | undefined): EstadoAtestado | null {
  if (!resultado) return null;
  if (resultado === "nao_conforme") return "nc";
  if (resultado === "nao_aplicavel") return "na";
  return "ok";
}

export type GrupoPlanoPreventiva = { codigo: string | null; nome: string; itens: { codigo: string | null; descricao: string; marca: EstadoAtestado | null; medicao: string | null }[] };
type ItemOsPlano = { plano_codigo: string | null; ordem: number; codigo: string | null; descricao: string; resultado?: string | null; medicao?: string | null };

/** Agrupa o checklist da O.S. pelos planos (na ordem da O.S.), itens incluídos à mão no fim como "Itens adicionais". */
export function planoPreventivaDaOs(itens: ItemOsPlano[], planos: Pick<Plano, "codigo" | "nome" | "intervalo_km" | "intervalo_meses" | "intervalo_dias" | "unica_vez">[]): GrupoPlanoPreventiva[] {
  const grupos: GrupoPlanoPreventiva[] = [];
  for (const i of [...itens].sort((a, b) => Number(a.plano_codigo == null) - Number(b.plano_codigo == null) || a.ordem - b.ordem)) {
    let g = grupos.find((x) => x.codigo === i.plano_codigo);
    if (!g) {
      const p = planos.find((x) => x.codigo === i.plano_codigo);
      g = { codigo: i.plano_codigo, nome: i.plano_codigo == null ? "Itens adicionais" : p ? `${p.codigo} — ${textoNorauto(p.nome)} (${intervaloLabel(p as Plano).toLowerCase()})` : i.plano_codigo, itens: [] };
      grupos.push(g);
    }
    // Ajustado/substituído contam como OK na folha: a ação vai junto da medição para não perder a informação do checklist.
    const acao = i.resultado === "substituido" ? "Substituído" : i.resultado === "ajustado" ? "Ajustado / completado" : null;
    g.itens.push({ codigo: i.codigo, descricao: textoNorauto(i.descricao), marca: marcaPlano(i.resultado), medicao: [acao, /^[\s\-—–.]*$/.test(i.medicao ?? "") ? null : i.medicao!.trim()].filter(Boolean).join(" — ") || null });
  }
  return grupos;
}

/** Km programado da preventiva: o menor "próximo km" dos planos desta O.S., sem contar a própria O.S. no histórico. */
export function kmProgramado(planos: Plano[], v: VeiculoManut, historicoSemEsta: OsHistorico[], osPlanos: string[]): number | null {
  const kms = planos.filter((p) => osPlanos.includes(p.codigo)).map((p) => preverPlano({ ...p, ativo: true }, v, historicoSemEsta).proximoKm).filter((k): k is number => k != null);
  return kms.length ? Math.min(...kms) : null;
}

// ---------- Plano de manutenção do veículo: histórico + programadas ----------
export type CelulaCronograma = { executadas: number[]; prevista: "prevista" | "vencida" | null };
export type LinhaCronograma = {
  codigo: string; nome: string; intervalo: string; celulas: CelulaCronograma[];
  /** Execuções abaixo da primeira faixa do quadro. */
  anteriores: number; proximoKm: number | null; proximaData: string | null; semKm: boolean;
};
export type Cronograma = { faixas: { de: number; ate: number; atual: boolean }[]; linhas: LinhaCronograma[] };

/**
 * Quadro "plano × faixa de km" (como o plano do fabricante: a cada 10.000, 20.000… km): marca as O.S. concluídas em cada faixa
 * (histórico) e as próximas execuções programadas (agendadas na conclusão ou previstas pelo plano), repetidas pelo intervalo do plano.
 * Uma programada já vencida aparece na faixa do km atual como "vencida".
 */
export function cronogramaManutencao(
  planos: Plano[], v: VeiculoManut, historico: (OsHistorico & { numero?: number | null })[],
  opts: { passo?: number; colunas?: number; antes?: number; agendamentos?: Agendamento[]; hoje?: string } = {},
): Cronograma {
  const passo = opts.passo ?? 10000, n = opts.colunas ?? 10, antes = opts.antes ?? 3;
  const base = Math.max(0, Math.floor(v.km_atual / passo) - antes) * passo;
  const faixas = Array.from({ length: n }, (_, i) => ({ de: base + i * passo, ate: base + (i + 1) * passo, atual: v.km_atual >= base + i * passo && v.km_atual < base + (i + 1) * passo }));
  const fim = base + n * passo;
  const ag = new Map((opts.agendamentos ?? []).map((a) => [a.codigo, a]));
  const feitas = (cod: string) => historico.filter((h) => h.status === "concluida" && h.km_fechamento != null && h.planos.includes(cod));
  const linhas = planos
    .filter((p) => planoAplica(p, v) || feitas(p.codigo).length > 0 || ag.has(p.codigo))
    .map((p): LinhaCronograma => {
      const exec = feitas(p.codigo);
      const prev = preverPlano({ ...p, ativo: true }, v, historico, TOLERANCIA_PADRAO_KM, opts.hoje);
      const a = ag.get(p.codigo);
      const primeiro = a ? a.proximoKm : prev.proximoKm;
      const prog: number[] = [];
      if (primeiro != null) {
        prog.push(primeiro);
        if (!p.unica_vez && p.intervalo_km) for (let k = primeiro + p.intervalo_km; k < fim && prog.length < 60; k += p.intervalo_km) prog.push(k);
      }
      const celulas = faixas.map((f) => {
        const venc = prog.some((k) => k <= v.km_atual) && f.atual;
        const prevista = prog.some((k) => k > v.km_atual && k >= f.de && k < f.ate);
        return { executadas: exec.filter((h) => h.km_fechamento! >= f.de && h.km_fechamento! < f.ate).map((h) => h.numero ?? 0), prevista: venc ? "vencida" as const : prevista ? "prevista" as const : null };
      });
      return {
        codigo: p.codigo, nome: textoNorauto(p.nome), intervalo: intervaloLabel(p), celulas,
        anteriores: exec.filter((h) => h.km_fechamento! < base).length,
        proximoKm: primeiro, proximaData: a ? a.proximaData : prev.proximaData, semKm: p.intervalo_km == null,
      };
    });
  return { faixas, linhas };
}

/** "70 a 80 mil km" */
export const faixaLabel = (f: { de: number; ate: number }) => `${(f.de / 1000).toLocaleString("pt-BR")} a ${(f.ate / 1000).toLocaleString("pt-BR")} mil km`;
