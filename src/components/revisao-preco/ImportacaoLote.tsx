import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Loader2, Upload, Search, History, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Paginacao, usePaginacao } from '@/components/Paginacao';
import { ExportMenu } from '@/components/ExportMenu';
import { confirmar, pedirMotivo } from '@/components/Confirmar';
import { useAuth } from '@/hooks/use-auth';
import { buscarTodas } from '@/lib/buscar-todas';
import { invalidarVeiculos } from '@/lib/veiculos-cache';
import { brlValor, formatNumber } from '@/lib/format';
import { CAMPOS, LIMITE_LINHAS, LOTE, contar, sugerirMapeamento, type Campo } from '@/lib/revisao-preco/importacao';
import { detectarCabecalho, lerArquivoFornecedor } from '@/lib/revisao-preco/arquivo-fornecedor';
import { prepararLoteFornecedor, type DocumentoFornecedor as Documento } from '@/lib/revisao-preco/lote-fornecedor';
import { prepararLinhas, fornecedorDoCabecalho } from '@/lib/revisao-preco/fornecedor';
import { previaFornecedor, gravarFornecedor, type ResultadoFornecedor } from '@/lib/revisao-preco/fornecedor.functions';

type ResultadoArquivo = ResultadoFornecedor & { arquivo: string; hash: string };
const NOME = { aprovada: 'Aprovada', retida: 'Retida', rejeitada: 'Rejeitada' } as const;
const COR = { aprovada: 'text-success', retida: 'text-warning', rejeitada: 'text-destructive' } as const;
const ACAO = { novo: 'Novo', existente: 'Já existe', complementar: 'Complementar', conflito: 'Analisar duplicidade' } as const;

