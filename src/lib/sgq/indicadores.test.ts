import { describe, expect, it } from 'vitest';
import { indicadoresSgq } from './indicadores';
describe('indicadores SGQ', () => {
  it('conta automáticas, pendentes e tempo até decisão', () => {
    const docs = [{ id: 'a' }, { id: 'b' }] as never[];
    const vs = [{ id: 'v1', documento_id: 'a', numero: 1, enviado_em: '2026-11-01T00:00:00Z', observacao: 'Envio em massa; lançado direto sem pendências' }, { id: 'v2', documento_id: 'a', numero: 2, enviado_em: '2026-11-01T00:00:00Z', observacao: '' }] as never[];
    const ds = [{ versao_id: 'v1', decisao: 'aprovado', decidido_em: '2026-11-03T00:00:00Z' }] as never[];
    const r = indicadoresSgq(docs, vs, ds, 0, '2026-11-20T00:00:00Z');
    expect(r.semArquivo).toBe(1); expect(r.pctAutomatico).toBe(0.5); expect(r.diasMedioAteDecisao).toBe(2); expect(r.aguardandoMais7Dias).toBe(1); expect(r.pctVigentes).toBe(0.5);
  });
});
