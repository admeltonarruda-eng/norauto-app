import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = name => readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8');
const url = code => `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(code)).toString('base64')}`;
const relatorios = url(source('relatorios-frota'));
const lucro = url(source('lucro-veiculo'));
const { apurarOciosidade: apurar, simularReceita: simular } = await import(url(source('ociosidade-frota')
  .replaceAll("from './relatorios-frota'", `from '${relatorios}'`)
  .replaceAll("from './lucro-veiculo'", `from '${lucro}'`)));
const v = (id = 'a', extras = {}) => ({ id, placa: `ABC${id === 'a' ? '1234' : '5678'}`, modelo: 'Modelo', tipo: null, contract_id: null, filial_id: 'filial', km_atual: 0, ativo: true, observacoes: 'Situação: DISPONÍVEL', ...extras });
const p = (extras = {}) => ({ veiculo_id: 'a', placa: 'ABC1234', periodo_inicio: '2024-02-01', periodo_fim: '2024-02-29', valor: 290, tipo: 'locacao', estornado_em: null, ...extras });
const ap = (vs = [v()], ps = [], os = [], mes = '2024-02') => apurar(vs, ps, os, mes);
const entrada = extras => ({ elegiveis: 3, reducaoPercentual: 50, diaria: 100, diasFaturaveis: 20, horizonteDias: 30, custoDiario: 25, ...extras });

