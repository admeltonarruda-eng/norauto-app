import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const raiz = new URL('../', import.meta.url);
const ler = (p) => readFile(new URL(p, raiz), 'utf8');
const url = (s) => `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(s)).toString('base64')}`;
const lavagem = url(await ler('src/lib/lavagem.ts'));
const helper = await ler('src/lib/lavagens-lote.ts');
const h = await import(url(helper.replace('"./lavagem"', JSON.stringify(lavagem))));
const ui = await ler('src/components/manutencao/LavagensLote.tsx');
const rota = await ler('src/routes/_app/manutencao/os.tsx');
const os = { id: 'os-1', tipo: 'preventiva', status: 'aberta', planos: ['LAV'] };
const file = new File(['placa,data,valor,os\nABC1234,2026-12-01,10,123'], 'relatorio.csv', { type: 'text/csv' });
test('transcrição inválida não inicia consulta ou upload', async () => {
  for (const patch of [{placa:'ERRADA'}, {data:'2026-02-31'}, {valor:'-20'}, {valor:'1..2'}]) {
    const p = portas(); const r = await h.gravarDocumento({...pedido(),linhas:[{placa:'ABC1234',data:'',valor:'',os:'',...patch}]},p,new Map());
    assert.equal(r.estado,'erro'); assert.deepEqual(p.chamadas,[]);
  }
});
const pedido = () => ({ file, osId: os.id, tipo: 'nf', aceite: true, linhas: [{ placa: 'ABC1234', data: '', valor: '', os: '' }] });
function portas(overrides = {}) {
  const chamadas = [];
  return { chamadas, permitido: () => true,
    existente: async () => { chamadas.push('consulta'); return null; },
    os: async () => { chamadas.push('revalidar'); return os; },
    upload: async () => { chamadas.push('upload'); },
    inserir: async () => { chamadas.push('insert'); return 'doc-1'; }, ...overrides };
}

