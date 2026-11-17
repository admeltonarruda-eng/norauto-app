import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CONTA_POR_CODIGO } from "@/lib/fluxo-caixa-plano";
import { entreEmpresas, faixaAgenda, saldoDiario, type FaixaAgenda, type Lanc } from "@/lib/fluxo-caixa";
import { normTexto } from "@/lib/fluxo-caixa-planilha";
import { brl, dataBr, useFinanceiro } from "./dados";
import { Kpi, valorCls } from "./ui";
import { nomeConta } from "./Reclassificar";

const FAIXA: Record<FaixaAgenda, string> = { vencido: "Vencido", hoje: "Hoje", "7d": "Próximos 7 dias", "30d": "8 a 30 dias", depois: "Depois de 30 dias" };

/** Compromissos futuros lançados na planilha (a pagar ou a receber), com o saldo previsto em cada dia. */
export function AgendaPlanilha({ tipo }: { tipo: "entrada" | "saida" }) {
  const f = useFinanceiro();
  const [busca, setBusca] = useState("");
  const r = useMemo(() => {
    const diario = new Map(saldoDiario(f.lancs, f.saldoInicial).map((d) => [d.data, d.saldo]));
    const futuros = f.lancs.filter((l) => l.tipo === tipo && l.data >= f.hoje && !(f.empresa === "TODAS" && entreEmpresas(l))).sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor);
    const faixas: Record<FaixaAgenda, number> = { vencido: 0, hoje: 0, "7d": 0, "30d": 0, depois: 0 };
    const grupos = new Map<string, number>();
    for (const l of futuros) {
      faixas[faixaAgenda(l.data, f.hoje)] += l.valor;
      const c = f.classificar(l).conta;
      const g = c ? c.split(".").slice(0, 2).join(".") : "—";
      grupos.set(g, (grupos.get(g) ?? 0) + l.valor);
    }
    return { futuros, faixas, diario, grupos: [...grupos.entries()].sort((a, b) => b[1] - a[1]) };
  }, [f.lancs, f.saldoInicial, f.hoje, f.classificar, f.empresa, tipo]);
  const q = normTexto(busca);
  const vis = r.futuros.filter((l) => !q || normTexto(`${l.descricao} ${l.finalidade}`).includes(q));
  const porDia = new Map<string, Lanc[]>();
  for (const l of vis) porDia.set(l.data, [...(porDia.get(l.data) ?? []), l]);
  const total = r.futuros.reduce((a, l) => a + l.valor, 0);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi titulo={tipo === "saida" ? "Total a pagar lançado" : "Total a receber lançado"} valor={brl(total)} sub={`${r.futuros.length} compromisso(s) a partir de hoje`} />
        {(["hoje", "7d", "30d", "depois"] as FaixaAgenda[]).map((k) => <Kpi key={k} titulo={FAIXA[k]} valor={brl(r.faixas[k])} tom={k === "hoje" && r.faixas[k] ? "atencao" : undefined} />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-x-auto lg:col-span-2">
          <div className="flex items-center gap-2 p-2"><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={tipo === "saida" ? "Buscar fornecedor ou finalidade" : "Buscar cliente"} className="h-8 max-w-xs" /></div>
          <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>{tipo === "saida" ? "Fornecedor" : "Cliente"}</TableHead><TableHead>Conta</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
            <TableBody>
              {[...porDia.entries()].slice(0, 60).flatMap(([data, ls]) => [
                <TableRow key={data} className="bg-muted/40">
                  <TableCell colSpan={3} className="py-1 text-xs font-semibold">{dataBr(data)} <Badge variant="outline" className="ml-1 text-[10px]">{FAIXA[faixaAgenda(data, f.hoje)]}</Badge> <span className="ml-2 font-normal text-muted-foreground">saldo previsto ao fim do dia: <span className={valorCls(r.diario.get(data) ?? 0)}>{brl(r.diario.get(data) ?? 0)}</span></span></TableCell>
                  <TableCell className="py-1 text-right text-xs font-semibold tabular-nums">{brl(ls.reduce((a, l) => a + l.valor, 0))}</TableCell>
                </TableRow>,
                ...ls.map((l) => (
                  <TableRow key={`${l.empresa}${l.origem_id}`}>
                    <TableCell />
                    <TableCell className="text-xs">{f.empresa === "TODAS" && <Badge variant="secondary" className="mr-1 text-[10px]">{l.empresa}</Badge>}{l.descricao ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{nomeConta(f.classificar(l).conta)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{brl(l.valor)}</TableCell>
                  </TableRow>
                )),
              ])}
            </TableBody>
          </Table>
          {!vis.length && <p className="p-4 text-sm text-muted-foreground">Nenhum compromisso lançado a partir de hoje.</p>}
          {porDia.size > 60 && <p className="p-2 text-xs text-muted-foreground">Mostrando os próximos 60 dias com movimento.</p>}
        </Card>
        <Card className="p-3">
          <p className="mb-2 text-sm font-semibold">Por grupo</p>
          <ul className="space-y-1 text-xs">
            {r.grupos.map(([g, v]) => <li key={g} className="flex justify-between gap-2"><span>{CONTA_POR_CODIGO.get(g)?.nome ?? "Sem classificação"}</span><span className="tabular-nums">{brl(v)}</span></li>)}
          </ul>
        </Card>
      </div>
    </div>
  );
}
