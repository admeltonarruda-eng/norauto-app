/** Análise de saúde dos contratos (prazo, reajuste, renovação/aditivo). Browser-safe e testável. */

export type PrazoSituacao = "no_prazo" | "atencao" | "critico" | "vencido" | "indeterminado";
export type Severidade = "alta" | "media" | "baixa";

export const DIAS_CRITICO = 30;
export const DIAS_ATENCAO = 90;
export const DIAS_REAJUSTE_PROXIMO = 60;

export interface ContratoBase {
  id: string;
  numero_contrato: string;
  contratada: string;
  cnpj?: string | null;
  objeto?: string | null;
  uf?: string | null;
  empresa_norauto?: string | null;
  data_inicio: string;
  data_vencimento: string;
  prazo_indeterminado?: boolean | null;
  proximo_reajuste?: string | null;
  situacao_reajuste?: string | null;
  mes_reajuste?: string | null;
  termos_aditivos?: number | null;
}

export interface Pendencia {
  tipo: "vencido" | "vencimento" | "renovacao" | "reajuste_atrasado" | "reajuste_proximo" | "cadastro";
  severidade: Severidade;
  texto: string;
  acao: string;
}

export interface ContratoAnalise extends ContratoBase {
  prazo: PrazoSituacao;
  diasRestantes: number | null;
  pctDecorrido: number;
  reajusteAtrasado: boolean;
  reajusteProximo: boolean;
  diasReajuste: number | null;
  precisaAditivo: boolean;
  pendencias: Pendencia[];
}

const DAY = 86400000;
const toDate = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);
const diffDays = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / DAY);
const norm = (s?: string | null) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

export function hojeUtc(d = new Date()): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

export function analisarContrato(c: ContratoBase, hoje: Date = hojeUtc()): ContratoAnalise {
  const ini = toDate(c.data_inicio);
  const fim = toDate(c.data_vencimento);
  const indeterminado = !!c.prazo_indeterminado;
  const dias = indeterminado ? null : diffDays(fim, hoje);

  let prazo: PrazoSituacao;
  if (indeterminado) prazo = "indeterminado";
  else if (dias! < 0) prazo = "vencido";
  else if (dias! <= DIAS_CRITICO) prazo = "critico";
  else if (dias! <= DIAS_ATENCAO) prazo = "atencao";
  else prazo = "no_prazo";

  const total = fim.getTime() - ini.getTime();
  const pctDecorrido = indeterminado || total <= 0 ? 0 : Math.max(0, Math.min(1, (hoje.getTime() - ini.getTime()) / total));

  const sit = norm(c.situacao_reajuste);
  const pedeRenovacao = sit.includes("RENOV");
  const semReajuste = sit.includes("SEM REAJUSTE");

  const diasReajuste = c.proximo_reajuste ? diffDays(toDate(c.proximo_reajuste), hoje) : null;
  const ativo = prazo !== "vencido";
  const reajusteAtrasado = ativo && !semReajuste && diasReajuste !== null && diasReajuste < 0;
  const reajusteProximo = ativo && !semReajuste && diasReajuste !== null && diasReajuste >= 0 && diasReajuste <= DIAS_REAJUSTE_PROXIMO;
  const precisaAditivo = prazo === "vencido" || prazo === "critico" || pedeRenovacao;

  const pendencias: Pendencia[] = [];
  if (prazo === "vencido") {
    pendencias.push({ tipo: "vencido", severidade: "alta", texto: `Vencido há ${Math.abs(dias!)} dias`, acao: "Formalizar termo aditivo de prazo ou encerrar o contrato" });
  } else if (prazo === "critico") {
    pendencias.push({ tipo: "vencimento", severidade: "alta", texto: `Vence em ${dias} dias`, acao: "Iniciar renovação / aditivo de prazo imediatamente" });
  } else if (prazo === "atencao") {
    pendencias.push({ tipo: "vencimento", severidade: "media", texto: `Vence em ${dias} dias`, acao: "Negociar renovação com o cliente" });
  }
  if (pedeRenovacao && prazo !== "vencido") {
    pendencias.push({ tipo: "renovacao", severidade: "media", texto: `Situação: ${c.situacao_reajuste}`, acao: "Acompanhar a renovação em andamento" });
  }
  if (reajusteAtrasado) {
    pendencias.push({ tipo: "reajuste_atrasado", severidade: "alta", texto: `Reajuste previsto há ${Math.abs(diasReajuste!)} dias`, acao: "Aplicar o reajuste e registrar o aditivo de preço" });
  } else if (reajusteProximo) {
    pendencias.push({ tipo: "reajuste_proximo", severidade: "baixa", texto: `Reajuste em ${diasReajuste} dias`, acao: "Preparar cálculo do reajuste" });
  }
  if (!c.cnpj) {
    pendencias.push({ tipo: "cadastro", severidade: "baixa", texto: "CNPJ não informado", acao: "Completar o cadastro da empresa" });
  }

  return { ...c, prazo, diasRestantes: dias, pctDecorrido, reajusteAtrasado, reajusteProximo, diasReajuste, precisaAditivo, pendencias };
}

const PESO: Record<Severidade, number> = { alta: 0, media: 1, baixa: 2 };

export function resumoCarteira(contratos: ContratoBase[], hoje: Date = hojeUtc()) {
  const lista = contratos.map((c) => analisarContrato(c, hoje));
  const conta = (f: (a: ContratoAnalise) => boolean) => lista.filter(f).length;
  const porPrazo: Record<PrazoSituacao, number> = { no_prazo: 0, atencao: 0, critico: 0, vencido: 0, indeterminado: 0 };
  lista.forEach((a) => { porPrazo[a.prazo]++; });

  const atencao = lista
    .filter((a) => a.pendencias.some((p) => p.severidade !== "baixa" || p.tipo === "reajuste_proximo"))
    .sort((a, b) => {
      const sa = Math.min(...a.pendencias.map((p) => PESO[p.severidade]));
      const sb = Math.min(...b.pendencias.map((p) => PESO[p.severidade]));
      return sa - sb || (a.diasRestantes ?? 99999) - (b.diasRestantes ?? 99999);
    });

  return {
    lista,
    total: lista.length,
    vigentes: lista.length - porPrazo.vencido,
    porPrazo,
    precisamAditivo: conta((a) => a.precisaAditivo),
    reajustesAtrasados: conta((a) => a.reajusteAtrasado),
    reajustesProximos: conta((a) => a.reajusteProximo),
    comAditivos: conta((a) => (a.termos_aditivos ?? 0) > 0),
    totalAditivos: lista.reduce((s, a) => s + (a.termos_aditivos ?? 0), 0),
    atencao,
  };
}
