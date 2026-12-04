import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ui = readFileSync(new URL('../src/components/abastecimento/ImportarFaturaPosto.tsx', import.meta.url), 'utf8');
test('modelo conhecido é avaliado antes de fallback IA e retorna sem consultas/mutações', () => {
 const preview = ui.indexOf('if (modeloCascao)');
 assert.ok(preview > 0 && preview < ui.indexOf('const r = await ler('));
 assert.match(ui, /if \(modeloCascao\) \{ setCascao\(modeloCascao\); setLeitura\("automatica"\); return; \}/);
});
test('cobrança reconhecida mas inválida não passa silenciosamente para IA', () => {
 assert.ok(ui.includes('Relatório de cobrança reconhecido, mas a tabela completa não foi validada.'));
});
test('confirmação recusa relatório agregado e não usa seu Extrato como abastecimentos', () => {
 assert.match(ui, /if \(cascao\) \{ setErroEtapa/);
 assert.doesNotMatch(ui, /setExt\((?:modeloCascao|cascao)\.extrato\)/);
 assert.match(ui, /Não é número de nota fiscal/);
 assert.match(ui, /O arquivo não declara o período de fechamento/);
});
