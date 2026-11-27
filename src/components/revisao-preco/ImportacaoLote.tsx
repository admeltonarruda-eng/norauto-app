import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Loader2, History, FileCheck2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Paginacao, usePaginacao } from '@/components/Paginacao';
import { ExportMenu } from '@/components/ExportMenu';
import { buscarTodas } from '@/lib/buscar-todas';
import { invalidarVeiculos } from '@/lib/veiculos-cache';
import { brlValor, formatNumber } from '@/lib/format';
import { LIMITE_LINHAS, LOTE, contar } from '@/lib/revisao-preco/importacao';
import { lerArquivoFornecedor } from '@/lib/revisao-preco/arquivo-fornecedor';
import { prepararLoteFornecedor, type DocumentoFornecedor as Documento } from '@/lib/revisao-preco/lote-fornecedor';
import { reconhecerDocumentos } from '@/lib/revisao-preco/automacao-fornecedor';
import { importarFornecedorAutomatico, type ResultadoFornecedor } from '@/lib/revisao-preco/fornecedor.functions';

type ResultadoArquivo = ResultadoFornecedor & { arquivo: string; hash: string };
const NOME = { aprovada: 'Conferida', retida: 'Pendente', rejeitada: 'Rejeitada' } as const;
const COR = { aprovada: 'text-success', retida: 'text-warning', rejeitada: 'text-destructive' } as const;
const ACAO = { novo: 'Novo', existente: 'Já existe', complementar: 'Complementar', conflito: 'Analisar duplicidade' } as const;

