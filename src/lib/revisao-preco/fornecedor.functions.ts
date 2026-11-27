import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { buscarTodas } from '@/lib/buscar-todas';
import { classificarProduto } from '@/lib/produto-padrao';
import { nomeECnpjPosto, compararFornecedor, type ExistenteFornecedor, type ComparacaoFornecedor } from './fornecedor';
import { lancamentoSchema, totalCalculado } from './lancamento';
import { situacaoPorDecisao, type ResultadoLinha } from './importacao';
import { cnpjPostoValido } from '@/lib/posto-cadastro';
import { gravacaoAutomaticaSegura } from './automacao-fornecedor';
import type { SupabaseClient } from '@supabase/supabase-js';

const row = z.object({
  linha: z.number().int().positive(), data: z.string().nullable(), hora: z.string().nullable(), placa: z.string().max(10),
  motorista: z.string().max(120).nullable(), posto: z.string().max(200), produto: z.string().max(200),
  litros: z.number().nullable(), preco_litro: z.number().nullable(), valor_total: z.number().nullable(), desconto: z.number(),
  tipo: z.enum(['completo','parcial']), forma_pagamento: z.string().max(40).nullable(), km: z.number().nullable(), horimetro: z.number().nullable(),
  nota_serie: z.string().max(10).nullable(), nf_numero: z.string().max(20).nullable(), chave_acesso: z.string().max(44).nullable(), observacao: z.string().max(1000).nullable(),
  original: z.array(z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).max(201), produto_original: z.string().max(200), nf_fechamento: z.string().max(30).nullable(),
});
const entrada = z.object({ filial_id: z.string().uuid().nullable(), linhas: z.array(row).min(1).max(50), arquivo: z.string().min(1).max(250), hash: z.string().regex(/^[a-f0-9]{64}$/) });
const gravacao = entrada.extend({ confirmar_complementos: z.boolean(), motivo: z.string().max(1000) });
type Entrada = z.infer<typeof entrada>;
export type ResultadoFornecedor = ResultadoLinha & ComparacaoFornecedor & { placa: string; data: string | null; produto: string; litros: number | null; valor: number | null; km: number | null };
const COLUNAS = 'id,placa,data,filial_id,litros,valor_total,km,combustivel,motorista,posto_id,nf_numero,veiculo_id,validado_fornecedor_em,fatura_id';

