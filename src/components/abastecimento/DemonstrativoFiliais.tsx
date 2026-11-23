import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Building2, ChevronDown, ChevronUp, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, num } from "@/components/frota/data";
import { demonstrativoFiliais } from "./demonstrativo-filiais";
import { produtoPreco } from "@/lib/preco-medio";
import { LancamentosProdutoDialog, type LancProduto } from "./LancamentosProdutoDialog";

type Props = { lancamentos: Parameters<typeof demonstrativoFiliais>[0]; filiais: Parameters<typeof demonstrativoFiliais>[1]; turnos: Parameters<typeof demonstrativoFiliais>[2]; periodo: string };
const preco = (v: number | null) => v == null ? "—" : `R$ ${num(v, 3)}`;

export function DemonstrativoFiliais({ lancamentos, filiais, turnos, periodo }: Props) {
  const grupos = useMemo(() => demonstrativoFiliais(lancamentos, filiais, turnos), [lancamentos, filiais, turnos]);
  const [abertos, setAbertos] = useState<Set<string | null>>(new Set());
  const [ver, setVer] = useState<{ filial: string | null; nome: string; produto: string } | null>(null);
  const totalSemProduto = grupos.reduce((s, f) => s + f.semProduto, 0);
  return <section className="space-y-4 border-y py-5" aria-label="Demonstrativo por filial">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="flex items-center gap-2 text-lg font-bold"><Building2 className="h-5 w-5 text-primary" />Demonstrativo por filial</h2><p className="text-xs text-muted-foreground">{periodo}</p></div>
      <span className="text-sm text-muted-foreground">{grupos.length} filiais · {num(lancamentos.length)} lançamentos</span>
    </div>
    {totalSemProduto > 0 && <div className="flex items-start gap-2 border-l-4 border-attention bg-attention-subtle p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-attention" /><p><Link to="/abastecimento" search={{ aba: "revisao-precos" }} hash="abas" className="font-bold underline underline-offset-2">{num(totalSemProduto)} lançamentos sem produto informado.</Link> As médias incluem esses registros conforme o cálculo atual. <Link to="/abastecimento" search={{ aba: "revisao-precos" }} hash="abas" className="font-medium text-primary underline">Analisar e corrigir →</Link></p></div>}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {grupos.map((f) => <article key={f.id ?? "sem-filial"} className="min-w-0 rounded-lg border bg-card p-4">
        <h3 className="min-h-12 text-base font-bold leading-6">{f.nome}</h3>
        <div className="mt-2 text-xs text-muted-foreground">Valor total</div><div className="break-words text-2xl font-bold tabular-nums text-primary">{brl(f.valor)}</div>
        <div className="mt-3 flex justify-between gap-2 text-xs"><span>Participação no gasto</span><b>{f.participacao == null ? "—" : `${num(f.participacao, 1)}%`}</b></div>
        <Progress className="mt-1 bg-muted" value={Math.max(0, Math.min(100, f.participacao ?? 0))} aria-label={`Participação no gasto de ${f.nome}`} />
        <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">Litros de combustível</dt><dd className="font-semibold tabular-nums">{num(f.litros, 1)} L</dd></div>
          <div><dt className="text-xs text-muted-foreground">Preço médio / L</dt><dd className="font-semibold tabular-nums">{preco(f.preco)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Lançamentos</dt><dd className="font-semibold">{num(f.lancamentos)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Média km/l</dt><dd className="font-semibold">{f.kml == null ? "—" : num(f.kml, 2)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Média km/L Arla</dt><dd className="font-semibold">{f.kmlArla == null ? "—" : num(f.kmlArla, 0)}</dd></div>
        </dl>
        {f.turnos > 0 && <p className="mt-3 text-xs font-semibold text-destructive">{f.turnos} turno(s) sem fechamento</p>}
        {f.semProduto > 0 && <Link to="/abastecimento" search={f.id ? { aba: "revisao-precos", filial: f.id } : { aba: "revisao-precos" }} hash="abas" className="mt-3 block text-xs text-attention underline underline-offset-2">{num(f.semProduto)} lançamento(s) sem produto — analisar e corrigir →</Link>}
        <Button variant="ghost" size="sm" className="mt-3 w-full justify-between" aria-expanded={abertos.has(f.id)} onClick={() => setAbertos((atual) => { const novo = new Set(atual); if (novo.has(f.id)) novo.delete(f.id); else novo.add(f.id); return novo; })}>Produtos da filial{abertos.has(f.id) ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</Button>
        {abertos.has(f.id) && <div className="mt-2 space-y-3 border-t pt-3">{f.produtos.length === 0 ? <p className="text-sm text-muted-foreground">Sem lançamentos no período.</p> : f.produtos.map((p) => <button type="button" key={p.produto} onClick={() => setVer({ filial: f.id, nome: f.nome, produto: p.produto })} className="block w-full space-y-1 rounded-md border-b p-1 pb-3 text-left last:border-0 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Ver e corrigir os ${p.lancamentos} lançamentos de ${p.produto}`}><div className="flex flex-wrap justify-between gap-1 text-sm"><b>{p.produto}</b><b>{preco(p.media)}</b></div><div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground"><span>{num(p.litros, 1)} L · {p.lancamentos} lançamentos</span><span>{brl(p.valor)}</span></div><p className="text-xs text-muted-foreground">Menor {preco(p.menor)} · Maior {preco(p.maior)} · <span className="text-primary underline">ver lançamentos →</span></p></button>)}</div>}
      </article>)}
    </div>
    <div><h3 className="mb-2 text-sm font-semibold">Comparativo de preço por produto e filial</h3><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Produto</TableHead>{grupos.map((f) => <TableHead key={f.id ?? "sem-filial"} className="min-w-40 text-right">{f.nome}</TableHead>)}</TableRow></TableHeader><TableBody>{[...new Set(grupos.flatMap((f) => f.produtos.map((p) => p.produto)))].map((produto) => <TableRow key={produto}><TableCell className="whitespace-nowrap font-medium">{produto}</TableCell>{grupos.map((f) => { const p = f.produtos.find((p) => p.produto === produto); return <TableCell key={f.id ?? "sem-filial"} className="text-right"><b className="whitespace-nowrap">{preco(p?.media ?? null)}</b>{p && <div className="whitespace-nowrap text-xs text-muted-foreground">{num(p.litros, 1)} L</div>}</TableCell>; })}</TableRow>)}</TableBody></Table></div></div>
    {ver && <LancamentosProdutoDialog titulo={`${ver.nome} — ${ver.produto}`} lancamentos={lancamentos.filter((l) => l.filial_id === ver.filial && Number(l.litros) > 0 && produtoPreco(l.combustivel) === ver.produto) as unknown as LancProduto[]} onClose={() => setVer(null)} />}
  </section>;
}