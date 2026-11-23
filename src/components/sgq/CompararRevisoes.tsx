import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Badge } from '@/components/ui/badge';
import { abrirArquivoSgq } from '@/lib/sgq/sgq.functions';
import { textoArquivo } from '@/lib/sgq/leitura';
import { reconhecerDocumento } from '@/lib/sgq/reconhecimento';
import { diferencaTexto, compararDatas, linhaDoTempo, type EtapaLinhaTempo, type LinhaDiff, type ComparacaoData } from '@/lib/sgq/comparar-revisoes';
import { rotuloRevisao as rev3 } from '@/lib/sgq/revisao-inicial';
import type { Versao } from '@/lib/sgq/modelo';

const ROTULO_DATA: Record<string, string> = { 'Última revisão': 'Data da revisão', 'Emissão': 'Data de emissão', 'Vigência declarada': 'Vigência' };
const SITUACAO: Record<ComparacaoData['situacao'], string> = { igual: 'Igual', alterada: 'Alterada', incluida: 'Incluída', removida: 'Removida', ausente: 'Não consta' };

async function ler(v: Versao) {
  const url = await abrirArquivoSgq({ data: { versao: v.id } });
  const blob = await (await fetch(url)).blob();
  const texto = await textoArquivo(new File([blob], v.arquivo_nome, { type: blob.type }));
  return { texto, fontes: reconhecerDocumento(v.arquivo_nome, texto, []).fontes };
}

/** Compara o conteúdo e as datas de duas revisões do mesmo documento. Só leitura. */
export function CompararRevisoes({ versoes }: { versoes: Versao[] }) {
  const ord = [...versoes].sort((a, b) => a.numero - b.numero);
  const [a, setA] = useState(ord[ord.length - 2]?.id ?? ''), [b, setB] = useState(ord[ord.length - 1]?.id ?? '');
  const [res, setRes] = useState<{ linhas: LinhaDiff[]; datas: ComparacaoData[] } | null>(null);
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(''), [soAlteradas, setSoAlteradas] = useState(true);
  async function comparar() {
    const vA = ord.find((v) => v.id === a), vB = ord.find((v) => v.id === b);
    if (!vA || !vB || a === b) { setErro('Selecione duas revisões diferentes.'); return; }
    setBusy(true); setErro(''); setRes(null);
    try {
      const [x, y] = await Promise.all([ler(vA), ler(vB)]);
      if (!x.texto.trim() || !y.texto.trim()) throw new Error('Não foi possível ler o texto de uma das revisões (arquivo escaneado ou sem texto).');
      setRes({ linhas: diferencaTexto(x.texto, y.texto), datas: compararDatas(x.fontes, y.fontes) });
    } catch (e) { setErro(e instanceof Error ? e.message : 'Falha ao comparar.'); } finally { setBusy(false); }
  }
  const incl = res?.linhas.filter((l) => l.tipo === 'incluida').length ?? 0, rem = res?.linhas.filter((l) => l.tipo === 'removida').length ?? 0;
  const linhas = res ? (soAlteradas ? res.linhas.filter((l) => l.tipo !== 'igual') : res.linhas) : [];
  return (
    <div className="mt-3 space-y-3 rounded-md border p-3 text-sm">
      <p className="font-semibold">Comparar conteúdo e datas</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {([['Revisão anterior', a, setA], ['Revisão comparada', b, setB]] as const).map(([l, val, set]) => (
          <label key={l}>{l}<NativeSelect className="w-full" aria-label={l} value={val} onChange={(e) => set(e.target.value)}>{ord.map((v) => <option key={v.id} value={v.id}>V{v.numero} · Rev. {rev3(v.revisao)} · {v.arquivo_nome}</option>)}</NativeSelect></label>
        ))}
      </div>
      <Button size="sm" onClick={() => void comparar()} disabled={busy}>{busy ? 'Lendo arquivos…' : 'Comparar'}</Button>
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      {res && <>
        <div>
          <p className="mb-1 font-medium">Datas escritas no PDF</p>
          <div className="grid gap-2 sm:grid-cols-3">{res.datas.map((d) => (
            <div key={d.campo} className={`rounded border p-2 ${d.situacao === 'igual' || d.situacao === 'ausente' ? 'bg-muted/40' : 'border-warning/50 bg-warning/10'}`}>
              <p className="text-xs text-muted-foreground">{ROTULO_DATA[d.campo] ?? d.campo} · <strong>{SITUACAO[d.situacao]}</strong></p>
              <p>{d.antes ?? '—'} → {d.depois ?? '—'}</p>
            </div>))}</div>
        </div>
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2"><p className="font-medium">Conteúdo</p><Badge variant="outline" className="text-success">+{incl} incluídas</Badge><Badge variant="outline" className="text-destructive">−{rem} removidas</Badge>
            <label className="ml-auto flex items-center gap-1 text-xs"><input type="checkbox" checked={soAlteradas} onChange={(e) => setSoAlteradas(e.target.checked)} />Só alterações</label></div>
          {!incl && !rem ? <p className="text-muted-foreground">Nenhuma alteração de texto entre as revisões.</p> :
            <div className="max-h-96 overflow-auto rounded border font-mono text-xs">{linhas.map((l, i) => (
              <div key={i} className={`whitespace-pre-wrap break-words px-2 py-0.5 ${l.tipo === 'incluida' ? 'bg-success/15' : l.tipo === 'removida' ? 'bg-destructive/15 line-through' : ''}`}>{l.tipo === 'incluida' ? '+ ' : l.tipo === 'removida' ? '− ' : '  '}{l.texto}</div>))}</div>}
        </div>
      </>}
    </div>
  );
}