async function preparar(sb: SupabaseClient, d: Entrada) {
  const placas = [...new Set(d.linhas.map(l => l.placa))];
  const datas = d.linhas.map(l => l.data).filter((x): x is string => !!x).sort();
  const [vs, ps, produtos, existentes] = await Promise.all([
    buscarTodas((de,ate) => (q => d.filial_id ? q.eq('filial_id',d.filial_id) : q)(sb.from('manut_veiculos').select('id,placa,filial_id').in('placa',placas)).order('id').range(de,ate)),
    buscarTodas((de,ate) => (q => d.filial_id ? q.eq('filial_id',d.filial_id) : q)(sb.from('frota_postos').select('id,nome,cnpj,filial_id')).order('id').range(de,ate)),
    buscarTodas((de,ate) => sb.from('produto_classificacoes').select('nome_norm,padrao').order('nome_norm').range(de,ate)),
    datas.length ? buscarTodas<ExistenteFornecedor>((de,ate) => (q => d.filial_id ? q.eq('filial_id',d.filial_id) : q)(sb.from('frota_abastecimentos').select(COLUNAS).in('placa',placas)).gte('data',datas[0]).lte('data',datas[datas.length-1]).order('id').range(de,ate)) : Promise.resolve([]),
  ]);
  const aprendidos = new Map(produtos.map(p => [String(p.nome_norm),String(p.padrao)]));
  return d.linhas.map(l => {
    const erros: string[] = [];
    const veiculos = vs.filter(v => v.placa === l.placa);
    // Fornecedor: CNPJ primeiro; sem CNPJ no arquivo, pelo nome.
    const id = nomeECnpjPosto(l.posto);
    const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
    const cnpjOk = !!id.cnpj && cnpjPostoValido(id.cnpj);
    const postos = ps.filter(p => cnpjOk ? p.cnpj?.replace(/\D/g,'') === id.cnpj : norm(p.nome) === norm(id.nome || l.posto));
    const veiculo = veiculos.length === 1 ? veiculos[0] : null;
    // Geral: a linha vai para a filial do veículo; o posto precisa ser da mesma filial.
    const filialLinha = d.filial_id ?? veiculo?.filial_id ?? null;
    const doPosto = filialLinha ? postos.filter(p => p.filial_id === filialLinha) : postos;
    const posto = doPosto.length === 1 ? doPosto[0] : null;
    const foraFrota = veiculos.length === 0;
    if (!veiculo) erros.push(d.filial_id ? 'Placa ausente, ambígua ou não cadastrada na filial selecionada' : foraFrota ? 'Placa fora da frota: retida para análise' : 'Placa ambígua (mais de um veículo)');
    if (veiculo && !filialLinha) erros.push('Veículo sem filial cadastrada: retido para análise');
    // Não achou na filial: cadastra automaticamente ao gravar (CNPJ inválido não cadastra).
    const cadastrar = !posto && doPosto.length === 0 && !!filialLinha && (id.nome.length >= 2 || cnpjOk) && !(id.cnpj && !cnpjOk)
      ? { filial_id: filialLinha, nome: (id.nome || `Posto ${id.cnpj}`).slice(0,120), cnpj: cnpjOk ? id.cnpj : null } : null;
    if (!posto && !cadastrar) erros.push(id.cnpj && !cnpjOk ? `CNPJ do fornecedor inválido (${id.cnpj}): linha retida` : doPosto.length > 1 ? 'Fornecedor com mais de um cadastro na filial: escolha o posto' : 'Fornecedor não identificado no arquivo: escolha o posto');
    const prod = classificarProduto(l.produto,aprendidos);
    if (!prod.padrao || prod.padrao === 'Diesel') erros.push('Combustível não reconhecido ou Diesel sem S10/S500: classifique antes de gravar');
    const valor_total = l.valor_total ?? (l.litros != null && l.preco_litro != null ? totalCalculado(l.litros,l.preco_litro,l.desconto) : null);
    const parsed = lancamentoSchema.safeParse({ ...l, produto: prod.padrao ?? l.produto, valor_total, filial_id: filialLinha, veiculo_id: veiculo?.id, posto_id: posto?.id, cupom_path: null, cupom_sha256: null });
    if (!parsed.success) erros.push(...parsed.error.issues.map(i => i.message));
    if (cadastrar) erros.push(`Fornecedor "${cadastrar.nome}"${cadastrar.cnpj ? ` (CNPJ ${cadastrar.cnpj})` : ''} será cadastrado automaticamente ao gravar`);
    const comp: ComparacaoFornecedor = posto ? compararFornecedor({...l,valor_total},posto.id,existentes,aprendidos) : { acao:cadastrar ? 'novo' : 'conflito',candidatos:[],campos:[],mensagens:[] };
    const cadastroSeguro = !!cadastrar && !!veiculo && !!filialLinha && !!prod.padrao && prod.padrao !== 'Diesel' && lancamentoSchema.omit({posto_id:true}).safeParse({...l,produto:prod.padrao,valor_total,filial_id:filialLinha,veiculo_id:veiculo.id,cupom_path:null,cupom_sha256:null}).success;
    return { l, cadastrar, cadastroSeguro, erros: [...new Set(erros)], comp, retida: !d.filial_id && (foraFrota || (!!veiculo && !filialLinha)), lanc: parsed.success && !erros.length ? parsed.data : null };
  });
}

