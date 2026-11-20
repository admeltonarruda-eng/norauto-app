import { cobre, janelaAnteriorDias } from "@/lib/comparacao";
import { createFileRoute, Link } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, dataBr, mesBr, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, Kpi, valorCls } from "@/components/financeiro/ui";
import { ReclassificarDialog, nomeConta } from "@/components/financeiro/Reclassificar";
import { assinado, realizado, type Lanc } from "@/lib/fluxo-caixa";
import { normTexto } from "@/lib/fluxo-caixa-planilha";
import { porMes } from "@/lib/fin-alertas";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/financeiro/diario")({
  validateSearch: (s: Record<string, unknown>): { mes?: string; filtro?: Filtro; ate?: string; de?: string } => {
    const out: { mes?: string; filtro?: Filtro; ate?: string; de?: string } = {};
    if (typeof s["mes"] === "string" && /^\d{4}-\d{2}-01$/.test(s["mes"])) out.mes = s["mes"];
    if (typeof s["filtro"] === "string" && ["todos", "entrada", "saida", "previsto", "sem_conta", "sugerida"].includes(s["filtro"])) out.filtro = s["filtro"] as Filtro;
    if (typeof s["de"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["de"])) out.de = s["de"];
    if (typeof s["ate"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["ate"])) out.ate = s["ate"];
    return out;
  },
  component: FluxoDiario,
  head: () => ({
    meta: [
      { title: "Fluxo de caixa diário | Norauto" },
      { name: "description", content: "Lançamentos do mês com saldo acumulado, realizado e previsto, conta do plano e filtros por tipo e classificação." },
      { property: "og:title", content: "Fluxo de caixa diário | Norauto" },
      { property: "og:description", content: "Lançamentos diários com saldo acumulado e classificação no plano de contas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Filtro = "todos" | "entrada" | "saida" | "previsto" | "sem_conta" | "sugerida";

function FluxoDiario() {
  const f = useFinanceiro();
  const { pode } = usePermissoes();
  const meses = useMemo(() => [...new Set(f.lancs.map((l) => l.competencia))].sort(), [f.lancs]);
  const atual = `${f.hoje.slice(0, 7)}-01`;
  const sp = Route.useSearch();
  const [mes, setMes] = useState<string>(sp.mes ?? "");
  const ate = sp.ate;
  const de = sp.de;
  const comp = mes || (meses.includes(atual) ? atual : meses[meses.length - 1] ?? "");
  const [filtro, setFiltro] = useState<Filtro>(sp.filtro ?? "todos");
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Lanc | null>(null);

  const r = useMemo(() => {
    const ordenados = [...f.lancs].sort((a, b) => a.data.localeCompare(b.data) || ((a as { linha?: number }).linha ?? 0) - ((b as { linha?: number }).linha ?? 0));
    let saldo = f.saldoInicial;
    const linhas: { l: Lanc; saldo: number }[] = [];
    let saldoAntes = f.saldoInicial;
    for (const l of ordenados) {
      const antes = de ? l.data < de : l.competencia < comp;
      const depois = de ? (ate ? l.data > ate : false) : l.competencia > comp;
      if (antes) { saldo += assinado(l); saldoAntes = saldo; continue; }
      if (depois) continue;
      saldo += assinado(l);
      linhas.push({ l, saldo });
    }
    const q = normTexto(busca);
    const vis = linhas.filter(({ l }) => {
      const c = f.classificar(l);
      if (ate && l.data > ate) return false;
      if (filtro === "entrada" && l.tipo !== "entrada") return false;
      if (filtro === "saida" && l.tipo !== "saida") return false;
      if (filtro === "previsto" && realizado(l, f.hoje)) return false;
      if (filtro === "sem_conta" && c.conta) return false;
      if (filtro === "sugerida" && !(c.fonte === "regra" || c.fonte === "historico")) return false;
      return !q || normTexto(`${l.descricao} ${l.finalidade}`).includes(q);
    });
    const ent = linhas.filter((x) => x.l.tipo === "entrada").reduce((a, x) => a + x.l.valor, 0);
    const sai = linhas.filter((x) => x.l.tipo === "saida").reduce((a, x) => a + x.l.valor, 0);
    // Período anterior (mesmo filtro de datas, só entradas/saídas); sem dados cobrindo a janela = sem base.
    const primeira = ordenados[0]?.data;
    const ja = de ? (ate ? janelaAnteriorDias(de, ate) : null) : (() => { const i = meses.indexOf(comp); return i > 0 ? { de: meses[i - 1]!, ate: meses[i - 1]! } : null; })();
    const okAnt = de ? cobre(primeira, ja) : !!ja;
    const doAnt = (l: Lanc) => !!ja && (de ? l.data >= ja.de && l.data <= ja.ate : l.competencia === ja.de);
    const ant = okAnt ? ordenados.filter(doAnt) : null;
    const entAnt = ant ? ant.filter((l) => l.tipo === "entrada").reduce((a, l) => a + l.valor, 0) : null;
    const saiAnt = ant ? ant.filter((l) => l.tipo === "saida").reduce((a, l) => a + l.valor, 0) : null;
    const perAnt = !ja ? (de ? "precisa de data inicial e final" : "não há mês anterior") : de ? `${dataBr(ja.de)} a ${dataBr(ja.ate)}` : mesBr(ja.de);
    const rotAnt = !ja ? "" : de ? `vs ${dataBr(ja.de)} a ${dataBr(ja.ate)}` : `vs ${mesBr(ja.de)}`;
    return { perAnt, entAnt, saiAnt, rotAnt, vis, saldoAntes, ent, sai, fim: linhas.length ? linhas[linhas.length - 1].saldo : saldoAntes, total: linhas.length };
  }, [f.lancs, f.saldoInicial, f.classificar, f.hoje, comp, filtro, busca, ate, de, meses]);

  const pg = usePaginacao(r.vis);
  const FILTROS: [Filtro, string][] = [["todos", "Todos"], ["entrada", "Entradas"], ["saida", "Saídas"], ["previsto", "Só previstos"], ["sem_conta", "Sem conta"], ["sugerida", "A confirmar"]];
  return (
    <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label="Mês" disabled={!!de} value={comp} onChange={(e) => setMes(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            {meses.map((m) => <option key={m} value={m}>{mesBr(m)}</option>)}
          </NativeSelect>
          <div className="inline-flex flex-wrap gap-1">
            {(ate || de) && <Link to="/financeiro/diario" search={{ mes: comp, filtro }} aria-label="Voltar à visão por mês" className="rounded-md border border-primary bg-primary/10 px-2.5 py-1 text-xs text-primary">{de ? `De ${dataBr(de)} ` : ""}{ate ? `até ${dataBr(ate)}` : ""} ✕</Link>}
            {FILTROS.map(([k, l]) => <button aria-pressed={filtro === k} key={k} onClick={() => setFiltro(k)} className={`rounded-md border px-2.5 py-1 text-xs ${filtro === k ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{l}</button>)}
          </div>
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, fornecedor ou finalidade" className="h-9 max-w-xs" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi titulo={de ? "Saldo antes do período" : "Saldo no início do mês"} valor={brl(r.saldoAntes)} tom={r.saldoAntes < 0 ? "ruim" : undefined} />
          <Kpi titulo={de ? "Entradas do período" : "Entradas do mês"} valor={brl(r.ent)} periodo={de ? `${dataBr(de)}${ate ? ` a ${dataBr(ate)}` : ""}` : mesBr(comp)} comparacao={{ atual: r.ent, anterior: r.entAnt, rotulo: r.rotAnt, periodoAtual: de ? `${dataBr(de)}${ate ? ` a ${dataBr(ate)}` : ""}` : mesBr(comp), periodoAnterior: r.perAnt, regra: de ? "Mesmo número de dias logo antes do período; só conta quando a planilha cobre esses dias inteiros." : "Mês de competência anterior na planilha.", formato: brl, melhorQuando: "maior" }} />
          <Kpi titulo={de ? "Saídas do período" : "Saídas do mês"} valor={brl(r.sai)} periodo={de ? `${dataBr(de)}${ate ? ` a ${dataBr(ate)}` : ""}` : mesBr(comp)} comparacao={{ atual: r.sai, anterior: r.saiAnt, rotulo: r.rotAnt, periodoAtual: de ? `${dataBr(de)}${ate ? ` a ${dataBr(ate)}` : ""}` : mesBr(comp), periodoAnterior: r.perAnt, regra: de ? "Mesmo número de dias logo antes do período; só conta quando a planilha cobre esses dias inteiros." : "Mês de competência anterior na planilha.", formato: brl, melhorQuando: "menor" }} />
          <Kpi titulo={de ? "Saldo no fim do período" : "Saldo no fim do mês"} valor={brl(r.fim)} tom={r.fim < 0 ? "ruim" : "bom"} sub={`${r.total} lançamentos`} />
        </div>
        {de && (() => { const gs = porMes(r.vis.map((x) => x.l)); return gs.length > 1 && (
          <Card className="overflow-x-auto p-3">
            <h3 className="mb-2 text-sm font-semibold">Totais por mês no período</h3>
            <Table>
              <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Lançamentos</TableHead><TableHead className="text-right">Entradas</TableHead><TableHead className="text-right">Saídas</TableHead><TableHead className="text-right">Resultado</TableHead></TableRow></TableHeader>
              <TableBody>
                {gs.map((g) => (
                  <TableRow key={g.competencia}>
                    <TableCell className="text-xs">{mesBr(g.competencia)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{g.itens.length}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{brl(g.entradas)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{brl(g.saidas)}</TableCell>
                    <TableCell className={`text-right text-xs font-medium tabular-nums ${valorCls(g.entradas - g.saidas)}`}>{brl(g.entradas - g.saidas)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ); })()}
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Cliente / fornecedor</TableHead><TableHead>Conta</TableHead><TableHead className="text-right">Entrada</TableHead><TableHead className="text-right">Saída</TableHead><TableHead className="text-right">Saldo</TableHead></TableRow></TableHeader>
            <TableBody>
              {pg.itens.map(({ l, saldo }) => {
                const c = f.classificar(l);
                const prev = !realizado(l, f.hoje);
                return (
                  <TableRow key={`${l.empresa}${l.origem_id}`} className={`cursor-pointer ${prev ? "bg-warning/5" : ""}`} onClick={() => setSel(l)}>
                    <TableCell className="whitespace-nowrap text-xs">{dataBr(l.data)}{prev && <Badge variant="outline" className="ml-1 text-3xs">previsto</Badge>}{l.data_lida && l.data_lida !== l.data && <span className="ml-1 text-3xs text-muted-foreground" title={`Digitado ${dataBr(l.data_lida)} na planilha`}>*</span>}</TableCell>
                    <TableCell className="max-w-md text-xs">{f.empresa === "TODAS" && <Badge variant="secondary" className="mr-1 text-3xs">{l.empresa}</Badge>}{l.descricao ?? "—"}<div className="text-2xs text-muted-foreground">{l.finalidade ?? "sem finalidade"}</div></TableCell>
                    <TableCell className={`max-w-[16rem] text-xs ${!c.conta ? "text-destructive" : c.fonte === "regra" || c.fonte === "historico" ? "text-muted-foreground" : ""}`}>{nomeConta(c.conta)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums text-success">{l.tipo === "entrada" ? brl(l.valor) : ""}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{l.tipo === "saida" ? brl(l.valor) : ""}</TableCell>
                    <TableCell className={`text-right text-xs font-medium tabular-nums ${valorCls(saldo)}`}>{brl(saldo)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Paginacao {...pg} />
          {!r.vis.length && <p className="p-4 text-sm text-muted-foreground">Nenhum lançamento com esse filtro.</p>}
        </Card>
        <p className="text-xs text-muted-foreground">* data digitada com ano/mês diferente do bloco da planilha — o sistema usa o mês do bloco. Conta em cinza = sugestão automática; clique para confirmar ou trocar.</p>
        <ReclassificarDialog lanc={sel} atual={sel ? f.classificar(sel) : null} onClose={() => setSel(null)} podeEditar={pode("financeiro", "editar")} />
      </div>
    </Estado>
  );
}