test('base atual inclui todos os ativos, mesmo entrada posterior; nunca reconstrói histórico', () => {
  const r = ap([v(), v('b', { data_entrada: '2025-01-01' }), v('c', { ativo: false, placa: 'CCC1234' })]);
  assert.equal(r.total, 2); assert.equal(r.semRegistro, 2); assert.equal(r.indiceSemRegistro, 100);
  assert.equal(r.indiceSemReceitaConfirmado, null); assert.equal(r.aptosCenario, 2); assert.equal(r.diasMes, 29);
  assert.equal(ap([], []).indiceSemRegistro, null);
});
test('ausência, zero explícito, receita e invalidez são estados distintos e exaustivos', () => {
  const vs = [v(), v('b'), v('c', { placa: 'CCC1234' }), v('d', { placa: 'DDD1234' })];
  const r = ap(vs, [p({ veiculo_id: 'b', placa: 'ABC5678', valor: 0 }), p({ veiculo_id: 'c', placa: 'CCC1234' }), p({ veiculo_id: 'd', placa: 'DDD1234', valor: '' })]);
  assert.deepEqual([r.semRegistro, r.zero, r.comReceita, r.invalidos], [1, 1, 1, 1]);
  assert.deepEqual(r.linhas.map(l => l.receita), [null, 0, 290, null]);
  assert.equal(r.indiceSemRegistro, 25); assert.equal(r.aptosCenario, 2);
});
test('rateio compartilhado entre meses; adicional e reembolso na competência inicial', () => {
  const ps = [p({ periodo_inicio: '2024-01-16', periodo_fim: '2024-02-14', valor: 300 }), p({ tipo: 'adicional', valor: '25.50' }), p({ tipo: 'reembolso', valor: 80 })];
  const r = ap([v()], ps).linhas[0];
  assert.equal(r.receita, 165.5); assert.equal(r.reembolso, 80); assert.equal(r.grupo, 'com_receita'); assert.equal(r.elegivel, false);
});
test('reembolso isolado não constitui receita de locação nem zero confirmado', () => {
  const r = ap([v()], [p({ tipo: 'reembolso', valor: 90 })]);
  assert.equal(r.linhas[0].receita, null); assert.equal(r.linhas[0].reembolso, 90);
  assert.equal(r.semRegistro, 1); assert.equal(r.zero, 0); assert.equal(r.aptosCenario, 1);
});
test('estornos excluídos inclusive inválidos e duplicados; mês sem lançamento permanece null', () => {
  const r = ap([v()], [p({ valor: NaN, tipo: 'ruim', estornado_em: '2024-03-01' }), p({ periodo_inicio: '2024-01-01', periodo_fim: '2024-01-31' })]);
  assert.equal(r.semRegistro, 1); assert.equal(r.invalidos, 0); assert.deepEqual(r.pendencias, []);
});
test('LOCADO sem contrato é alocado com pendência; vínculo tem prioridade sobre reserva', () => {
  for (const extra of [{ observacoes: 'Situação: LOCADO' }, { contract_id: 'c' }]) {
    const r = ap([v('a', extra)]); assert.equal(r.linhas[0].classe, 'alocado');
    assert.equal(r.linhas[0].grupo, 'alocado_sem_receita'); assert.equal(r.aptosCenario, 0);
    if (!extra.contract_id) assert.match(r.pendencias.join(' '), /LOCADO sem contrato/);
  }
});
test('grupos operacionais bloqueiam cenário; O.S. concluída/cancelada não bloqueia', () => {
  for (const [extra, os, grupo] of [
    [{}, [{ veiculo_id: 'a', status: 'aberta' }], 'manutencao'],
    [{}, [{ veiculo_id: 'a', status: 'em_execucao' }], 'manutencao'],
    [{ observacoes: 'Situação: MANUTENÇÃO' }, [], 'manutencao'],
    [{ disponivel_venda: true }, [], 'venda'],
    [{ observacoes: 'Situação: PARA VENDA' }, [], 'venda'],
    [{ observacoes: 'Situação: USO INTERNO' }, [], 'uso_interno'],
    [{ observacoes: null }, [], 'desconhecido'],
    [{}, [{ veiculo_id: 'a', status: '???' }], 'desconhecido'],
  ]) { const r = ap([v('a', extra)], [], os); assert.equal(r.linhas[0].grupo, grupo); assert.equal(r.aptosCenario, 0); }
  for (const status of ['concluida', 'cancelada']) assert.equal(ap([v()], [], [{ veiculo_id: 'a', status }]).aptosCenario, 1);
  assert.match(ap([v()], [], [{ veiculo_id: 'orfao', status: 'aberta' }]).pendencias.join(' '), /O.S. órfã/);
});
test('receita positiva prevalece no agrupamento sem liberar manutenção/venda', () => {
  assert.equal(ap([v('a', { disponivel_venda: true })], [p()]).linhas[0].grupo, 'com_receita');
  assert.equal(ap([v()], [p()], [{ veiculo_id: 'a', status: 'aberta' }]).aptosCenario, 0);
});
test('datas, tipos e valores malformados nunca viram zero nem candidato', () => {
  const erros = [
    ...[NaN, Infinity, -1, '', ' ', '1,00', 'Infinity', null, false, {}, []].map(valor => ({ valor })),
    { periodo_inicio: '2024-02-30' }, { periodo_fim: '2024-02-00' },
    { periodo_inicio: '2024-03-01' }, { periodo_fim: '2024-13-01' },
    { periodo_inicio: '' }, { tipo: 'qualquer' }, { tipo: null },
  ];
  for (const extra of erros) {
    const r = ap([v()], [p(extra)]); assert.equal(r.invalidos, 1, JSON.stringify(extra));
    assert.equal(r.zero, 0); assert.equal(r.semRegistro, 0); assert.equal(r.linhas[0].receita, null); assert.equal(r.aptosCenario, 0);
  }
});
test('erro não fica escondido por outro lançamento válido', () => {
  const r = ap([v()], [p(), p({ valor: 'inválido' })]);
  assert.equal(r.invalidos, 1); assert.equal(r.comReceita, 0); assert.equal(r.linhas[0].receita, null);
});
test('duplicidades de IDs de veículos ou períodos não duplicam receita e bloqueiam cenário', () => {
  const r = ap([v(), v('a', { placa: 'ZZZ1234' })], [p()]);
  assert.equal(r.total, 2); assert.equal(r.invalidos, 2); assert.equal(r.aptosCenario, 0);
  const duplo = ap([v()], [p({ id: 'p' }), p({ id: 'p' })]);
  assert.equal(duplo.invalidos, 1); assert.equal(duplo.linhas[0].receita, null);
});
test('placa normalizada única permite fallback apenas sem ID; ambígua é bloqueada', () => {
  assert.equal(ap([v()], [p({ veiculo_id: null, placa: 'abc-1234' })]).linhas[0].receita, 290);
  const r = ap([v(), v('b', { placa: 'abc-1234' })], [p({ veiculo_id: null })]);
  assert.equal(r.invalidos, 2); assert.equal(r.aptosCenario, 0); assert.match(r.pendencias.join(' '), /ambígua/);
});
test('ID órfão não cai no fallback; conflito ID/placa não transfere receita', () => {
  const r = ap([v()], [p({ veiculo_id: 'inexistente' })]);
  assert.equal(r.invalidos, 1); assert.equal(r.linhas[0].receita, null); assert.match(r.pendencias.join(' '), /órfão/);
  const conflito = ap([v(), v('b')], [p({ veiculo_id: 'b' })]);
  assert.equal(conflito.invalidos, 2); assert.equal(conflito.comReceita, 0);
  assert.match(ap([v()], [p({ veiculo_id: null, placa: 'ZZZ0000' })]).pendencias.join(' '), /órfã/);
});
test('cadastro inválido, meses inválidos e anos bissextos', () => {
  for (const extra of [{ data_entrada: '2024-02-30' }, { disponivel_venda: 'não' }]) assert.equal(ap([v('a', extra)]).invalidos, 1);
  for (const mes of ['2024-13', '2024-00', '2024-2', '24-02', '0099-02', '2024-02-01']) assert.throws(() => ap([], [], [], mes), RangeError);
  assert.equal(ap([], [], [], '2023-02').diasMes, 28); assert.equal(ap([], [], [], '2024-04').diasMes, 30);
});
test('apuração determinística e sem mutação das entradas', () => {
  const vs = [Object.freeze(v())]; const ps = [Object.freeze(p())]; const os = [Object.freeze({ veiculo_id: 'a', status: 'concluida' })];
  const antes = JSON.stringify([vs, ps, os]); const r = ap(Object.freeze(vs), Object.freeze(ps), Object.freeze(os));
  assert.deepEqual(r, ap(vs, ps, os)); assert.equal(JSON.stringify([vs, ps, os]), antes);
});
test('simulação relativa usa equivalentes fracionários, contribuição e custo por dia faturável', () => {
  assert.deepEqual(simular(entrada()), { veiculosEquivalentes: 1.5, diasVeiculo: 30, receitaBruta: 3000, custoIncremental: 750, contribuicao: 2250 });
  assert.equal(simular(entrada({ custoDiario: 150 })).contribuicao, -1500);
  assert.equal(simular(entrada({ reducaoPercentual: 0 })).receitaBruta, 0);
  assert.equal(simular(entrada({ elegiveis: 0 })).veiculosEquivalentes, 0);
  assert.equal(simular(entrada({ reducaoPercentual: 100, diasFaturaveis: 30 })).diasVeiculo, 90);
});
test('período válido fora da competência não invalida a identidade do mês atual', () => {
  const r = ap([v()], [p(), p({id:'antigo', veiculo_id:'ausente',periodo_inicio:'2020-01-01',periodo_fim:'2020-01-31'})]);
  assert.equal(r.linhas[0].estadoReceita,'positiva'); assert.equal(r.linhas[0].receita,290);
});
test('rateio positivo arredondado não vira zero explícito nem oportunidade', () => {
  const r = ap([v()], [p({valor:0.01,periodo_inicio:'2024-01-01',periodo_fim:'2024-12-31'})]);
  assert.equal(r.linhas[0].estadoReceita,'positiva'); assert.equal(r.linhas[0].elegivel,false);
});
test('cenário exige parâmetros explícitos finitos, faixas, tarifa e horizonte positivos', () => {
  for (const nome of Object.keys(entrada())) for (const valor of [undefined, null, '', '1', NaN, Infinity, -1]) {
    assert.throws(() => simular(entrada({ [nome]: valor })), RangeError, `${nome}=${valor}`);
  }
  for (const extra of [{ elegiveis: 0.5 }, { reducaoPercentual: 101 }, { diaria: 0 }, { horizonteDias: 0 }, { diasFaturaveis: 31 }, { diaria: Number.MAX_VALUE }]) assert.throws(() => simular(entrada(extra)), RangeError);
  assert.equal(simular(entrada({ diasFaturaveis: 0, custoDiario: 0 })).contribuicao, 0);
});