async function executar(sb: SupabaseClient, userId: string, d: Entrada, gravar: boolean, completar = false, motivo = '', automatico = false) {
  const { previa, gravarLancamento } = await import('./lancamento-dados.server');
  const out: ResultadoFornecedor[] = [];
  let linhas = await preparar(sb,d);
  if (gravar) {
    const novos = new Map<string,{filial_id:string;nome:string;cnpj:string|null}>();
    for (const x of linhas) if (x.cadastrar && (!automatico || x.cadastroSeguro)) novos.set(`${x.cadastrar.filial_id}|${x.cadastrar.cnpj ?? x.cadastrar.nome.toUpperCase()}`, x.cadastrar);
    for (const n of novos.values()) {
      const cnpjFmt = n.cnpj ? n.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5') : null;
      const { error } = await sb.from('frota_postos').insert({ nome: n.nome, fornecedor: n.nome, cnpj: cnpjFmt, filial_id: n.filial_id, tipo: 'externo' });
      if (error) throw new Error(`Não foi possível cadastrar o fornecedor ${n.nome}: ${error.message}`);
    }
    if (novos.size) linhas = await preparar(sb,d);
  }
  for (const inicial of linhas) {
    // Refresh after preceding saves: equal transactions in the same batch must not be inserted twice.
    const x = automatico ? (await preparar(sb,{...d,linhas:[inicial.l]}))[0] : inicial;
    if (!x) continue;
    const base: ResultadoFornecedor = { ...x.comp, linha:x.l.linha, placa:x.l.placa, data:x.l.data, produto:x.l.produto_original, litros:x.l.litros, valor:x.l.valor_total, km:x.l.km, situacao:'rejeitada',decisao:null,score:null,mensagens:x.erros.length ? x.erros : x.comp.mensagens };
    const identificacao = nomeECnpjPosto(x.l.posto);
    if (automatico && identificacao.cnpj && !cnpjPostoValido(identificacao.cnpj)) { out.push({...base,situacao:'retida',mensagens:['CNPJ inválido: nenhum cadastro ou lançamento automático']}); continue; }
    if (!x.lanc) { out.push(automatico || x.retida || x.cadastrar ? {...base,situacao:'retida'} : base); continue; }
    if (x.comp.acao === 'conflito') { out.push({...base,situacao:'retida'}); continue; }
    try {
      let id = x.comp.candidatos[0]?.id;
      let r: ResultadoFornecedor = { ...base, situacao:'aprovada' };
      if (automatico && x.comp.acao !== 'existente') {
        const {r: aval} = await previa(sb,x.lanc);
        if (!gravacaoAutomaticaSegura(aval,x.lanc)) {
          out.push({...base,situacao:'retida',decisao:aval.decisao,score:aval.score,mensagens:['Conferência automática: dados fora do padrão; nada gravado ou alterado',...aval.achados.map(a => a.mensagem)]});
          continue;
        }
      }
      if (x.comp.acao === 'novo') {
        if (!gravar) {
          const {r: aval} = await previa(sb,x.lanc);
          const duro = aval.achados.some(a => a.bloqueio_duro);
          out.push({...base,situacao:situacaoPorDecisao(aval.decisao,duro),decisao:aval.decisao,score:aval.score,mensagens:aval.achados.map(a => a.mensagem)});
          continue;
        }
        const aval = await gravarLancamento(sb,userId,x.lanc,'importacao_rp');
        id = aval.abastecimento_id;
        r = {...r,decisao:aval.decisao,score:aval.score,situacao:situacaoPorDecisao(aval.decisao,false),mensagens:aval.avisos};
      }
      if (!id) throw new Error('Lançamento não identificado');
      if (gravar) {
        const confirmado = x.comp.acao === 'complementar' && completar;
        if (x.comp.acao === 'complementar' && !completar) { out.push({...base,situacao:'retida',mensagens:['Complemento aguarda autorização; nada alterado']}); continue; }
        const {error} = await sb.rpc('rp_importacao_registrar', { _id:id, _esperado:x.comp.candidatos[0] ?? {}, _dados:{...x.lanc,placa:x.l.placa},
          _fonte:{arquivo:d.arquivo,hash:d.hash,linha:x.l.linha,original:x.l.original,produto_original:x.l.produto_original,nf_fechamento:x.l.nf_fechamento}, _completar:confirmado, _motivo:motivo });
        if (error) throw new Error(`Lançamento ${id}: ${error.message}. Não reimporte sem refazer a prévia.`);
        r.mensagens = [...r.mensagens, confirmado ? 'Complemento confirmado e auditado' : 'Origem registrada; sem duplicar'];
      }
      out.push({...r,abastecimento_id:id});
    } catch (e) { out.push({...base,situacao:automatico ? 'retida' : base.situacao,mensagens:[e instanceof Error ? e.message : 'Falha na importação']}); }
  }
  return out;
}
export const previaFornecedor = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => entrada.parse(d))
  .handler(({data,context}) => executar(context.supabase,context.userId,data,false));
export const gravarFornecedor = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => gravacao.parse(d))
  .handler(({data,context}) => executar(context.supabase,context.userId,data,true,data.confirmar_complementos,data.motivo));
export const importarFornecedorAutomatico = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => entrada.parse(d))
  .handler(({data,context}) => executar(context.supabase,context.userId,data,true,true,'Importação automática autorizada: complemento somente de campos vazios, com conferência e origem preservadas',true));