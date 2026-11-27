import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Loader2, Upload, Search, History } from 'lucide-react';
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
import { CAMPOS, LIMITE_LINHAS, LOTE, contar, sugerirMapeamento, type Campo, type Mapeamento } from '@/lib/revisao-preco/importacao';
import { detectarCabecalho, lerArquivoFornecedor, type AbaFornecedor } from '@/lib/revisao-preco/arquivo-fornecedor';
import { prepararLinhas, fornecedorDoCabecalho } from '@/lib/revisao-preco/fornecedor';
import { previaFornecedor, gravarFornecedor, type ResultadoFornecedor } from '@/lib/revisao-preco/fornecedor.functions';

const NOME = { aprovada: 'Aprovada', retida: 'Retida', rejeitada: 'Rejeitada' } as const;
const COR = { aprovada: 'text-success', retida: 'text-warning', rejeitada: 'text-destructive' } as const;
const ACAO = { novo: 'Novo', existente: 'Já existe', complementar: 'Complementar', conflito: 'Analisar duplicidade' } as const;

export function ImportacaoLote() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const podeCompletar = isAnyRole(['admin','gestor','gerente_geral']);
  const filiais = useQuery({queryKey:['rp-fila-filiais'], queryFn:() => buscarTodas((de,ate) => supabase.from('filiais').select('id,nome').order('id').range(de,ate))});
  const fnPrevia = useServerFn(previaFornecedor), fnGravar = useServerFn(gravarFornecedor);
  const [filial,setFilial] = useState('geral'), [posto,setPosto] = useState('');
  const [arquivo,setArquivo] = useState(''), [hash,setHash] = useState('');
  const [abas,setAbas] = useState<AbaFornecedor[]>([]), [aba,setAba] = useState(0), [cab,setCab] = useState(0);
  const [mapa,setMapa] = useState<Mapeamento>({}), [arla,setArla] = useState(false);
  const [res,setRes] = useState<ResultadoFornecedor[] | null>(null), [gravado,setGravado] = useState(false);
  const [prog,setProg] = useState<string | null>(null), [filtro,setFiltro] = useState('todos');
  const postos = useQuery({queryKey:['rp-import-postos',filial],enabled:!!filial,queryFn:() => buscarTodas((de,ate) => (q => filial === 'geral' ? q : q.eq('filial_id',filial))(supabase.from('frota_postos').select('id,nome,cnpj')).order('id').range(de,ate))});
  const historia = useQuery({queryKey:['rp-import-historico',hash],enabled:!!hash,queryFn:() => buscarTodas((de,ate) => supabase.from('rp_importacao_historico').select('id,linha,arquivo,acao,motivo,criado_em,criado_por,antes,depois').eq('arquivo_hash',hash).order('criado_em',{ascending:false}).order('id').range(de,ate))});
  const grade = abas[aba]?.grade ?? [];
  const cabecalho = (grade[cab] ?? []).map(x => String(x ?? ''));
  const linhas = useMemo(() => prepararLinhas(grade,mapa,cab,posto,arla),[grade,mapa,cab,posto,arla]);
  const temArla = linhas.some(l => /ARLA.*(?:20\s*L\b|20\b|BALDE)/i.test(l.produto_original));
  const faltam = CAMPOS.filter(c => c.obrigatorio && mapa[c.chave] == null && !(c.chave === 'posto' && (posto || fornecedorDoCabecalho(grade,cab))));
  const visiveis = (res ?? []).filter(r => filtro === 'todos' || r.acao === filtro || r.situacao === filtro);
  const pag = usePaginacao(visiveis), pagHist = usePaginacao(historia.data ?? []);
  const c = res ? contar(res) : null;
  const invalidar = () => { setRes(null); setGravado(false); };
  const escolherCab = (g:unknown[][],i:number) => { setCab(i); setMapa(sugerirMapeamento((g[i] ?? []).map(x => String(x ?? '')))); invalidar(); };
  const abrir = async (f:File | undefined) => {
    if (!f) return;
    setProg('Lendo arquivo…'); invalidar(); setAbas([]); setArquivo(''); setHash('');
    try {
      const sheets = await lerArquivoFornecedor(f);
      if (!sheets.length) throw new Error('Planilha sem abas');
      const a = sheets.findIndex(s => Object.keys(sugerirMapeamento((s.grade[detectarCabecalho(s.grade)] ?? []).map(x => String(x ?? '')))).length >= 4);
      const idx = Math.max(0,a), g = sheets[idx]?.grade ?? [];
      const digest = await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
      setHash([...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,'0')).join(''));
      setAbas(sheets); setAba(idx); escolherCab(g,detectarCabecalho(g)); setArquivo(f.name); setArla(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível ler o arquivo'); }
    finally { setProg(null); }
  };
  const rodar = async (gravar:boolean) => {
    if (!filial || !hash || faltam.length) return;
    if (linhas.length > LIMITE_LINHAS) return toast.error(`Histórico com ${linhas.length} lançamentos; máximo ${LIMITE_LINHAS}. Divida o arquivo.`);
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
    const locais:ResultadoFornecedor[] = linhas.filter(l => l.erros.length).map(l => ({linha:l.linha,placa:l.placa,data:l.data,produto:l.produto_original,litros:l.litros,valor:l.valor_total,km:l.km,acao:'conflito',candidatos:[],campos:[],situacao:'rejeitada',decisao:null,score:null,mensagens:l.erros}));
    const revisadas = new Set((res ?? []).filter(r => r.situacao !== 'rejeitada').map(r => r.linha));
    const validas = linhas.filter(l => !l.erros.length && (!gravar || revisadas.has(l.linha))).map(({erros:_e,...l}) => l);
    const out:ResultadoFornecedor[] = gravar ? [...(res ?? []).filter(r => r.situacao === 'rejeitada')] : [...locais];
    try {
      for (let i=0;i<validas.length;i+=LOTE) {
        setProg(`${gravar ? 'Gravando' : 'Avaliando'} ${Math.min(i+LOTE,validas.length)} de ${validas.length}…`);
        const data = {filial_id:filial === 'geral' ? null : filial,linhas:validas.slice(i,i+LOTE),arquivo,hash};
        out.push(...(gravar ? await fnGravar({data:{...data,confirmar_complementos,motivo}}) : await fnPrevia({data})));
      }
      out.sort((a,b) => a.linha-b.linha); setRes(out); setGravado(gravar);
      const pend = out.some(r => r.situacao !== 'aprovada');
      toast[pend ? 'warning' : 'success'](`${gravar ? 'Resultado' : 'Prévia'}: ${out.length} linhas, ${out.filter(r => r.acao === 'existente').length} já existentes, ${out.filter(r => r.acao === 'complementar').length} complementos.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Falha na importação'); if(out.length) setRes(out); }
    finally { setProg(null); if(gravar) { await qc.invalidateQueries(); invalidarVeiculos(qc); } }
  };
  const exportRows = visiveis.map(r => ({linha:r.linha,placa:r.placa,data:r.data,produto:r.produto,litros:r.litros,valor:r.valor,km:r.km,situacao:NOME[r.situacao],acao:ACAO[r.acao],mensagens:r.mensagens.join(' | ')}));
  return <div className="space-y-6">
    <section className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="filial">Filial Norauto</Label><NativeSelect id="filial" value={filial} onChange={e => {setFilial(e.target.value);setPosto('');invalidar();}} disabled={!!prog}><option value="geral">Geral — cada placa na filial do seu veículo</option>{filiais.data?.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect></div>
      <div className="space-y-1"><Label htmlFor="posto-fornecedor">Fornecedor do histórico</Label><NativeSelect id="posto-fornecedor" value={posto} onChange={e => {setPosto(e.target.value);invalidar();}} disabled={!filial || !!prog}><option value="">Usar coluna do arquivo</option>{postos.data?.map(p => <option key={p.id} value={p.nome}>{p.nome}{p.cnpj ? ` — ${p.cnpj}` : ''}</option>)}</NativeSelect></div>
      {(filiais.error || postos.error) && <p className="text-destructive">Não foi possível consultar os cadastros. Atualize antes de continuar.</p>}
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="arq">Arquivo do fornecedor</Label><Input id="arq" type="file" accept=".csv,.txt,.tsv,.xlsx,.pdf" disabled={!!prog} onChange={e => void abrir(e.target.files?.[0])}/></div>
    </section>
    {abas.length > 0 && <section className="space-y-4 border-t pt-4">
      <h3 className="font-semibold break-words">{arquivo}</h3>
      <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="aba">Aba</Label><NativeSelect id="aba" value={aba} disabled={!!prog} onChange={e => {const i=Number(e.target.value);setAba(i);const g=abas[i]?.grade ?? [];escolherCab(g,detectarCabecalho(g));}}>{abas.map((s,i) => <option key={i} value={i}>{s.nome}</option>)}</NativeSelect></div><div className="space-y-1"><Label htmlFor="cab">Linha do cabeçalho</Label><Input id="cab" type="number" min={1} max={grade.length} value={cab+1} disabled={!!prog} onChange={e => escolherCab(grade,Math.max(0,Math.min(grade.length-1,Number(e.target.value)-1)))}/></div></div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{CAMPOS.map(f => <div key={f.chave} className="space-y-1"><Label htmlFor={`m-${f.chave}`}>{f.rotulo}{f.obrigatorio ? ' *' : ''}</Label><NativeSelect id={`m-${f.chave}`} value={mapa[f.chave] ?? ''} disabled={!!prog} onChange={e => {invalidar();setMapa(m => {const n={...m};if(e.target.value === '') delete n[f.chave as Campo];else n[f.chave as Campo]=Number(e.target.value);return n;});}}><option value="">—</option>{cabecalho.map((h,i) => <option key={i} value={i}>{i+1}. {h || 'Sem título'}</option>)}</NativeSelect></div>)}</div>
      <div className="flex flex-wrap items-center gap-3 text-sm"><span>{linhas.length} lançamentos</span><span className="text-muted-foreground">{Math.max(0,grade.length-cab-1-linhas.length)} cabeçalhos, totais ou linhas vazias</span><span className="text-destructive">{linhas.filter(l => l.erros.length).length} com pendência de leitura</span></div>
      {temArla && <label className="flex items-center gap-2 text-sm text-warning"><Checkbox checked={arla} disabled={!!prog} onCheckedChange={v => {setArla(v === true);invalidar();}}/>Confirmo: Arla em baldes de 20 L (quantidade × 20, preço ÷ 20; valor total preservado)</label>}
      {faltam.length > 0 && <p className="text-sm text-destructive">Mapeie: {faltam.map(f => f.rotulo).join(', ')}</p>}
      <div className="flex flex-wrap gap-2"><Button onClick={() => void rodar(false)} disabled={!!prog || !!faltam.length || !filial || !linhas.length}><Search className="h-4 w-4"/>Gerar prévia</Button><Button onClick={() => void rodar(true)} disabled={!!prog || !res || gravado || !res.some(r => r.situacao !== 'rejeitada' && r.acao !== 'conflito')}><Upload className="h-4 w-4"/>Confirmar importação</Button>{prog && <span className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/>{prog}</span>}</div>
    </section>}
    {res && c && <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3 text-sm"><h3 className="font-semibold">{gravado ? 'Resultado da importação' : 'Prévia — nada gravado'}</h3><span className="text-success">{c.aprovada} aprovadas</span><span className="text-warning">{c.retida} retidas</span><span className="text-destructive">{c.rejeitada} rejeitadas</span><ExportMenu filename="importacao-fornecedor" title={`Histórico de abastecimentos — ${arquivo}`} columns={[{key:'linha',header:'Linha'},{key:'placa',header:'Placa'},{key:'data',header:'Data'},{key:'produto',header:'Produto original'},{key:'litros',header:'Litros',tipo:'numero'},{key:'valor',header:'Valor (R$)',tipo:'moeda'},{key:'km',header:'Km',tipo:'numero'},{key:'situacao',header:'Situação'},{key:'acao',header:'Ação'},{key:'mensagens',header:'Conferência'}]} rows={exportRows}/></div>
      <div className="flex flex-wrap items-center gap-2"><Label htmlFor="filtro">Mostrar</Label><NativeSelect id="filtro" value={filtro} onChange={e => setFiltro(e.target.value)}><option value="todos">Todas</option>{Object.entries(ACAO).map(([k,v]) => <option key={k} value={k}>{v}</option>)}<option value="rejeitada">Rejeitadas</option><option value="retida">Retidas</option></NativeSelect><Button asChild variant="outline"><Link to="/abastecimento">Analisar correções e duplicidades</Link></Button></div>
      <Table><TableHeader><TableRow>{['Linha','Placa / data','Produto original','Km','Litros','Valor','Situação / ação','Conferência'].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{pag.itens.map(r => <TableRow key={r.linha}><TableCell>{r.linha}</TableCell><TableCell>{r.placa || '—'}<div className="text-xs text-muted-foreground">{r.data ?? '—'}</div></TableCell><TableCell>{r.produto || '—'}</TableCell><TableCell>{formatNumber(r.km)}</TableCell><TableCell>{formatNumber(r.litros,3)}</TableCell><TableCell className="whitespace-nowrap">{brlValor(r.valor)}</TableCell><TableCell><span className={COR[r.situacao]}>{NOME[r.situacao]}</span><div className="text-xs">{ACAO[r.acao]}</div></TableCell><TableCell className="min-w-64 text-xs">{r.mensagens.join(' · ') || '—'}{r.candidatos.map(e => <div key={e.id} className="mt-2 border-t pt-1">Sistema: {e.combustivel ?? '—'} · {formatNumber(e.litros,3)} L · {brlValor(e.valor_total)} · km {formatNumber(e.km)}{e.validado_fornecedor_em ? ' · Validado — imutável' : ''}</div>)}</TableCell></TableRow>)}</TableBody></Table><Paginacao {...pag}/>
    </section>}
    {!!historia.data?.length && <section className="space-y-3 border-t pt-4"><h3 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4"/>Histórico deste arquivo</h3><Table><TableHeader><TableRow><TableHead>Linha</TableHead><TableHead>Ação</TableHead><TableHead>Data e hora</TableHead><TableHead>Motivo / alterações</TableHead></TableRow></TableHeader><TableBody>{pagHist.itens.map(h => <TableRow key={h.id}><TableCell>{h.linha}</TableCell><TableCell>{h.acao}</TableCell><TableCell>{new Date(h.criado_em).toLocaleString('pt-BR')}</TableCell><TableCell>{h.motivo}<details><summary className="cursor-pointer text-xs text-muted-foreground">Original e confirmado</summary><pre className="max-w-lg overflow-auto text-xs">{JSON.stringify({antes:h.antes,depois:h.depois,responsavel:h.criado_por},null,2)}</pre></details></TableCell></TableRow>)}</TableBody></Table><Paginacao {...pagHist}/></section>}
  </div>;
}