export function ImportacaoLote() {
  const qc = useQueryClient();
  const fnImportar = useServerFn(importarFornecedorAutomatico);
  const emExecucao = useRef(false);
  const [documentos,setDocumentos] = useState<Documento[]>([]);
  const [falhas,setFalhas] = useState<string[]>([]);
  const [res,setRes] = useState<ResultadoArquivo[] | null>(null);
  const [prog,setProg] = useState<string | null>(null), [filtro,setFiltro] = useState('todos');
  const arquivo = documentos.map(d => d.arquivo).join(', ');
  const hashes = [...new Set(documentos.map(d => d.hash))];
  const historia = useQuery({queryKey:['rp-import-historico-lote',hashes],enabled:hashes.length > 0,queryFn:() => buscarTodas((de,ate) => supabase.from('rp_importacao_historico').select('id,linha,arquivo,acao,motivo,criado_em,criado_por,antes,depois').in('arquivo_hash',hashes).order('criado_em',{ascending:false}).order('id').range(de,ate))});
  const visiveis = (res ?? []).filter(r => filtro === 'todos' || r.acao === filtro || r.situacao === filtro);
  const pag = usePaginacao(visiveis), pagHist = usePaginacao(historia.data ?? []);
  const c = res ? contar(res) : null;
  const abrir = async (files:File[]) => {
    if (!files.length || emExecucao.current) return;
    emExecucao.current = true; setProg('Reconhecendo relatórios…'); setFalhas([]);
    const novos:Documento[] = [], erros:string[] = [], out:ResultadoArquivo[] = [...(res ?? [])];
    const vistos = new Set(documentos.map(d => d.hash));
    try {
      for (const f of files) {
        try {
          setProg(`Reconhecendo ${f.name}…`);
          const digest = await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
          const hash = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,'0')).join('');
          if (vistos.has(hash)) { erros.push(`${f.name}: arquivo repetido, não processado novamente`); continue; }
          const sheets = await lerArquivoFornecedor(f);
          const reconhecidos = reconhecerDocumentos(f.name,hash,sheets);
          if (!reconhecidos.length) throw new Error('Relatório não reconhecido com segurança; nenhum lançamento gravado');
          vistos.add(hash); novos.push(...reconhecidos);
        } catch (e) { erros.push(`${f.name}: ${e instanceof Error ? e.message : 'Falha na leitura'}`); }
      }
      setDocumentos(ds => [...ds,...novos]);
      const conjuntos = prepararLoteFornecedor([...documentos,...novos],true).slice(documentos.length);
      for (const conjunto of conjuntos) {
        const {linhas,arquivo,hash} = conjunto;
        if (linhas.length > LIMITE_LINHAS) { erros.push(`${arquivo}: máximo ${LIMITE_LINHAS} lançamentos por relatório; nada gravado`); continue; }
        out.push(...linhas.filter(l => l.erros.length).map(l => ({arquivo,hash,linha:l.linha,placa:l.placa,data:l.data,produto:l.produto_original,litros:l.litros,valor:l.valor_total,km:l.km,acao:'conflito' as const,candidatos:[],campos:[],situacao:'retida' as const,decisao:null,score:null,mensagens:l.erros})));
        const validas = linhas.filter(l => !l.erros.length).map(({erros:_e,...l}) => l);
        for (let i=0;i<validas.length;i+=LOTE) {
          setProg(`${arquivo}: conferindo e registrando ${Math.min(i+LOTE,validas.length)} de ${validas.length}…`);
          const resultado = await fnImportar({data:{filial_id:null,linhas:validas.slice(i,i+LOTE),arquivo,hash}});
          out.push(...resultado.map(r => ({...r,arquivo,hash})));
          setRes([...out]);
        }
      }
      setRes(out); setFalhas(erros);
      toast[out.some(r => r.situacao !== 'aprovada') || erros.length ? 'warning' : 'success'](`Conferência concluída: ${out.filter(r => r.situacao === 'aprovada').length} conferidas, ${out.filter(r => r.situacao !== 'aprovada').length} pendentes.`);
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : 'Falha na importação automática';
      setFalhas([...erros,mensagem]); setRes(out); toast.error(mensagem);
    } finally {
      emExecucao.current = false; setProg(null); await qc.invalidateQueries(); invalidarVeiculos(qc);
    }
  };
  const exportRows = visiveis.map(r => ({arquivo:r.arquivo,linha:r.linha,placa:r.placa,data:r.data,produto:r.produto,litros:r.litros,valor:r.valor,km:r.km,situacao:NOME[r.situacao],acao:ACAO[r.acao],mensagens:r.mensagens.join(' | ')}));
  return <div className="space-y-6">
    <section className="space-y-3">
      <div className="space-y-1"><Label htmlFor="arq">Arquivos e relatórios dos fornecedores</Label><Input id="arq" type="file" multiple accept=".csv,.txt,.tsv,.xlsx,.pdf" disabled={!!prog} onChange={e => {void abrir(Array.from(e.target.files ?? []));e.target.value='';}}/></div>
      {prog && <span role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/>{prog}</span>}
      {falhas.map((f,i) => <p key={i} className="text-sm text-destructive">{f}</p>)}
      {documentos.length > 0 && <ul className="space-y-2">{documentos.map(d => <li key={`${d.hash}:${d.aba}`} className="flex items-start gap-2 text-sm"><FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-success"/><span className="break-words">{d.arquivo}</span></li>)}</ul>}
    </section>
    {res && c && <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3 text-sm"><h3 className="font-semibold">Resultado da conferência automática</h3><span className="text-success">{c.aprovada} conferidas</span><span className="text-warning">{c.retida} pendentes</span><span className="text-destructive">{c.rejeitada} rejeitadas</span><ExportMenu filename="importacao-fornecedor" title={`Histórico de abastecimentos — ${arquivo}`} columns={[{key:'arquivo',header:'Arquivo'},{key:'linha',header:'Linha'},{key:'placa',header:'Placa'},{key:'data',header:'Data'},{key:'produto',header:'Produto original'},{key:'litros',header:'Litros',tipo:'numero'},{key:'valor',header:'Valor (R$)',tipo:'moeda'},{key:'km',header:'Km',tipo:'numero'},{key:'situacao',header:'Situação'},{key:'acao',header:'Ação'},{key:'mensagens',header:'Conferência'}]} rows={exportRows}/></div>
      <div className="flex flex-wrap items-center gap-2"><Label htmlFor="filtro">Mostrar</Label><NativeSelect id="filtro" value={filtro} onChange={e => setFiltro(e.target.value)}><option value="todos">Todas</option>{Object.entries(ACAO).map(([k,v]) => <option key={k} value={k}>{v}</option>)}<option value="rejeitada">Rejeitadas</option><option value="retida">Retidas</option></NativeSelect><Button asChild variant="outline"><Link to="/abastecimento">Analisar correções e duplicidades</Link></Button></div>
      <Table><TableHeader><TableRow>{['Arquivo / linha','Placa / data','Produto original','Km','Litros','Valor','Situação / ação','Conferência'].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{pag.itens.map(r => <TableRow key={`${r.hash}:${r.arquivo}:${r.linha}`}><TableCell className="max-w-64 break-words">{r.arquivo}<div className="text-xs text-muted-foreground">Linha {r.linha}</div></TableCell><TableCell>{r.placa || '—'}<div className="text-xs text-muted-foreground">{r.data ?? '—'}</div></TableCell><TableCell>{r.produto || '—'}</TableCell><TableCell>{formatNumber(r.km)}</TableCell><TableCell>{formatNumber(r.litros,3)}</TableCell><TableCell className="whitespace-nowrap">{brlValor(r.valor)}</TableCell><TableCell><span className={COR[r.situacao]}>{NOME[r.situacao]}</span><div className="text-xs">{ACAO[r.acao]}</div></TableCell><TableCell className="min-w-64 text-xs">{r.mensagens.join(' · ') || '—'}{r.candidatos.map(e => <div key={e.id} className="mt-2 border-t pt-1">Sistema: {e.combustivel ?? '—'} · {formatNumber(e.litros,3)} L · {brlValor(e.valor_total)} · km {formatNumber(e.km)}{e.validado_fornecedor_em ? ' · Validado — imutável' : ''}</div>)}</TableCell></TableRow>)}</TableBody></Table><Paginacao {...pag}/>
    </section>}
    {!!historia.data?.length && <section className="space-y-3 border-t pt-4"><h3 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4"/>Histórico deste arquivo</h3><Table><TableHeader><TableRow><TableHead>Linha</TableHead><TableHead>Ação</TableHead><TableHead>Data e hora</TableHead><TableHead>Motivo / alterações</TableHead></TableRow></TableHeader><TableBody>{pagHist.itens.map(h => <TableRow key={h.id}><TableCell>{h.linha}</TableCell><TableCell>{h.acao}</TableCell><TableCell>{new Date(h.criado_em).toLocaleString('pt-BR')}</TableCell><TableCell>{h.motivo}<details><summary className="cursor-pointer text-xs text-muted-foreground">Original e confirmado</summary><pre className="max-w-lg overflow-auto text-xs">{JSON.stringify({antes:h.antes,depois:h.depois,responsavel:h.criado_por},null,2)}</pre></details></TableCell></TableRow>)}</TableBody></Table><Paginacao {...pagHist}/></section>}
  </div>;
}
