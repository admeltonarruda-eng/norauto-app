// Execução offline, sem bundler/dependências cloud-only:
// node --test src/lib/fatura-posto.regression.test.mjs
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const url = (s) => `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const readerUrl = url(stripTypeScriptTypes(readFileSync(new URL('./fatura-posto.ts', import.meta.url), 'utf8')));
const r = await import(readerUrl);
const c = await import(url(stripTypeScriptTypes(readFileSync(new URL('./fatura-posto-criterios.ts', import.meta.url), 'utf8')).replace('"./fatura-posto"', JSON.stringify(readerUrl))));
const linha = '03/11/2026 | MOT/ JOAO | ABC1D23 | 1.234 | 123 | DIESEL | 10,000 | 6,500 | 65,00';
test('lê período/emitente/total e normaliza milhar do km', () => {
  const ext = r.lerExtratoTexto(`POSTO TESTE | 11111111000111\nPeríodo: 01/11/2026 a 15/11/2026\n${linha}\nTotal Geral | 65,00`);
  assert.equal(ext.linhas[0].km, 1234);
  assert.equal(ext.linhas[0].litros, 10);
  assert.equal(ext.total_valor, 65);
  assert.equal(ext.periodo_inicio, '2026-11-01');
});
test('célula vazia de km não desloca cupom e não inventa km', () => {
  const ext = r.lerExtratoTexto(linha.replace('1.234', ''));
  assert.equal(ext.linhas[0].km, null);
  assert.equal(ext.linhas[0].cupom, '123');
});
test('quantidade ilegível/vazia não vira preço ou total: aciona fallback', () => {
  for (const q of ['', 'ilegivel']) assert.equal(r.lerExtratoTexto(linha.replace('10,000', q)), null);
});
test('preço vazio permanece null sem deslocar o valor', () => {
  const ext = r.lerExtratoTexto(linha.replace('6,500', ''));
  assert.equal(ext.linhas[0].preco_unitario, null);
  assert.equal(ext.linhas[0].valor, 65);
});
test('não retorna sucesso parcial ao encontrar linha de dados não reconhecida', () => {
  assert.equal(r.lerExtratoTexto(`${linha}\n${linha.replace('ABC1D23', 'SEM PLACA')}`), null);
  assert.equal(r.lerExtratoTexto(`${linha}\n${linha.replace('03/11/2026', '31/02/2026')}`), null);
});
test('repetição de página é removida, demais linhas preservadas', () => {
  assert.equal(r.lerExtratoTexto(`${linha}\n--- Página 2 ---\nCabeçalho\n${linha}\n${linha.replace('03/11', '04/11')}`).linhas.length, 2);
});
test('numBR rejeita lixo e aceita valores brasileiros e decimal com ponto', () => {
  for (const s of ['', '.', '1..2', '1.2.3', 'abc']) assert.equal(r.numBR(s), null);
  assert.equal(r.numBR('1.547,47'), 1547.47);
  assert.equal(r.numBR('1234.56'), 1234.56);
});
test('validação calendário inclui ano bissexto', () => {
  assert.equal(r.dataFaturaValida('2024-02-29'), true);
  for (const d of ['2026-02-29', '2026-04-31', '2026-13-01']) assert.equal(r.dataFaturaValida(d), false);
});
test('conciliação rejeita data impossível e quantidade infinita', () => {
  const ext = r.lerExtratoTexto(linha);
  for (const changes of [{data:'2026-02-31'}, {litros:Infinity}, {valor:NaN}]) {
    assert.equal(r.conciliarFatura({...ext, linhas:[{...ext.linhas[0], ...changes}]}, [], [])[0].situacao, 'incompleta');
  }
});
const ext = r.lerExtratoTexto(linha);
const base = {ext, arquivo:'posto_11-2026.pdf', posto:{nome:'Posto', cnpj:null, preco_litro:null}, historico:[], hoje:'2026-12-01'};
test('critérios não criam CNPJ concatenando números do arquivo', () => {
  assert.deepEqual(c.criteriosFatura({...base, ext:{...ext,emitente_cnpj:'11111111000111'}, arquivo:'11-2026_nf12345678.pdf'}), []);
});
test('critérios detectam CNPJ real diferente no arquivo', () => {
  assert.ok(c.criteriosFatura({...base, ext:{...ext,emitente_cnpj:'11111111000111'}, arquivo:'11-2026_22222222000122.pdf'}).some(d=>d.criterio==='arquivo'));
});
test('zero no valor não suprime divergência litros × preço', () => {
  assert.ok(c.criteriosFatura({...base, ext:{...ext,linhas:[{...ext.linhas[0],valor:0}]}}).some(d=>d.criterio==='valores'));
});
test('critérios detectam período invertido', () => {
  assert.ok(c.criteriosFatura({...base,ext:{...ext,periodo_inicio:'2026-12-01',periodo_fim:'2026-11-01'}}).some(d=>d.motivo.includes('posterior')));
});
test('ARLA/aditivo não levam km e placas OCR mantêm comportamento', () => {
  assert.equal(r.kmParaLancar({categoria:'ARLA',km:1234}), null);
  assert.equal(r.kmParaLancar({categoria:'OUTRO',km:1234}), null);
  assert.equal(r.normPlaca('TV00E30'), 'TVO0E30');
});