test('somente abertas/em_execucao preventiva exclusivamente LAV', () => {
  assert.equal(h.elegivelLavagem(os), true);
  assert.equal(h.elegivelLavagem({ ...os, status: 'em_execucao' }), true);
  for (const patch of [{ status: 'concluida' }, { status: 'cancelada' }, { tipo: 'corretiva' }, { planos: [] }, { planos: null }, { planos: ['LAV', 'A'] }]) assert.equal(h.elegivelLavagem({ ...os, ...patch }), false);
});
test('CSV determinístico: BOM, CRLF, ordem, delimitador e valores sem inferência', () => {
  const r = h.lerCsvLavagens('﻿os;valor;data;placa\r\n123;"1.234,56";01/12/2026;ABC-1234\r\n;0;;\r\n');
  assert.deepEqual(r, [{ os: '123', valor: '1.234,56', data: '01/12/2026', placa: 'ABC-1234' }, { os: '', valor: '0', data: '', placa: '' }]);
  assert.equal(h.lerCsvLavagens('placa,data,valor,os\n"A""B",,"10,20",1')[0].placa, 'A"B');
});
test('CSV rejeita leitura parcial, cabeçalho ambíguo, colunas extras e aspas inválidas', () => {
  for (const csv of ['placa,valor\na,1', 'placa,data,valor,os,litros\na,b,c,d,e', 'placa,placa,valor,os\na,b,c,d', 'placa,data,valor,os\na,b,c', 'placa,data,valor,os\n"a,b,c,d', 'placa,data,valor,os\n"a"x,b,c,d', 'placa,data,valor,os\n', 'x'.repeat(200001), 'placa,data,valor,os\n' + 'a,b,c,d\n'.repeat(201)]) assert.throws(() => h.lerCsvLavagens(csv));
});
test('limites de arquivo sem redução silenciosa', () => {
  for (const f of [{ name: 'a.exe', size: 2 }, { name: 'a.pdf', size: 0 }, { name: 'a.csv', size: 25 * 1024 * 1024 + 1 }]) assert.throws(() => h.validarArquivo(f));
  h.validarArquivo({ name: 'A.PDF', size: 25 * 1024 * 1024 });
});
test('SHA256 estável por conteúdo + OS, não por nome; marcador seguro', async () => {
  const a = await h.chaveDocumento(file, 'a');
  assert.match(a, /^[a-f0-9]{64}$/);
  assert.equal(a, await h.chaveDocumento(new File([await file.text()], 'outro.csv'), 'a'));
  assert.notEqual(a, await h.chaveDocumento(file, 'b'));
  assert.notEqual(a, await h.chaveDocumento(new Blob(['outro']), 'a'));
  assert.equal(h.marcadorDocumento(a), `[lavagens-lote:v1:${a}]`);
  assert.throws(() => h.marcadorDocumento('%'));
});
test('grava somente documento; revalidação antes de upload; confirmação individual por id', async () => {
  let doc;
  const p = portas({ inserir: async (d) => { doc = d; return 'doc-1'; } });
  const r = await h.gravarDocumento(pedido(), p, new Map());
  assert.equal(r.estado, 'confirmado'); assert.equal(r.id, 'doc-1');
  assert.deepEqual(p.chamadas, ['consulta', 'revalidar', 'upload']);
  assert.deepEqual(Object.keys(doc).sort(), ['arquivo_nome', 'arquivo_path', 'observacao', 'os_id', 'tipo']);
  assert.equal(doc.tipo, 'nota_fiscal'); assert.equal(doc.os_id, os.id);
  assert.match(doc.arquivo_path, /^os-1\/docs\/[a-f0-9-]{36}\.csv$/);
  assert.match(doc.observacao, /^\[lavagens-lote:v1:[a-f0-9]{64}\]/);
  assert.match(doc.observacao, /Não satisfaz fiscal\/OC, não quita e não conclui/);
  assert.match(doc.observacao, /"valor":""/);
});
test('permissão, aceite, tipo e vínculo obrigatórios, sem escrita', async () => {
  for (const patch of [{ aceite: false }, { tipo: '' }, { tipo: 'toString' }, { osId: '' }]) {
    const p = portas(); assert.equal((await h.gravarDocumento({ ...pedido(), ...patch }, p, new Map())).estado, 'erro'); assert.deepEqual(p.chamadas, []);
  }
  const p = portas({ permitido: () => false });
  assert.equal((await h.gravarDocumento(pedido(), p, new Map())).estado, 'erro'); assert.deepEqual(p.chamadas, []);
});
test('OS fechada/mista ou falha de consulta bloqueiam upload', async () => {
  for (const patch of [{ status: 'concluida' }, { planos: ['LAV', 'A'] }, { id: 'outra' }]) {
    const p = portas({ os: async () => ({ ...os, ...patch }) });
    assert.equal((await h.gravarDocumento(pedido(), p, new Map())).estado, 'erro'); assert.ok(!p.chamadas.includes('upload'));
  }
  const p = portas({ existente: async () => { throw Error('RLS/timeout'); } });
  assert.equal((await h.gravarDocumento(pedido(), p, new Map())).estado, 'erro'); assert.deepEqual(p.chamadas, []);
});
test('idempotência persistente antes de escrita e local sem repetição', async () => {
  const local = new Map(), p = portas();
  await h.gravarDocumento(pedido(), p, local);
  await h.gravarDocumento(pedido(), p, local);
  assert.deepEqual(p.chamadas, ['consulta', 'revalidar', 'upload', 'insert']);
  const persistente = portas({ existente: async () => 'doc-existente' });
  assert.equal((await h.gravarDocumento(pedido(), persistente, new Map())).estado, 'existente');
  assert.deepEqual(persistente.chamadas, []);
});
test('upload/insert incertos não repetem, não removem órfãos, sem falso sucesso', async () => {
  for (const etapa of ['upload', 'inserir']) {
    const local = new Map(); let n = 0;
    const p = portas({ [etapa]: async () => { n++; throw Error('timeout'); } });
    const a = await h.gravarDocumento(pedido(), p, local), b = await h.gravarDocumento(pedido(), p, local);
    assert.equal(a.estado, 'incerto'); assert.equal(b.estado, 'incerto'); assert.equal(n, 1); assert.ok(a.path); assert.match(a.mensagem, /não repetir/);
  }
  assert.equal((await h.gravarDocumento(pedido(), portas({ inserir: async () => '' }), new Map())).estado, 'incerto');
});
test('parcial é individual: um confirmado e outro incerto, sem sucesso global', async () => {
  const local = new Map();
  const a = await h.gravarDocumento(pedido(), portas(), local);
  const b = await h.gravarDocumento({ ...pedido(), osId: 'os-2' }, portas({ os: async () => ({ ...os, id: 'os-2' }), inserir: async () => { throw Error('falha'); } }), local);
  assert.deepEqual([a.estado, b.estado], ['confirmado', 'incerto']);
});
test('contratos UI offline: seleção só memória, leitura completa e limites, URLs revogadas', () => {
  const selecionar = ui.slice(ui.indexOf('const selecionar ='), ui.indexOf('const editar ='));
  assert.match(selecionar, /readBmFile\(file, \{ completo: true \}\)/);
  assert.match(selecionar, /lerCsvLavagens/);
  assert.doesNotMatch(selecionar, /supabase|upload\(|\.insert\(/);
  assert.match(ui, /URL.createObjectURL/); assert.match(ui, /URL.revokeObjectURL/);
  assert.match(ui, /naturalWidth \* img.naturalHeight > 20_000_000/);
  assert.match(ui, /v.width \* v.height > 20_000_000/);
  assert.match(ui, /pdf.numPages > 30/);
  assert.match(ui, /finally \{ await pdf\.loadingTask\.destroy\(\); \}/);
  assert.match(ui, /multiple/); assert.match(ui, /setOcupado\(true\)/);
  assert.match(ui, /trava.current = true/);
  assert.match(ui, /patch.aceite \?\? false/);
});
test('contratos de autorização, storage e insert confirmado; fechamento/fiscal/fotos intocados', () => {
  assert.match(ui, /pode\("manutencao", "editar"\)/);
  assert.match(ui, /auth.isAnyRole\(\[\.\.\.PODE_VER\]\)/);
  assert.match(ui, /select\("id,status,tipo,planos"\)/);
  assert.match(ui, /\.insert\(doc\)\.select\("id"\)\.single\(\)/);
  assert.match(ui, /if \(r.error \|\| !r.data\?\.path\)/);
  assert.match(ui, /\.like\("observacao", `\$\{marker\}%`\)/);
  assert.match(ui, /NÃO satisfaz fiscal\/OC/); assert.match(ui, /14 fotos/);
  assert.doesNotMatch(ui + helper, /\.update\(|\.delete\(|\.remove\(|\.rpc\(|service_role|toast.success|fetch\(/);
  assert.match(rota, /<LavagensLote ordens=\{ordens.data \?\? \[\]\} veiculos=\{veiculos.data \?\? \[\]\}/);
  assert.match(rota, /<OsLavagemFotos/); assert.match(rota, /<FiscalGarantiaOs/);
});

test('transcrição editada acima do limite não inicia consulta nem escrita', async () => {
  const p = portas();
  const r = await h.gravarDocumento({ ...pedido(), linhas: [{ placa: 'x'.repeat(200001), data: '', valor: '', os: '' }] }, p, new Map());
  assert.equal(r.estado, 'erro'); assert.deepEqual(p.chamadas, []);
});
test('revogação de acesso durante revalidação impede upload', async () => {
  let autorizado = true;
  const p = portas({ permitido: () => autorizado, os: async () => { autorizado = false; return os; } });
  const r = await h.gravarDocumento(pedido(), p, new Map());
  assert.equal(r.estado, 'erro'); assert.deepEqual(p.chamadas, ['consulta']);
});