export function ImportacaoLote() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const podeCompletar = isAnyRole(['admin','gestor','gerente_geral']);
  const filiais = useQuery({queryKey:['rp-fila-filiais'], queryFn:() => buscarTodas((de,ate) => supabase.from('filiais').select('id,nome').order('id').range(de,ate))});
  const fnPrevia = useServerFn(previaFornecedor), fnGravar = useServerFn(gravarFornecedor);
  const [filial,setFilial] = useState('geral');
  const [documentos,setDocumentos] = useState<Documento[]>([]), [ativo,setAtivo] = useState('');
  const [falhas,setFalhas] = useState<string[]>([]);
  const doc = documentos.find(d => d.hash === ativo);
  const arquivo = doc?.arquivo ?? '', hash = doc?.hash ?? '', abas = doc?.abas ?? [], aba = doc?.aba ?? 0, cab = doc?.cab ?? 0, mapa = doc?.mapa ?? {}, arla = doc?.arla ?? false;
  const atualizar = (mudancas: Partial<Documento>) => { setDocumentos(ds => ds.map(d => d.hash === ativo ? {...d,...mudancas} : d)); invalidar(); };
  const setAba = (aba:number) => atualizar({aba});
  const setArla = (arla:boolean) => atualizar({arla});
  const [res,setRes] = useState<ResultadoArquivo[] | null>(null), [gravado,setGravado] = useState(false);
  const [prog,setProg] = useState<string | null>(null), [filtro,setFiltro] = useState('todos');
  const historia = useQuery({queryKey:['rp-import-historico',hash],enabled:!!hash,queryFn:() => buscarTodas((de,ate) => supabase.from('rp_importacao_historico').select('id,linha,arquivo,acao,motivo,criado_em,criado_por,antes,depois').eq('arquivo_hash',hash).order('criado_em',{ascending:false}).order('id').range(de,ate))});
  const grade = abas[aba]?.grade ?? [];
  const cabecalho = (grade[cab] ?? []).map(x => String(x ?? ''));
  const linhas = useMemo(() => prepararLinhas(grade,mapa,cab,'',arla),[grade,mapa,cab,arla]);
  const temArla = linhas.some(l => /ARLA.*(?:20\s*L\b|20\b|BALDE)/i.test(l.produto_original));
  const faltam = CAMPOS.filter(c => c.obrigatorio && mapa[c.chave] == null && !(c.chave === 'posto' && fornecedorDoCabecalho(grade,cab)));
  const visiveis = (res ?? []).filter(r => filtro === 'todos' || r.acao === filtro || r.situacao === filtro);
  const pag = usePaginacao(visiveis), pagHist = usePaginacao(historia.data ?? []);
  const c = res ? contar(res) : null;
  const invalidar = () => { setRes(null); setGravado(false); };
  const escolherCab = (g:unknown[][],i:number) => atualizar({cab:i,mapa:sugerirMapeamento((g[i] ?? []).map(x => String(x ?? '')))});
  const abrir = async (files:File[]) => {
    if (!files.length) return;
    invalidar(); setProg('Lendo arquivos…'); setFalhas([]);
    const novos:Documento[] = [], erros:string[] = [];
    const vistos = new Set(documentos.map(d => d.hash));
    for (const f of files) {
      try {
        setProg(`Lendo ${f.name}…`);
        const sheets = await lerArquivoFornecedor(f);
        if (!sheets.length) throw new Error('Planilha sem abas');
        const digest = await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
        const hash = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,'0')).join('');
        if (vistos.has(hash)) { erros.push(`${f.name}: arquivo repetido, não adicionado`); continue; }
        vistos.add(hash);
        const a = Math.max(0,sheets.findIndex(s => Object.keys(sugerirMapeamento((s.grade[detectarCabecalho(s.grade)] ?? []).map(x => String(x ?? '')))).length >= 4));
        const g = sheets[a]?.grade ?? [], cab = detectarCabecalho(g);
        novos.push({arquivo:f.name,hash,abas:sheets,aba:a,cab,mapa:sugerirMapeamento((g[cab] ?? []).map(x => String(x ?? ''))),arla:false});
      } catch (e) { erros.push(`${f.name}: ${e instanceof Error ? e.message : 'Falha na leitura'}`); }
    }
    setDocumentos(ds => [...ds,...novos]); setAtivo(novos[0]?.hash ?? ativo); setFalhas(erros); setProg(null);
  };
  const rodar = async (gravar:boolean) => {
    if (!filial || !documentos.length) return;
    const conjuntos = prepararLoteFornecedor(documentos);
    if (conjuntos.some(d => d.linhas.length > LIMITE_LINHAS)) return toast.error(`Máximo ${LIMITE_LINHAS} lançamentos por arquivo. Divida o relatório.`);
    const complementos = (res ?? []).filter(r => r.acao === 'complementar' && r.situacao !== 'rejeitada').length;
    let motivo = '', confirmar_complementos = false;
    if (gravar) {
      if (!(await confirmar('Confirmar importação do histórico?\n\nNovos lançamentos serão reavaliados; existentes não serão duplicados. Conflitos permanecem para análise e não serão excluídos.'))) return;
      if (complementos && podeCompletar) {
        const texto = await pedirMotivo(`Autorizar ${complementos} complementos de campos vazios?\n\nDados preenchidos não serão substituídos. O motivo, a origem e os valores antes/depois ficarão no histórico.`);
        if (!texto) return;
        motivo = texto; confirmar_complementos = true;
      }
    }
    const out:ResultadoArquivo[] = [];
    try {
      for (const conjunto of conjuntos) {
        const {linhas,arquivo,hash} = conjunto;
        const anteriores = (res ?? []).filter(r => r.hash === hash);
        const locais:ResultadoArquivo[] = linhas.filter(l => l.erros.length).map(l => ({arquivo,hash,linha:l.linha,placa:l.placa,data:l.data,produto:l.produto_original,litros:l.litros,valor:l.valor_total,km:l.km,acao:'conflito',candidatos:[],campos:[],situacao:'rejeitada',decisao:null,score:null,mensagens:l.erros}));
        const revisadas = new Set(anteriores.filter(r => r.situacao !== 'rejeitada').map(r => r.linha));
        const validas = linhas.filter(l => !l.erros.length && (!gravar || revisadas.has(l.linha))).map(({erros:_e,...l}) => l);
        out.push(...(gravar ? anteriores.filter(r => r.situacao === 'rejeitada') : locais));
        for (let i=0;i<validas.length;i+=LOTE) {
          setProg(`${arquivo}: ${gravar ? 'gravando' : 'avaliando'} ${Math.min(i+LOTE,validas.length)} de ${validas.length}…`);
          const data = {filial_id:filial === 'geral' ? null : filial,linhas:validas.slice(i,i+LOTE),arquivo,hash};
          const resultado = gravar ? await fnGravar({data:{...data,confirmar_complementos,motivo}}) : await fnPrevia({data});
          out.push(...resultado.map(r => ({...r,arquivo,hash})));
        }
      }
      setRes(out); setGravado(gravar);
      const pend = out.some(r => r.situacao !== 'aprovada');
      toast[pend ? 'warning' : 'success'](`${gravar ? 'Resultado' : 'Prévia'}: ${out.length} linhas, ${out.filter(r => r.acao === 'existente').length} já existentes, ${out.filter(r => r.acao === 'complementar').length} complementos.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Falha na importação'); if(out.length) setRes(out); }
    finally { setProg(null); if(gravar) { await qc.invalidateQueries(); invalidarVeiculos(qc); } }
  };
  const exportRows = visiveis.map(r => ({arquivo:r.arquivo,linha:r.linha,placa:r.placa,data:r.data,produto:r.produto,litros:r.litros,valor:r.valor,km:r.km,situacao:NOME[r.situacao],acao:ACAO[r.acao],mensagens:r.mensagens.join(' | ')}));
  return <div className="space-y-6">
    <section className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="filial">Filial Norauto</Label><NativeSelect id="filial" value={filial} onChange={e => {setFilial(e.target.value);invalidar();}} disabled={!!prog}><option value="geral">Geral — cada placa na filial do seu veículo</option>{filiais.data?.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect></div>
      {filiais.error && <p className="text-destructive">Não foi possível consultar os cadastros. Atualize antes de continuar.</p>}
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="arq">Arquivos e relatórios dos fornecedores</Label><Input id="arq" type="file" multiple accept=".csv,.txt,.tsv,.xlsx,.pdf" disabled={!!prog} onChange={e => {void abrir(Array.from(e.target.files ?? []));e.target.value='';}}/></div>
      {falhas.map((f,i) => <p key={i} className="text-sm text-destructive sm:col-span-2">{f}</p>)}
      {documentos.length > 0 && <div className="sm:col-span-2 space-y-2"><Label htmlFor="documento">Relatório em conferência ({documentos.length})</Label><div className="flex gap-2"><NativeSelect id="documento" value={ativo} disabled={!!prog} onChange={e => setAtivo(e.target.value)}>{documentos.map(d => <option key={d.hash} value={d.hash}>{d.arquivo}</option>)}</NativeSelect><Button variant="outline" size="icon" title="Remover arquivo" aria-label="Remover arquivo" disabled={!!prog} onClick={() => {const restantes=documentos.filter(d => d.hash !== ativo);setDocumentos(restantes);setAtivo(restantes[0]?.hash ?? '');invalidar();}}><X className="h-4 w-4"/></Button></div></div>}
      {prog && <span className="flex items-center gap-2 text-sm sm:col-span-2"><Loader2 className="h-4 w-4 animate-spin"/>{prog}</span>}
    </section>
    {abas.length > 0 && <section className="space-y-4 border-t pt-4">
      <h3 className="font-semibold break-words">{arquivo}</h3>
      <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="aba">Aba</Label><NativeSelect id="aba" value={aba} disabled={!!prog} onChange={e => {const i=Number(e.target.value);setAba(i);const g=abas[i]?.grade ?? [];escolherCab(g,detectarCabecalho(g));}}>{abas.map((s,i) => <option key={i} value={i}>{s.nome}</option>)}</NativeSelect></div><div className="space-y-1"><Label htmlFor="cab">Linha do cabeçalho</Label><Input id="cab" type="number" min={1} max={grade.length} value={cab+1} disabled={!!prog} onChange={e => escolherCab(grade,Math.max(0,Math.min(grade.length-1,Number(e.target.value)-1)))}/></div></div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{CAMPOS.map(f => <div key={f.chave} className="space-y-1"><Label htmlFor={`m-${f.chave}`}>{f.rotulo}{f.obrigatorio ? ' *' : ''}</Label><NativeSelect id={`m-${f.chave}`} value={mapa[f.chave] ?? ''} disabled={!!prog} onChange={e => {const n={...mapa};if(e.target.value === '') delete n[f.chave as Campo];else n[f.chave as Campo]=Number(e.target.value);atualizar({mapa:n});}}><option value="">—</option>{cabecalho.map((h,i) => <option key={i} value={i}>{i+1}. {h || 'Sem título'}</option>)}</NativeSelect></div>)}</div>
      <div className="flex flex-wrap items-center gap-3 text-sm"><span>{linhas.length} lançamentos</span><span className="text-muted-foreground">{Math.max(0,grade.length-cab-1-linhas.length)} cabeçalhos, totais ou linhas vazias</span><span className="text-destructive">{linhas.filter(l => l.erros.length).length} com pendência de leitura</span></div>
      {temArla && <label className="flex items-center gap-2 text-sm text-warning"><Checkbox checked={arla} disabled={!!prog} onCheckedChange={v => {setArla(v === true);invalidar();}}/>Confirmo: Arla em baldes de 20 L (quantidade × 20, preço ÷ 20; valor total preservado)</label>}
      {faltam.length > 0 && <p className="text-sm text-destructive">Mapeie: {faltam.map(f => f.rotulo).join(', ')}</p>}
      <div className="flex flex-wrap gap-2"><Button onClick={() => void rodar(false)} disabled={!!prog || !filial || !documentos.length}><Search className="h-4 w-4"/>Gerar prévia de todos</Button><Button onClick={() => void rodar(true)} disabled={!!prog || !res || gravado || !res.some(r => r.situacao !== 'rejeitada' && r.acao !== 'conflito')}><Upload className="h-4 w-4"/>Confirmar importação de todos</Button>{prog && <span className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/>{prog}</span>}</div>
    </section>}
    {res && c && <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3 text-sm"><h3 className="font-semibold">{gravado ? 'Resultado da importação' : 'Prévia — nada gravado'}</h3><span className="text-success">{c.aprovada} aprovadas</span><span className="text-warning">{c.retida} retidas</span><span className="text-destructive">{c.rejeitada} rejeitadas</span><ExportMenu filename="importacao-fornecedor" title={`Histórico de abastecimentos — ${arquivo}`} columns={[{key:'arquivo',header:'Arquivo'},{key:'linha',header:'Linha'},{key:'placa',header:'Placa'},{key:'data',header:'Data'},{key:'produto',header:'Produto original'},{key:'litros',header:'Litros',tipo:'numero'},{key:'valor',header:'Valor (R$)',tipo:'moeda'},{key:'km',header:'Km',tipo:'numero'},{key:'situacao',header:'Situação'},{key:'acao',header:'Ação'},{key:'mensagens',header:'Conferência'}]} rows={exportRows}/></div>
      <div className="flex flex-wrap items-center gap-2"><Label htmlFor="filtro">Mostrar</Label><NativeSelect id="filtro" value={filtro} onChange={e => setFiltro(e.target.value)}><option value="todos">Todas</option>{Object.entries(ACAO).map(([k,v]) => <option key={k} value={k}>{v}</option>)}<option value="rejeitada">Rejeitadas</option><option value="retida">Retidas</option></NativeSelect><Button asChild variant="outline"><Link to="/abastecimento">Analisar correções e duplicidades</Link></Button></div>
      <Table><TableHeader><TableRow>{['Arquivo / linha','Placa / data','Produto original','Km','Litros','Valor','Situação / ação','Conferência'].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{pag.itens.map(r => <TableRow key={`${r.hash}:${r.linha}`}><TableCell className="max-w-64 break-words">{r.arquivo}<div className="text-xs text-muted-foreground">Linha {r.linha}</div></TableCell><TableCell>{r.placa || '—'}<div className="text-xs text-muted-foreground">{r.data ?? '—'}</div></TableCell><TableCell>{r.produto || '—'}</TableCell><TableCell>{formatNumber(r.km)}</TableCell><TableCell>{formatNumber(r.litros,3)}</TableCell><TableCell className="whitespace-nowrap">{brlValor(r.valor)}</TableCell><TableCell><span className={COR[r.situacao]}>{NOME[r.situacao]}</span><div className="text-xs">{ACAO[r.acao]}</div></TableCell><TableCell className="min-w-64 text-xs">{r.mensagens.join(' · ') || '—'}{r.candidatos.map(e => <div key={e.id} className="mt-2 border-t pt-1">Sistema: {e.combustivel ?? '—'} · {formatNumber(e.litros,3)} L · {brlValor(e.valor_total)} · km {formatNumber(e.km)}{e.validado_fornecedor_em ? ' · Validado — imutável' : ''}</div>)}</TableCell></TableRow>)}</TableBody></Table><Paginacao {...pag}/>
    </section>}
    {!!historia.data?.length && <section className="space-y-3 border-t pt-4"><h3 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4"/>Histórico deste arquivo</h3><Table><TableHeader><TableRow><TableHead>Linha</TableHead><TableHead>Ação</TableHead><TableHead>Data e hora</TableHead><TableHead>Motivo / alterações</TableHead></TableRow></TableHeader><TableBody>{pagHist.itens.map(h => <TableRow key={h.id}><TableCell>{h.linha}</TableCell><TableCell>{h.acao}</TableCell><TableCell>{new Date(h.criado_em).toLocaleString('pt-BR')}</TableCell><TableCell>{h.motivo}<details><summary className="cursor-pointer text-xs text-muted-foreground">Original e confirmado</summary><pre className="max-w-lg overflow-auto text-xs">{JSON.stringify({antes:h.antes,depois:h.depois,responsavel:h.criado_por},null,2)}</pre></details></TableCell></TableRow>)}</TableBody></Table><Paginacao {...pagHist}/></section>}
  </div>;
}
