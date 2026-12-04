// Offline: node --test tests/posto-cascao.node.test.mjs
// layout.txt: pdftotext -layout do PDF real, sem endereço/cliente.
// browser.txt: glyphs reais pdfplumber, Y baseline arredondado, X crescente,
// células por gaps >1pt, join(' | '), simulando readBmFile sem pdfjs/cloud.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const source = readFileSync(new URL('../src/lib/fatura-posto-cascao.ts', import.meta.url), 'utf8');
const { lerFaturaPostoCascao: ler } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const fixture = name => readFileSync(new URL(`./fixtures/posto-cascao/${name}.txt`, import.meta.url), 'utf8');
const layout = fixture('layout'), browser = fixture('browser');
for (const [name, text] of [['layout', layout], ['browser', browser]]) {
  test(`${name}: 19 documentos, totais e metadados do PDF real`, () => {
    const r = ler(text);
    assert.ok(r);
    assert.equal(r.documentos.length, 19);
    assert.equal(r.extrato.total_valor, 24876.01);
    assert.equal(r.metadados.quantidade_reportada, 3316.973);
    assert.equal(r.metadados.fatura_numero, '35069');
    assert.equal(r.metadados.fatura_emissao, '2026-12-02');
    assert.equal(r.metadados.fatura_vencimento, '2026-12-05');
    assert.equal(r.metadados.movimentos_inicio, '2026-11-17');
    assert.equal(r.metadados.movimentos_fim, '2026-11-30');
    assert.equal(r.metadados.periodo_fechamento, null);
    assert.equal(r.extrato.periodo_inicio, null);
    assert.equal(r.extrato.periodo_fim, null);
    assert.equal(r.extrato.nota_fiscal, null);
    assert.equal(r.extrato.emitente_cnpj, '22955868000188');
    assert.deepEqual(r.metadados.codigos_sem_classificacao, ['10A', 'PRO']);
    assert.ok(r.extrato.linhas.every(l => l.produto === null));
    assert.equal(r.importacao_bloqueada, true);
    assert.deepEqual(r.bloqueios.map(b => b.codigo), ['CODIGOS_SEM_CLASSIFICACAO', 'AGREGADO_MISTO']);
    const mistos = r.documentos.filter(d => d.agregado_misto);
    assert.equal(mistos.length, 4);
    assert.ok(mistos.every(d => d.itens === '10A,PRO' && d.preco_unitario === null));
    assert.equal(mistos[0].quantidade, 178.73);
    assert.equal(mistos[0].valor, 1405.20);
    assert.equal(r.extrato.linhas[5].preco_unitario, null);
    assert.equal(r.documentos[3].km, 679999);
    assert.equal(r.documentos[9].km, 68849);
    assert.deepEqual(r.warnings.find(w => w.codigo === 'KM_REGRESSIVO').documentos, ['NC.319988-0', 'NC.321059-0']);
  });
  const lines = text.split('\n'), first = lines.find(s => s.startsWith('NC.'));
  const reject = (title, mutate) => test(`${name}: rejeita ${title} sem resultado parcial`, () => assert.equal(ler(mutate(text)), null));
  reject('subtotal ausente', t => t.split('\n').filter(s => !s.startsWith('Sub.')).join('\n'));
  reject('total ausente', t => t.split('\n').filter(s => !s.startsWith('Total Qtde')).join('\n'));
  reject('contagem divergente', t => t.replace('Conta(s): 19', 'Conta(s): 18'));
  reject('quantidade divergente', t => t.replace('3316,973', '3316,974'));
  reject('soma monetária divergente', t => t.replace('24.876,01', '24.876,02'));
  reject('documento omitido', t => t.replace(first + '\n', ''));
  reject('documento duplicado', t => t.replace(first, first + '\n' + first));
  reject('ID ilegível', t => t.replace('NC.319494-0', 'NC.ILEGIVEL'));
  reject('data impossível', t => t.replace('17/11/26', '31/11/26'));
  reject('vencimento impossível', t => t.replace('05/12/2026', '32/12/2026'));
  reject('vencimento de documento divergente', t => t.replace('05/12/26 ', '06/12/26 '));
  reject('movimento posterior à fatura', t => t.replace('17/11/26', '03/12/26'));
  reject('placa ausente', t => t.replace('SZV-5F18', 'SEM PLACA'));
  reject('litros ilegíveis', t => t.replace('141,23', '???'));
  reject('valor atual divergente', t => t.replace(first, first.replace(/1\.045,10\s*$/, '1.045,11')));
  reject('preço inconsistente', t => t.replace('7,400', '8,400'));
  reject('cabeçalho errado', t => t.replace('Litros', 'QtdeOutra'));
  reject('segunda fatura', t => t.replace('35069', '35069').replace(first, '35070 02/12/2026 05/12/2026\n' + first));
  reject('conteúdo após total', t => t + '\nNC.999999-0 ILEGIVEL');
  test(`${name}: código desconhecido permanece bruto, jamais diesel`, () => {
    const r = ler(text.replace('10A', 'XYZ'));
    assert.ok(r.metadados.codigos_sem_classificacao.includes('XYZ'));
    assert.equal(r.extrato.linhas[0].produto, null);
    assert.equal(r.documentos[0].itens, 'XYZ');
  });
}
test('layout e browser resultam na mesma estrutura', () => assert.deepEqual(ler(layout), ler(browser)));
test('células vazias posicionais Token/Atr/preço não deslocam valor', () => {
  const withBlanks = browser.replaceAll(/^(NC\.\S+) \| (\d{2}\/\d{2}\/\d{2}) \| (\d{2}\/\d{2}\/\d{2}) \| /gm, '$1 | | $2 | $3 | | ')
    .replace('178,73 | 1.405,20', '178,73 | | 1.405,20');
  assert.deepEqual(ler(withBlanks), ler(browser));
});
test('formato estranho e entrada excessiva retornam null', () => {
  assert.equal(ler('DIESEL 35069 24.876,01'), null);
  assert.equal(ler(layout + ' '.repeat(200001)), null);
});
test('fixture não inclui cliente/endereço/contato', () => {
  for (const t of [layout, browser]) assert.doesNotMatch(t, /NORAUTO|RODOVIA|RUA TANCREDO|@|30\.181\.350|NILVANI|JRULTRAGAZ/);
});
test('único import é type-only de Extrato, sem dependências runtime', () => {
  assert.match(source, /import type \{ Extrato \} from "\.\/fatura-posto"/);
  const stripped = stripTypeScriptTypes(source);
  assert.doesNotMatch(stripped, /\bimport\s|\brequire\(|\bfetch\(|\bprocess\.|\bBuffer\b/);
});
