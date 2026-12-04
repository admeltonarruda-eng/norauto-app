import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const helper = readFileSync(new URL('./fatura-posto-fluxo.ts', import.meta.url), 'utf8');
const { TravaFluxo, respostaImportacao, rejeicaoConfirmada, LIMITE_ITENS } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(helper)).toString('base64'));
const ui = readFileSync(new URL('./ImportarFaturaPosto.tsx', import.meta.url), 'utf8');
test('trava duplo evento e libera só a geração atual', () => {
  const t = new TravaFluxo(); const a = t.iniciar();
  assert.equal(t.iniciar(), null); t.cancelar(); const b = t.iniciar();
  assert.equal(t.atual(a), false); t.finalizar(a); assert.equal(t.ocupado, true);
  t.finalizar(b); assert.equal(t.ocupado, false);
});
test('resposta RPC exige identidade e contagens inteiras não negativas', () => {
  const r = { fatura_id: '12345678-1234-1234-1234-123456789abc', inseridos: 0, alertas: 2 };
  assert.deepEqual(respostaImportacao(r), r);
  for (const x of [null, [], {}, {...r, fatura_id: ''}, {...r, inseridos: -1}, {...r, alertas: 0.5}, {...r, alertas: '1'}]) assert.throws(() => respostaImportacao(x));
});
test('timeout/transporte não é rejeição confirmada', () => {
  for (const code of ['', '08006', '57014', 'PGRST000', undefined]) assert.equal(rejeicaoConfirmada({code}), false);
  for (const code of ['23505', '42501', 'P0001', '22003']) assert.equal(rejeicaoConfirmada({code}), true);
});
test('prévia não possui RPC de validação nem cadastro de posto', () => {
  const previa = ui.split('export function FaturasImportadas')[0];
  assert.doesNotMatch(previa, /rpc\("abastecimento_validar_pela_fatura"|from\("frota_postos"\)\.insert/);
  assert.match(previa, /itens.length > LIMITE_ITENS/); assert.equal(LIMITE_ITENS, 1000);
});
test('histórico e placas paginados no servidor; UI sem corte silencioso', () => {
  assert.doesNotMatch(ui, /\.limit\(20\)|slice\(0, 500\)/);
  for (const table of ['frota_placa_correcoes', 'frota_faturas_posto', 'frota_fatura_posto_itens']) {
    const line = ui.split('\n').find(l => l.includes(`from("${table}")`));
    assert.match(line, /buscarTodas/); assert.match(line, /order\("id"\)/); assert.match(line, /range\(de, ate\)/);
  }
});
test('incerteza bloqueia reenvio mas permite consultar histórico sem limpar trava', () => {
  assert.match(ui, /Fechar e consultar histórico/);
  assert.match(ui, /if \(resultadoAtual.current !== "incerto"\) limpar\(\)/);
  assert.match(ui, /contextoPrevia.current !== contextoAtual.current/);
  assert.match(ui, /resultado !== "pendente"/); assert.match(ui, /resultado === "incerto"/);
  assert.match(ui, /falha pós-gravação/); assert.match(ui, /setResultado\("confirmado"\)/);
  assert.match(ui, /filiais.isSuccess/); assert.match(ui, /setConfirmaCriterios\(false\).*setPostoId/);
});
test('resultado tardio de leitura cancelada não substitui a leitura vigente', async () => {
  const t = new TravaFluxo(); let liberar;
  const espera = new Promise(resolve => { liberar = resolve; });
  const a = t.iniciar(); let exibido = 'novo';
  const antiga = (async () => { await espera; if (t.atual(a)) exibido = 'antigo'; })();
  t.cancelar(); const b = t.iniciar(); liberar(); await antiga;
  assert.equal(exibido, 'novo'); assert.equal(t.atual(b), true);
});
test('edição exige permissões prontas E perfil SGG; dependências reais invalidadas', () => {
  assert.equal((ui.match(/ready && !rolesLoading && pode\("abastecimento", "editar"\) && isAnyRole/g) ?? []).length, 2);
  for (const key of ['faturas-posto-resumo', 'telemetria', 'aprovacao-posto', 'minhas-tarefas']) assert.ok(ui.includes(`"${key}"`));
  assert.match(ui, /contextoAtual.current === contextoLeitura/);
});
