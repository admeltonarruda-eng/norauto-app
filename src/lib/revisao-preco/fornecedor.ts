import { converter, numeroBr, type LinhaImport, type Mapeamento } from './importacao';
import { linhaDeEstrutura } from './arquivo-fornecedor';
import { classificarProduto } from '@/lib/produto-padrao';
import { normPlaca } from '@/lib/placa';

export type LinhaFornecedor = LinhaImport & { erros: string[]; original: unknown[]; produto_original: string; nf_fechamento: string | null };
const RE_CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/;
/** Fornecedor escrito no topo do relatório (antes do cabeçalho): nome após "Filial/Posto/Fornecedor/Emitente" e CNPJ, se houver. */
export function fornecedorDoCabecalho(grade: unknown[][], cab: number): string {
  let nome = '', cnpj = '';
  for (const r of grade.slice(0, Math.max(cab, 0))) {
    const cel = (r ?? []).map(x => String(x ?? '').trim()).filter(Boolean);
    for (let i = 0; i < cel.length; i++) {
      const c = cel[i] ?? '';
      const m = c.match(RE_CNPJ); if (m && !cnpj) cnpj = m[0];
      if (!nome && /^(filial|posto|fornecedor|emitente|raz[aã]o social|estabelecimento)\s*:?$/i.test(c) && cel[i + 1] && !RE_CNPJ.test(cel[i + 1] ?? '')) nome = cel[i + 1] ?? '';
    }
  }
  return [nome, cnpj].filter(Boolean).join(' ').slice(0, 200);
}
/** Separa nome e CNPJ (14 dígitos) do texto do posto. */
export function nomeECnpjPosto(texto: string): { nome: string; cnpj: string | null } {
  const m = texto.match(RE_CNPJ) ?? (texto.replace(/\D/g, '').length === 14 ? [texto] : null);
  const cnpj = m ? m[0].replace(/\D/g, '') : null;
  const nome = (m ? texto.replace(m[0], '') : texto).replace(/[-–|,;]+\s*$/,'').replace(/\s+/g, ' ').trim();
  return { nome, cnpj: cnpj && cnpj.length === 14 ? cnpj : null };
}
export function prepararLinhas(grade: unknown[][], mapa: Mapeamento, cab: number, postoEscolhido: string, converterArla: boolean): LinhaFornecedor[] {
  const posto = postoEscolhido || (mapa.posto == null ? fornecedorDoCabecalho(grade, cab) : '');
  const cabecalho = (grade[cab] ?? []).map(x => String(x ?? '').trim());
  const nf = cabecalho.findIndex(x => /^(nfe|nf-e|nota fiscal)$/i.test(x));
  const extras = cabecalho.length;
  const m = { ...mapa };
  if (m.posto == null && posto) m.posto = extras;
  const rows = grade.slice(cab + 1).map(r => {
    const row = [...r];
    if (m.posto === extras) row[extras] = posto;
    const p = m.produto == null ? '' : String(row[m.produto] ?? '');
    if (converterArla && /ARLA.*(?:20\s*L\b|20\b|BALDE)/i.test(p) && m.litros != null && m.preco_litro != null) {
      const l = numeroBr(row[m.litros]), pr = numeroBr(row[m.preco_litro]);
      if (l != null && pr != null) { row[m.litros] = l * 20; row[m.preco_litro] = pr / 20; }
    }
    return row;
  });
  return converter(rows, m, cab + 1).flatMap((l,i) => {
    const original = grade[cab + 1 + i] ?? [];
    if (linhaDeEstrutura(original)) return [];
    const produto_original = mapa.produto == null ? '' : String(original[mapa.produto] ?? '');
    const erros = [...l.erros];
    if (!converterArla && /ARLA.*(?:20\s*L\b|20\b|BALDE)/i.test(produto_original)) erros.push('Confirme a conversão do balde de Arla de 20 L para litros');
    return [{ ...l, erros, original: original.map(x => x instanceof Date ? x.toISOString() : x), produto_original, nf_fechamento: nf >= 0 ? String(original[nf] ?? '') || null : null }];
  });
}

export type ExistenteFornecedor = {
  id: string; placa: string; data: string; filial_id: string | null; litros: number; valor_total: number; km: number | null;
  combustivel: string | null; motorista: string | null; posto_id: string | null; nf_numero: string | null; veiculo_id: string | null;
  validado_fornecedor_em: string | null; fatura_id: string | null;
};
export type ComparacaoFornecedor = { acao: 'novo' | 'existente' | 'complementar' | 'conflito'; candidatos: ExistenteFornecedor[]; campos: string[]; mensagens: string[] };
const vazio = (x: string | null) => !x?.trim();
export function compararFornecedor(l: LinhaImport, postoId: string, existentes: ExistenteFornecedor[], aprendidos: ReadonlyMap<string,string>): ComparacaoFornecedor {
  const produto = classificarProduto(l.produto, aprendidos).padrao;
  const dia = existentes.filter(e => normPlaca(e.placa) === normPlaca(l.placa) && e.data === l.data);
  const valores = dia.filter(e => l.litros != null && l.valor_total != null && Math.abs(e.litros-l.litros) < 0.0005 && Math.abs(e.valor_total-l.valor_total) < 0.005);
  const exatos = valores.filter(e => (!e.posto_id || e.posto_id === postoId) &&
    (vazio(e.combustivel) || (produto != null && classificarProduto(e.combustivel, aprendidos).padrao === produto)) &&
    (!e.km || !l.km || e.km === l.km));
  if (exatos.length === 1 && valores.length === 1) {
    const e = exatos[0];
    if (!e) throw new Error('Comparação indisponível');
    const campos: string[] = [];
    if (!e.validado_fornecedor_em && !e.fatura_id) {
      if (!e.km && l.km) campos.push('km');
      if (!e.veiculo_id) campos.push('veículo');
      if (!e.posto_id) campos.push('posto');
      if (vazio(e.combustivel) && produto) campos.push('combustível');
      if (vazio(e.motorista) && l.motorista) campos.push('motorista');
      if (vazio(e.nf_numero) && l.nf_numero) campos.push('cupom/nota');
    }
    return { acao: campos.length ? 'complementar' : 'existente', candidatos: [e], campos, mensagens: [campos.length ? `Mesmo abastecimento: completar ${campos.join(', ')} após confirmação` : 'Já existe: manter registro único, sem alterar dados'] };
  }
  const suspeitos = dia.filter(e => valores.includes(e) || (e.posto_id === postoId &&
    ((!!l.nf_numero && e.nf_numero === l.nf_numero && (!e.combustivel || classificarProduto(e.combustivel, aprendidos).padrao === produto)) ||
      (!!l.km && e.km === l.km && classificarProduto(e.combustivel, aprendidos).padrao === produto))));
  if (suspeitos.length) return { acao: 'conflito', candidatos: suspeitos, campos: [], mensagens: ['Possível duplicidade ou dados conflitantes: analisar e autorizar correção/exclusão; nada será substituído automaticamente'] };
  return { acao: 'novo', candidatos: [], campos: [], mensagens: [] };
}