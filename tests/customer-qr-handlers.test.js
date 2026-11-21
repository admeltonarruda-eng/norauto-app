import { beforeEach, describe, expect, mock, test } from 'bun:test';

// Execute real handler bodies with isolated database/email adapters. No email is sent.
mock.module('@tanstack/react-start', () => ({ createServerFn: () => {
  let validate = x => x;
  const builder = { inputValidator: fn => { validate = fn; return builder; }, handler: fn => input => fn({ data: validate(input.data) }) };
  return builder;
} }));
mock.module('@tanstack/react-start/server', () => ({ getRequest: () => ({ headers: new Headers() }) }));
const qr = '11111111-1111-4111-8111-111111111111', contract = '22222222-2222-4222-8222-222222222222';
let challenges, delivery, rpcCalls, legacy, sessionReads;
const database = { from(table) {
  const filters = {}; let operation = 'read', payload;
  const resolve = () => {
    if (table === 'manut_qr_verificacoes' && operation === 'insert') challenges.push(payload);
    if (table === 'manut_qr_verificacoes' && operation === 'update') Object.assign(challenges.find(c => c.id === filters.id) ?? {}, payload);
    let data = null;
    if (table === 'manut_qr_tokens') data = { id: qr, ativo: true, expira_em: null, veiculo_id: 'vehicle' };
    if (table === 'manut_veiculos') data = { id: 'vehicle', placa: 'ABC1234', ativo: true, contract_id: contract, filial_id: null };
    if (table === 'contracts') data = { id: contract, area_cliente_qr: true, cliente_emails: ['cliente@example.test'], cliente_telefones: [] };
    if (table === 'manut_qr_sessoes') { sessionReads++; data = legacy; }
    return { data, count: 0, error: null };
  };
  const query = { select: () => query, eq: (k,v) => { filters[k]=v; return query; }, gte: () => query, or: () => query,
    insert: p => { operation='insert';payload=p;return query; }, update: p => { operation='update';payload=p;return query; },
    maybeSingle: async () => resolve(), single: async () => resolve(), then: (a,b) => Promise.resolve(resolve()).then(a,b) };
  return query;
}, rpc: async () => { rpcCalls++; return { data: [], error: null }; } };
mock.module('../src/integrations/supabase/client.server', () => ({ supabaseAdmin: database }));
mock.module('../src/lib/email-templates/send-email', () => ({ sendTemplateEmail: async () => {
  if (delivery === 'throw') throw new Error('internal provider detail');
  return delivery === 'sent' ? { sent: true } : { sent: false, reason: 'recipient_suppressed' };
} }));
const { validarPosseQr, iniciarVerificacaoQr, confirmarVerificacaoQr, painelClienteQr, adotarSolicitacoesQr, solicitarQr } = await import('../src/lib/area-cliente.functions');
const input = { token: 'a'.repeat(64), contractId: contract, telefone: '', email: 'cliente@example.test' };
beforeEach(() => { challenges=[]; delivery='sent'; rpcCalls=0; sessionReads=0; legacy={ id: 'legacy', contract_id: contract, qr_token_id: qr, email_normalizado: input.email, expira_em: new Date(Date.now()+60000).toISOString(), verificacao_id: null, verificado_em: null }; });
describe('Customer ownership handler boundaries', () => {
  test('old contact-only endpoint cannot issue a session', async () => {
    expect((await validarPosseQr({ data: input })).ok).toBe(false);
    expect(challenges).toHaveLength(0); expect(rpcCalls).toBe(0);
  });
  test('unregistered email and wrong contract cannot initiate proof', async () => {
    expect((await iniciarVerificacaoQr({ data: { ...input, email: 'other@example.test' } })).ok).toBe(false);
    expect((await iniciarVerificacaoQr({ data: { ...input, contractId: qr } })).ok).toBe(false);
    expect(challenges).toHaveLength(0);
  });
  test('successful delivery returns a challenge, not code or session', async () => {
    const r = await iniciarVerificacaoQr({ data: input }); expect(r.ok).toBe(true);
    expect(Object.keys(r).sort()).toEqual(['desafio','ok']);
    expect(challenges[0].codigo_hash).toMatch(/^[a-f0-9]{64}$/); expect(challenges[0].enviado_em).toBeTruthy();
    expect(challenges[0].codigo).toBeUndefined(); expect(rpcCalls).toBe(0);
  });
  test('suppressed and failed sends leave challenges unusable', async () => {
    for (const result of ['suppressed','throw']) { delivery=result;
      const r = await iniciarVerificacaoQr({ data: input }); expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).not.toContain('internal provider detail');
      expect(challenges.at(-1).enviado_em).toBeUndefined();
    }
    expect(rpcCalls).toBe(0);
  });
  test('invalid code format and QR-contract mismatch never consume proof', async () => {
    const data = { token: input.token, contractId: contract, desafio: qr, codigo: '12345678' };
    expect(() => confirmarVerificacaoQr({ data: { ...data, codigo: 'invalid' } })).toThrow();
    expect((await confirmarVerificacaoQr({ data: { ...data, contractId: qr } })).ok).toBe(false);
    expect(rpcCalls).toBe(0);
  });
  test('legacy sessions cannot read records or perform registered-customer actions', async () => {
    expect((await painelClienteQr({ data: { token: input.token, sessao: 'b'.repeat(64) } })).ok).toBe(false);
    expect((await adotarSolicitacoesQr({ data: { token: input.token, sessao: 'b'.repeat(64), ids: [] } })).ok).toBe(false);
    expect((await solicitarQr({ data: { token: input.token, sessao: 'b'.repeat(64), tipo: 'Outro', descricao: 'Solicitacao teste', telefone: '91988887766' } })).ok).toBe(false);
    expect(sessionReads).toBe(3);
  });
});