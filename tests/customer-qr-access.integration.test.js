import { describe, expect, test } from 'bun:test';
const url = process.env['VITE_SUPABASE_URL'];
const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
describe.skipIf(!url || !key)('Customer QR anonymous database boundary', () => {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  test('anonymous visitors cannot read private ownership challenges', async () => {
    const r = await fetch(`${url}/rest/v1/manut_qr_verificacoes?select=id`, { headers });
    expect([401,403]).toContain(r.status);
  });
  test('anonymous visitors cannot consume challenges directly', async () => {
    const r = await fetch(`${url}/rest/v1/rpc/manut_qr_consumir_verificacao`, { method: 'POST', headers,
      body: JSON.stringify({ _id: '11111111-1111-4111-8111-111111111111', _qr: '11111111-1111-4111-8111-111111111111', _contrato: '11111111-1111-4111-8111-111111111111', _hash: 'a'.repeat(64) }) });
    expect([401,403,404]).toContain(r.status);
  });
});