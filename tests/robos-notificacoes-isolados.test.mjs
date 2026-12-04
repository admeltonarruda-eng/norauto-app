import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

// Executa os handlers reais sem resolver imports de servidor, rede ou dependências.
const base = new URL('../src/routes/api/public/jobs/', import.meta.url);
const confere = (r, contexto) => { if (r.error) throw new Error(`${contexto}: ${r.error.message}`); return r; };
async function executar(nome, options = {}) {
  const writes = [], finals = [], sends = [], logs = [];
  const rows = {
    manut_cliente_placas: [{ contract_id: 'c', email_normalizado: 'a@example.test', veiculo_id: 'v' }],
    contracts: [{ id: 'c', contratada: 'Cliente', area_cliente_qr: true }],
    manut_satisfacao_config: [], manut_cliente_satisfacao: [], manut_satisfacao_lembretes: [],
    manut_preventivas_agendadas: [{ id: 'ag', veiculo_id: 'v', planos: ['P'], proximo_km: 100, proxima_data: '2026-01-01' }],
    manut_veiculos: [{ id: 'v', placa: 'ABC1234', km_atual: 100, contract_id: 'c' }],
    manut_cliente_avisos_emails: [], manut_qr_tokens: { token: 'token' },
    user_roles: [{ user_id: 'u' }], profiles: [{ email: 'a@example.test' }],
    frota_doc_tipos: [], frota_veiculo_documentos: [], frota_multas: [],
    chamado_setores: { id: 'set' }, chamado_servicos: { id: 'serv' },
    robo_integrity_rules: [{ id: 'rule' }], robo_feature_health_daily: [],
    ...options.rows,
  };
  const db = { from(table) {
    let op = 'read', payload;
    const resolve = () => {
      if (op !== 'read') writes.push({ table, op, payload });
      const failure = options.fail?.(table, op, payload);
      if (failure === 'throw') throw new Error('transport');
      return { data: rows[table] ?? [], count: 0, error: failure ? { message: 'database failure' } : null };
    };
    const q = { then: (a,b) => Promise.resolve().then(resolve).then(a,b) };
    for (const k of ['select','eq','in','limit','order','is','not','gte','maybeSingle']) q[k] = () => q;
    for (const k of ['insert','upsert','update']) q[k] = p => { op=k; payload=p; return q; };
    return q;
  }, async rpc(name) {
    if (options.rpcThrow === name) throw new Error('rpc transport');
    return { data: { ok: options.rpcNotOk !== name }, error: options.rpcFail === name ? { message: 'rpc failed' } : null };
  } };
  const modules = {
    '@/integrations/supabase/client.server': { supabaseAdmin: db },
    '@/lib/robo-execucao.server': { finalizarRobo: async (...args) => { finals.push(args.slice(1)); if (options.finalFail) throw new Error('persist failed'); } },
    '@/lib/email-templates/send-email': { sendTemplateEmail: async (...args) => { sends.push(args); if (options.sendFail) throw new Error('send failed'); return { sent: !options.suppress }; } },
    '@/lib/url-publica': { URL_PUBLICA: 'https://example.test' },
    '@/lib/satisfacao-cliente': { resolverConfig: () => ({}), deveLembrar: () => true, perguntasAtivas: () => [] },
    '@/lib/manutencao': { previsaoDeAgendamento: () => ({ situacao: 'vencida' }) },
    '@/lib/aviso-manutencao': { deveAvisar: () => 'vencida' },
    '@/lib/frota-documentos': { painelDocumentos: () => options.documentos ?? [], marcoRegua: () => 'vencido', MARCO_REGUA_LABEL: { vencido: 'Vencido' } },
    '@/lib/multas': { marcoPrazoMulta: () => ({ marco: 'D-5', dias: 5 }) },
    '@/lib/segundo-plano.server': { emSegundoPlano: () => false },
    '@/lib/robo/saude': { alertasSaude: () => options.alertas ?? [] },
  };
  let source = stripTypeScriptTypes(await readFile(new URL(`${nome}.ts`, base), 'utf8'));
  source = source.replace(/^import[^\n]*\n/gm, '').replace('export const Route', 'const Route').replace(/import\(/g, 'load(');
  source += '\nreturn Route.server.handlers.POST({ request: {} });';
  const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
  let ticks = 0;
  const Clock = class extends Date { static now() { return Date.now() + (options.budget && ++ticks > 2 ? 30000 : 0); } };
  const response = await new AsyncFunction('load','createFileRoute','authenticateCronRequest','confere','statusRodada','console','Date',source)(
    async id => { assert.ok(modules[id], id); return modules[id]; }, () => x => x, async () => null,
    confere, (_, falhas) => falhas.length ? 'parcial' : 'ok', { error: (...args) => logs.push(args) }, Clock,
  );
  return { response, body: await response.json(), writes, finals, sends, logs };
}
for (const nome of ['lembretes-satisfacao','avisos-manutencao']) {
  const historico = nome === 'lembretes-satisfacao' ? 'manut_satisfacao_lembretes' : 'manut_cliente_avisos_enviados';
  test(`${nome}: leitura essencial falha antes de enviar`, async () => {
    const r = await executar(nome, { fail: (t,op) => t === 'contracts' && op === 'read' });
    assert.equal(r.response.status,500); assert.equal(r.sends.length,0); assert.equal(r.finals.at(-1)[1],'erro');
  });
  test(`${nome}: auditoria falha sem transformar envio em falha`, async () => {
    const r = await executar(nome, { fail: (t,op) => t === historico && op === 'insert' });
    assert.equal(r.response.status,207); assert.equal(r.body.enviados,1);
    assert.deepEqual(r.writes.filter(w => w.table === historico).map(w => w.payload.status), ['enviado']);
    assert.ok(!r.writes.some(w => w.table === 'manut_preventivas_agendadas' && w.op === 'update'));
    assert.equal(r.finals.at(-1)[1],'parcial');
  });
  test(`${nome}: supressao nao conta enviado`, async () => {
    const r = await executar(nome, { suppress: true });
    assert.equal(r.response.status,200); assert.equal(r.body.enviados,0); assert.equal(r.body.pulados,1);
  });
  test(`${nome}: envio e registro de falha falham, rodada parcial`, async () => {
    const r = await executar(nome, { sendFail: true, fail: (t,op) => t === historico && op === 'insert' });
    assert.equal(r.response.status,207); assert.equal(r.body.enviados,0); assert.equal(r.finals.at(-1)[1],'parcial');
  });
}
test('regua: leitura de multas falha antes dos efeitos', async () => {
  const r = await executar('regua-documentos', { fail: t => t === 'frota_multas' });
  assert.equal(r.response.status,500); assert.equal(r.sends.length,0);
});
test('regua: supressao de documento e multa nao conta enviado', async () => {
  const r = await executar('regua-documentos', { suppress: true,
    documentos: [{ doc: { id: 'doc', validade: '2026-01-01' }, dias: -1, situacao: 'vencido', tipo: { nome: 'Doc' }, veiculo: { placa: 'ABC1234' } }],
    rows: { frota_multas: [{ id: 'm', veiculo_id: 'v' }] },
  });
  assert.equal(r.body.avisados,0); assert.equal(r.body.multasAvisadas,0); assert.equal(r.sends.length,2);
});
for (const rpc of ['robo_calcular_saude','robo_executar_regra','robo_cruzar_telemetria']) test(`avaliador: falha ${rpc}`, async () => {
  const r = await executar('robo-avaliador', { rpcFail: rpc });
  assert.equal(r.response.status, rpc === 'robo_calcular_saude' ? 500 : 207);
});
test('avaliador: orçamento incompleto fica parcial', async () => {
  const r = await executar('robo-avaliador', { budget: true });
  assert.equal(r.response.status,207); assert.equal(r.body.pendentes,1); assert.equal(r.finals.at(-1)[1],'parcial');
});
for (const nome of ['regua-documentos','lembretes-satisfacao','avisos-manutencao','robo-avaliador']) test(`${nome}: finalizacao dupla falha sem rejeitar handler`, async () => {
  const r = await executar(nome, { finalFail: true, fail: t => t === 'automation_locks' });
  assert.equal(r.response.status,500); assert.ok(r.logs.some(args => args[0] === 'Falha ao persistir erro da rodada'));
});
test('regua: falha na deduplicacao impede novo chamado e fica parcial', async () => {
  const r = await executar('regua-documentos', {
    documentos: [{ doc: { id: 'doc', validade: '2026-01-01' }, dias: -1, situacao: 'vencido', tipo: { nome: 'Doc' }, veiculo: { placa: 'ABC1234' } }],
    fail: (t,op) => t === 'chamados' && op === 'read',
  });
  assert.equal(r.response.status,207); assert.ok(!r.writes.some(w => w.table === 'chamados'));
});
test('avisos: falha de marcar agenda nao passa em silencio', async () => {
  const r = await executar('avisos-manutencao', { fail: (t,op) => t === 'manut_preventivas_agendadas' && op === 'update' });
  assert.equal(r.response.status,207); assert.equal(r.body.enviados,1);
});
test('lembretes: sem inscritos conclui sem contador indefinido', async () => {
  const r = await executar('lembretes-satisfacao', { rows: { manut_cliente_placas: [] } });
  assert.equal(r.response.status,200); assert.equal(r.body.falhas,0);
});
test('avaliador: falha de persistir alertas fica parcial', async () => {
  const r = await executar('robo-avaliador', { alertas: [{ feature_id: 'f', dia: '2999-01-01', motivo: 'queda' }], fail: t => t === 'robo_saude_alertas_enviados' });
  assert.equal(r.response.status,207);
});
for (const nome of ['regua-documentos','lembretes-satisfacao','avisos-manutencao','robo-avaliador']) test(`${nome}: falha na finalizacao de sucesso retorna 500`, async () => {
  const r = await executar(nome, { finalFail: true });
  assert.equal(r.response.status,500); assert.equal(r.finals.at(-1)[1],'erro');
});
