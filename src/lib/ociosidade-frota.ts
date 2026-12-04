/** Snapshot do cadastro ATUAL × receita registrada por competência; não é ocupação histórica.
 * Ausência de lançamento não comprova ausência de receita. Sem custos/depreciação nesta apuração. */
import { classeDe, situacaoDe } from './relatorios-frota';
import type { Classe, VeiculoRel } from './relatorios-frota';
import { lucroPorVeiculo } from './lucro-veiculo';
import type { PeriodoIn } from './lucro-veiculo';

export interface VeiculoOciosidade extends VeiculoRel {
  disponivel_venda?: boolean;
  data_entrada?: string | null;
}
export type Periodo = PeriodoIn & { id?: string };
export type Os = { veiculo_id: string; status: string };
export type GrupoOciosidade = 'com_receita' | 'alocado_sem_receita' | 'manutencao' | 'venda' | 'uso_interno' | 'disponivel' | 'desconhecido';
export type EstadoReceita = 'positiva' | 'zero' | 'sem_registro' | 'invalida';
export type LinhaOciosidade = {
  id: string; placa: string; modelo: string | null; filial_id: string | null;
  classe: Classe; grupo: GrupoOciosidade; receita: number | null; reembolso: number | null;
  estadoReceita: EstadoReceita; elegivel: boolean; motivo: string;
};

const placaNormal = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const dataValida = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '0100-01-01') return false;
  const d = new Date(s + 'T00:00:00.000Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const valorValido = (v: unknown) =>
  (typeof v === 'number' || (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim()))) &&
  Number.isFinite(Number(v)) && Number(v) >= 0;