/** Linha do tempo: o que mudou (texto e datas) de cada revisão para a seguinte. Só leitura. */
export function LinhaTempoRevisoes({ versoes }: { versoes: Versao[] }) {
  const ord = [...versoes].sort((a, b) => a.numero - b.numero);
  const [etapas, setEtapas] = useState<EtapaLinhaTempo[] | null>(null), [ilegiveis, setIlegiveis] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  const rot = (id: string) => { const v = ord.find((x) => x.id === id); return v ? `V${v.numero} · Rev. ${rev3(v.revisao)}` : id; };
  async function montar() {
    setBusy(true); setErro(''); setEtapas(null);
    try {
      const lidas = await Promise.all(ord.map(async (v) => ({ id: v.id, ...(await ler(v)) })));
      const sem = lidas.filter((l) => !l.texto.trim()).map((l) => rot(l.id));
      setIlegiveis(sem); setEtapas(linhaDoTempo(lidas.filter((l) => l.texto.trim())));
    } catch (e) { setErro(e instanceof Error ? e.message : 'Falha ao montar a linha do tempo.'); } finally { setBusy(false); }
  }
  return (
    <div className="mt-3 space-y-3 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Linha do tempo das revisões</p><Button size="sm" variant="outline" onClick={() => void montar()} disabled={busy || ord.length < 2}>{busy ? 'Lendo arquivos…' : etapas ? 'Atualizar' : 'Montar linha do tempo'}</Button></div>
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      {ilegiveis.length > 0 && <p className="text-attention">Sem texto legível (fora da comparação): {ilegiveis.join(', ')}.</p>}
      {etapas && !etapas.length && <p className="text-muted-foreground">É preciso ao menos duas revisões com texto legível.</p>}
      {etapas && etapas.length > 0 && <ol className="relative space-y-4 border-l-2 border-primary/40 pl-4">{etapas.map((e) => (
        <li key={e.para} className="relative">
          <span className="absolute -left-[1.4rem] top-1 h-3 w-3 rounded-full bg-primary" aria-hidden />
          <p className="font-medium">{rot(e.de)} → {rot(e.para)} <span className="text-xs text-muted-foreground">· {new Date(ord.find((v) => v.id === e.para)!.enviado_em).toLocaleDateString('pt-BR')}</span></p>
          <div className="mt-1 flex flex-wrap gap-2"><Badge variant="outline" className="text-success">+{e.incluidas.length} incluídas</Badge><Badge variant="outline" className="text-destructive">−{e.removidas.length} removidas</Badge><Badge variant="outline">{e.datas.length} data(s) alterada(s)</Badge></div>
          {e.datas.map((d) => <p key={d.campo} className="mt-1 text-xs text-attention">{ROTULO_DATA[d.campo] ?? d.campo} · {SITUACAO[d.situacao]}: {d.antes ?? '—'} → {d.depois ?? '—'}</p>)}
          {!e.incluidas.length && !e.removidas.length && !e.datas.length && <p className="mt-1 text-xs text-muted-foreground">Sem alterações de texto ou datas.</p>}
          {(e.incluidas.length > 0 || e.removidas.length > 0) && <details className="mt-1"><summary className="cursor-pointer text-xs text-primary">Ver linhas alteradas</summary><div className="mt-1 max-h-64 overflow-auto rounded border font-mono text-xs">
            {e.removidas.map((l, i) => <div key={`r${i}`} className="whitespace-pre-wrap break-words bg-destructive/15 px-2 py-0.5 line-through">− {l.texto}</div>)}
            {e.incluidas.map((l, i) => <div key={`i${i}`} className="whitespace-pre-wrap break-words bg-success/15 px-2 py-0.5">+ {l.texto}</div>)}
          </div></details>}
        </li>))}</ol>}
    </div>
  );
}
