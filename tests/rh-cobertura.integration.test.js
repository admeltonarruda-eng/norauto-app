/** Read-only checks with a disposable branch viewer. Tokens only come from the environment. */
import { describe, test, expect } from "bun:test";
import { createClient } from "@supabase/supabase-js";
import { resumirCoberturaFolha } from "../src/lib/folha-cobertura";

const url = process.env['VITE_SUPABASE_URL'];
const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const token = process.env['RH_COBERTURA_TOKEN'];
const filial = process.env['RH_COBERTURA_FILIAL'];
const esperado = Number(process.env['RH_COBERTURA_LINHAS']);
const db = url && key && token && filial && esperado > 0 ? createClient(url, key, { accessToken: async () => token, auth: { persistSession: false } }) : null;

async function todas(tabela, colunas = '*') {
  if (!db) throw new Error('Configure a conta temporária de consulta.');
  const out = [];
  for (let inicio = 0; ; inicio += 1000) {
    const r = await db.from(tabela).select(colunas).order('id').range(inicio, inicio + 999);
    if (r.error) throw new Error('Leitura autorizada falhou.');
    out.push(...(r.data ?? []));
    if ((r.data?.length ?? 0) < 1000) return out;
  }
}

describe.skipIf(!db)('RH — cobertura real somente no recorte autorizado', () => {
  test('recebe exatamente as linhas da filial e não consulta outra filial', async () => {
    const fs = await todas('folha_funcionarios');
    expect(fs.length).toBe(esperado);
    const ids = fs.map((f) => f.colaborador_id);
    const c = await db.from('sgg_colaboradores').select('id,filial_id').in('id', ids);
    expect(c.error).toBeNull();
    expect(c.data?.length).toBe(new Set(ids).size);
    expect(c.data?.every((f) => f.filial_id === filial)).toBe(true);
    const resumo = resumirCoberturaFolha({ funcionarios: fs, comprovantes: [], tomadores: [], anteriores: [], rateios: [], rubricasUsadas: [], pendencias: [] });
    expect(resumo.linhas).toBe(esperado);
    expect(resumo.comparaveis).toBe(0);
    expect(resumo.semComparacao).toBe(esperado);
  });
  test('cabeçalhos seguros não expõem observações consolidadas', async () => {
    const cs = await todas('rh_folha_competencias');
    expect(cs.length).toBeGreaterThan(0);
    expect(cs.every((c) => c.observacoes === null)).toBe(true);
  });
  test('histórico e importações ocultos não são usados como total da empresa', async () => {
    expect((await todas('folha_ocorrencias')).length).toBe(0);
    expect((await todas('folha_importacoes')).length).toBe(0);
    expect((await todas('folha_auditoria')).length).toBe(0);
  });
});