export function apurarOciosidade(veiculos: VeiculoOciosidade[], periodos: Periodo[], ordens: Os[], mes: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || mes < '0100-01') throw new RangeError('Mês inválido: use YYYY-MM (ano >= 0100).');
  const fim = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0));
  const fimData = fim.toISOString().slice(0, 10);
  const pendencias = new Set<string>();
  const invalidos = new Set<VeiculoOciosidade>();
  const porId = new Map<string, VeiculoOciosidade[]>();
  const porPlaca = new Map<string, VeiculoOciosidade[]>();
  for (const v of veiculos) {
    porId.set(v.id, [...(porId.get(v.id) ?? []), v]);
    const placa = placaNormal(v.placa);
    porPlaca.set(placa, [...(porPlaca.get(placa) ?? []), v]);
  }
  const invalidar = (vs: VeiculoOciosidade[], motivo: string) => {
    pendencias.add(motivo);
    vs.forEach(v => invalidos.add(v));
  };
  for (const [id, vs] of porId) if (!id.trim() || vs.length > 1) invalidar(vs, `ID de veículo vazio/duplicado: ${id}.`);
  for (const [placa, vs] of porPlaca) if (!placa || vs.length > 1) invalidar(vs, `Placa vazia/ambígua: ${placa}.`);
  for (const v of veiculos) {
    if (v.data_entrada != null && !dataValida(v.data_entrada)) invalidar([v], `Data de entrada inválida: ${v.id}.`);
    if (v.disponivel_venda !== undefined && typeof v.disponivel_venda !== 'boolean') invalidar([v], `Indicador de venda inválido: ${v.id}.`);
  }

  // Resolva a identidade ANTES de chamar a regra compartilhada: seu fallback por placa
  // não detecta ambiguidades. ID informado nunca pode cair no fallback de outra placa.
  const resolver = (p: Periodo): VeiculoOciosidade | undefined => {
    const placa = porPlaca.get(placaNormal(p.placa)) ?? [];
    if (p.veiculo_id != null) {
      const ids = porId.get(p.veiculo_id) ?? [];
      if (ids.length !== 1) {
        invalidar([...ids, ...placa], `Período órfão/ID ambíguo: ${p.id ?? '(sem ID)'} / ${p.veiculo_id}.`);
        return;
      }
      if (placaNormal(p.placa) && placaNormal(p.placa) !== placaNormal(ids[0].placa)) {
        invalidar([...ids, ...placa], `ID e placa divergentes no período: ${p.id ?? '(sem ID)'}.`);
        return;
      }
      return ids[0];
    }
    if (placa.length !== 1) {
      invalidar(placa, `Período com placa órfã/ambígua: ${p.placa}.`);
      return;
    }
    return placa[0];
  };
  const contagem = new Map<string, number>();
  for (const p of periodos) if (!p.estornado_em && p.id != null) contagem.set(p.id, (contagem.get(p.id) ?? 0) + 1);
  const aceitos: PeriodoIn[] = [];
  for (const p of periodos) {
    if (p.estornado_em) continue;
    const datasOk = dataValida(p.periodo_inicio) && dataValida(p.periodo_fim) && p.periodo_inicio <= p.periodo_fim;
    const tipoOk = ['locacao', 'adicional', 'reembolso'].includes(p.tipo);
    // Datas/tipo ilegíveis não permitem afirmar a competência; nunca os converta em zero.
    if (!datasOk || !tipoOk) {
      const v = resolver(p);
      invalidar(v ? [v] : [], `Datas/tipo inválidos no período: ${p.id ?? p.placa}.`);
      continue;
    }
    const relevante = p.tipo === 'locacao'
      ? p.periodo_inicio <= fimData && p.periodo_fim >= `${mes}-01`
      : p.periodo_inicio.slice(0, 7) === mes;
    if (!relevante) continue;
    const v = resolver(p);
    if (!valorValido(p.valor) || (p.id != null && (!p.id.trim() || contagem.get(p.id)! > 1))) {
      invalidar(v ? [v] : [], `Valor inválido ou ID de período duplicado/vazio: ${p.id ?? p.placa}.`);
      continue;
    }
    if (v && !invalidos.has(v)) aceitos.push({ ...p, veiculo_id: v.id, valor: Number(p.valor) });
  }

  const manutencao = new Set<string>();
  const osDesconhecida = new Set<string>();
  for (const os of ordens) {
    if (!porId.has(os.veiculo_id)) { pendencias.add(`O.S. órfã: ${os.veiculo_id}.`); continue; }
    if (['aberta', 'em_execucao'].includes(os.status)) manutencao.add(os.veiculo_id);
    else if (!['concluida', 'cancelada'].includes(os.status)) {
      osDesconhecida.add(os.veiculo_id);
      pendencias.add(`Status de O.S. desconhecido: ${os.veiculo_id} / ${os.status}.`);
    }
  }
  const ativos = veiculos.filter(v => v.ativo === true);
  const seguros = ativos.filter(v => !invalidos.has(v));
  const grade = new Map(lucroPorVeiculo(seguros.map(v => ({ id: v.id, placa: v.placa, depreciacao: null })),
    aceitos, [], [mes]).map(v => [v.id, v.meses[0]]));
  const linhas: LinhaOciosidade[] = ativos.map(v => {
    const cel = grade.get(v.id);
    const erro = invalidos.has(v) || (cel != null && [cel.locacao, cel.reembolso].some(n => n != null && (!Number.isFinite(n) || n < 0)));
    if (erro) pendencias.add(`Receita não apurável: ${v.id}.`);
    // receita aqui é LOCACAO + ADICIONAL; reembolso é separado e não prova locação.
    const receita = erro ? null : cel?.locacao ?? null;
    const reembolso = erro ? null : cel?.reembolso ?? null;
    const evidenciaPositiva = aceitos.some(p => p.veiculo_id === v.id && p.tipo !== 'reembolso' && Number(p.valor) > 0);
    const estadoReceita: EstadoReceita = erro ? 'invalida' : receita == null ? 'sem_registro' : evidenciaPositiva ? 'positiva' : 'zero';
    const classe = classeDe(v);
    if (classe === 'alocado' && !v.contract_id) pendencias.add(`LOCADO sem contrato vinculado: ${v.id}.`);
    const emManutencao = manutencao.has(v.id) || /MANUTEN[CÇ][AÃ]O|OFICINA/.test(situacaoDe(v).toUpperCase());
    const grupo: GrupoOciosidade = estadoReceita === 'positiva' ? 'com_receita'
      : classe === 'alocado' ? 'alocado_sem_receita'
      : emManutencao ? 'manutencao'
      : v.disponivel_venda || classe === 'venda' ? 'venda'
      : classe === 'uso_interno' ? 'uso_interno'
      : osDesconhecida.has(v.id) || erro || classe !== 'ocioso' ? 'desconhecido' : 'disponivel';
    const elegivel = classe === 'ocioso' && grupo === 'disponivel';
    const motivo = erro ? 'Dados inválidos ou identidade ambígua; corrigir pendências.'
      : elegivel ? (receita === 0 ? 'Disponível com zero registrado; candidato ao cenário.' : 'Disponível sem registro de locação; candidato hipotético, não ausência comprovada de receita.')
      : `Fora do cenário: ${grupo}${estadoReceita === 'sem_registro' ? ' (sem registro não comprova ausência de receita)' : ''}.`;
    return { id: v.id, placa: v.placa, modelo: v.modelo, filial_id: v.filial_id, classe, grupo, receita, reembolso, estadoReceita, elegivel, motivo };
  });
  const contar = (e: EstadoReceita) => linhas.filter(l => l.estadoReceita === e).length;
  const semRegistro = contar('sem_registro');
  return { linhas, total: linhas.length, semRegistro, zero: contar('zero'), comReceita: contar('positiva'), invalidos: contar('invalida'),
    indiceSemRegistro: linhas.length ? semRegistro / linhas.length * 100 : null,
    indiceSemReceitaConfirmado: null, aptosCenario: linhas.filter(l => l.elegivel).length, pendencias: [...pendencias], diasMes: fim.getUTCDate() };
}

