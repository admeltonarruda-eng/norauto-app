/** Read-only real-API checks. Run with disposable fixtures from rh-integracao.md.
 * RH_TESTE_TOKEN, RH_TESTE_FILIAL, RH_TESTE_DOC_PROPRIO, RH_TESTE_DOC_EXTERNO,
 * RH_TESTE_PATH_PROPRIO, RH_TESTE_PATH_EXTERNO, RH_TESTE_LINHAS_FOLHA.
 * Never prints tokens, signed URLs, employee names, or payroll amounts.
 */
import { describe, expect, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';

const url = process.env['VITE_SUPABASE_URL'];
const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const token = process.env['RH_TESTE_TOKEN'];
const filial = process.env['RH_TESTE_FILIAL'];
const proprio = process.env['RH_TESTE_DOC_PROPRIO'];
const externo = process.env['RH_TESTE_DOC_EXTERNO'];
const pathProprio = process.env['RH_TESTE_PATH_PROPRIO'];
const pathExterno = process.env['RH_TESTE_PATH_EXTERNO'];
const esperado = Number(process.env['RH_TESTE_LINHAS_FOLHA']);
const ativo = Boolean(url && key && token && filial && proprio && externo && pathProprio && pathExterno && esperado > 0);
const db = ativo ? createClient(url, key, { accessToken: async () => token, auth: { persistSession: false } }) : null;

describe.skipIf(!ativo)('RH — acesso real por filial e arquivos privados', () => {
  test('consulta exatamente as linhas salariais da filial autorizada', async () => {
    const r = await db.from('folha_funcionarios').select('id,colaborador_id');
    expect(r.error === null).toBe(true);
    expect(r.data?.length).toBe(esperado);
    const c = await db.from('sgg_colaboradores').select('id,filial_id').in('id', (r.data ?? []).map(f => f.colaborador_id));
    expect(c.error === null).toBe(true);
    expect(c.data?.every(x => x.filial_id === filial)).toBe(true);
  });
  test('competências autorizadas usam cabeçalhos sem observações compartilhadas', async () => {
    const r = await db.from('rh_folha_competencias').select('id,observacoes');
    expect(r.error === null).toBe(true);
    expect((r.data?.length ?? 0) > 0).toBe(true);
    expect(r.data?.every(x => x.observacoes === null)).toBe(true);
    const original = await db.from('folha_competencias').select('id');
    expect(original.error === null).toBe(true);
    expect(original.data?.length).toBe(0);
  });
  test('não recebe importações, pendências ou auditoria consolidada', async () => {
    for (const tabela of ['folha_importacoes', 'folha_ocorrencias', 'folha_auditoria']) {
      const r = await db.from(tabela).select('*');
      expect(r.error === null).toBe(true);
      expect(r.data?.length).toBe(0);
    }
  });
  test('documento próprio aparece e documento de outra filial não aparece', async () => {
    const r = await db.from('sgg_documentos').select('id').in('id', [proprio, externo]);
    expect(r.error === null).toBe(true);
    expect(r.data?.map(x => x.id)).toEqual([proprio]);
  });
  test('abre o PDF autorizado e não baixa o arquivo externo', async () => {
    const r = await db.storage.from('sgg-documentos').download(pathProprio);
    expect(r.error === null).toBe(true);
    expect((r.data?.size ?? 0) > 0).toBe(true);
    const negado = await db.storage.from('sgg-documentos').download(pathExterno);
    expect(negado.error !== null).toBe(true);
    expect(negado.data === null).toBe(true);
  });
  test('não consegue emitir um link assinado do documento externo', async () => {
    const r = await db.storage.from('sgg-documentos').createSignedUrl(pathExterno, 60);
    expect(r.error !== null).toBe(true);
    expect(Boolean(r.data?.signedUrl)).toBe(false);
  });
  test('somente consulta não edita nem exclui o documento de teste', async () => {
    const antes = await db.from('sgg_documentos').select('observacoes').eq('id', proprio).single();
    const r = await db.from('sgg_documentos').update({ observacoes: 'TESTE-RH-NEGADO' }).eq('id', proprio).select('id');
    expect(r.data?.length ?? 0).toBe(0);
    const d = await db.from('sgg_documentos').delete().eq('id', proprio).select('id');
    expect(d.data?.length ?? 0).toBe(0);
    const depois = await db.from('sgg_documentos').select('observacoes').eq('id', proprio).single();
    expect(depois.error === null).toBe(true);
    expect(depois.data?.observacoes === antes.data?.observacoes).toBe(true);
  });
  test('anônimo não consulta folha, cabeçalhos ou documentos e não baixa PDF', async () => {
    const anon = createClient(url, key, { auth: { persistSession: false } });
    for (const tabela of ['folha_funcionarios', 'rh_folha_competencias', 'sgg_documentos']) {
      const r = await anon.from(tabela).select('id');
      expect((r.data?.length ?? 0) === 0).toBe(true);
    }
    const r = await anon.storage.from('sgg-documentos').download(pathProprio);
    expect(r.error !== null).toBe(true);
  });
});