export type EntradaSimulacao = {
  elegiveis: number; reducaoPercentual: number; diaria: number;
  diasFaturaveis: number; horizonteDias: number; custoDiario: number;
};
/** Redução relativa da base elegível. Equivalentes fracionários NÃO são contagem física.
 * Custo incremental por dia faturável; contribuição NÃO é lucro e não inclui custos fixos. */
export function simularReceita(entrada: EntradaSimulacao) {
  for (const [nome, valor] of Object.entries(entrada)) {
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) throw new RangeError(`${nome}: informe número finito não negativo.`);
  }
  const { elegiveis, reducaoPercentual, diaria, diasFaturaveis, horizonteDias, custoDiario } = entrada;
  if (![elegiveis, reducaoPercentual, diaria, diasFaturaveis, horizonteDias, custoDiario].every(Number.isFinite) ||
    !Number.isInteger(elegiveis) || reducaoPercentual > 100 || diaria <= 0 || horizonteDias <= 0 || diasFaturaveis > horizonteDias) {
    throw new RangeError('Base inteira, redução 0–100%, diária e horizonte positivos, dias faturáveis <= horizonte são obrigatórios.');
  }
  const veiculosEquivalentes = elegiveis * (reducaoPercentual / 100);
  const diasVeiculo = veiculosEquivalentes * diasFaturaveis;
  const moeda = (n: number) => Math.round(n * 100) / 100;
  const receitaBruta = moeda(diasVeiculo * diaria);
  const custoIncremental = moeda(diasVeiculo * custoDiario);
  const contribuicao = moeda(receitaBruta - custoIncremental);
  if (![veiculosEquivalentes, diasVeiculo, receitaBruta, custoIncremental, contribuicao].every(Number.isFinite)) throw new RangeError('Resultado excede a faixa numérica finita.');
  return { veiculosEquivalentes, diasVeiculo, receitaBruta, custoIncremental, contribuicao };
}
