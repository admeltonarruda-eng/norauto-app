// Aba "Descontos e frete" do Painel de manutenção: descontos e fretes aprovados nas ordens de compra das O.S.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BadgePercent, FileSpreadsheet, Receipt, ShoppingCart, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import type { VeiculoRow } from "@/components/manutencao/shared";
import { indicadoresDescontoFrete, totaisCompra, type OcPainel, type TipoItemCompra } from "@/lib/os-compra";

const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const dataBr = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-BR") : "—");

type OsOc = { id: string; numero: number; veiculo_id: string; contract_id: string | null; status: string; oc_emitida_em: string | null; oc_desconto: number; oc_frete: number; fornecedor: string | null };

export function PainelCompras({ inicio, termino, contrato, veiculos }: { inicio: string; termino: string; contrato: string; veiculos: VeiculoRow[] }) {
  const q = useQuery({
    queryKey: ["manut-os", "descontos-frete", inicio, termino],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os")
        .select("id,numero,veiculo_id,contract_id,status,oc_emitida_em,oc_desconto,oc_frete,fornecedor")
        .not("oc_numero", "is", null).gte("oc_emitida_em", `${inicio}T00:00:00`).lte("oc_emitida_em", `${termino}T23:59:59`).order("oc_emitida_em");
      if (error) throw error;
      const os = (data ?? []) as OsOc[];
      type Linha = { orcamento_id: string | null; tipo: TipoItemCompra; quantidade: number; valor_unitario: number };
      const itens = new Map<string, Linha[]>();
      const aprov = new Map<string, { id: string; fornecedor: string; oc_numero: string | null; oc_desconto: number; oc_frete: number }[]>();
      for (let i = 0; i < os.length; i += 150) {
        const ids = os.slice(i, i + 150).map((o) => o.id);
        const [it, orc] = await Promise.all([
          supabase.from("manut_os_compra_itens").select("os_id,orcamento_id,tipo,quantidade,valor_unitario").in("os_id", ids),
          supabase.from("manut_os_orcamentos").select("id,os_id,fornecedor,oc_numero,oc_desconto,oc_frete").eq("escolhido", true).in("os_id", ids),
        ]);
        if (it.error) throw it.error;
        if (orc.error) throw orc.error;
        for (const x of it.data ?? []) itens.set(x.os_id, [...(itens.get(x.os_id) ?? []), { orcamento_id: x.orcamento_id, tipo: x.tipo as TipoItemCompra, quantidade: Number(x.quantidade), valor_unitario: Number(x.valor_unitario) }]);
        for (const x of orc.data ?? []) aprov.set(x.os_id, [...(aprov.get(x.os_id) ?? []), { id: x.id, fornecedor: x.fornecedor, oc_numero: x.oc_numero, oc_desconto: Number(x.oc_desconto ?? 0), oc_frete: Number(x.oc_frete ?? 0) }]);
      }
      // Uma linha por ordem de compra: cada fornecedor aprovado com seu desconto/frete; itens sem fornecedor ficam numa linha própria.
      return os.flatMap((o) => {
        const its = itens.get(o.id) ?? [];
        const fs = aprov.get(o.id) ?? [];
        if (!fs.length) return [{ ...o, chave: o.id, bruto: totaisCompra(its).total, desconto: Number(o.oc_desconto ?? 0), frete: Number(o.oc_frete ?? 0) }];
        const ids = new Set(fs.map((f) => f.id));
        const linhas = fs.map((f) => ({ ...o, chave: `${o.id}:${f.id}`, fornecedor: f.fornecedor, bruto: totaisCompra(its.filter((x) => x.orcamento_id === f.id)).total, desconto: f.oc_desconto, frete: f.oc_frete }));
        const avulsos = its.filter((x) => !x.orcamento_id || !ids.has(x.orcamento_id));
        return avulsos.length ? [...linhas, { ...o, chave: `${o.id}:avulso`, fornecedor: null, bruto: totaisCompra(avulsos).total, desconto: 0, frete: 0 }] : linhas;
      });
    },
  });

  const placa = useMemo(() => new Map(veiculos.map((v) => [v.id, v.placa])), [veiculos]);
  const ind = useMemo(() => indicadoresDescontoFrete((q.data ?? [])
    .filter((o) => !contrato || o.contract_id === contrato)
    .map((o): OcPainel => ({ id: o.chave, numero: o.numero, placa: placa.get(o.veiculo_id) ?? null, contract_id: o.contract_id, status: o.status, oc_emitida_em: o.oc_emitida_em,
      fornecedor: o.fornecedor, bruto: o.bruto, desconto: o.desconto, frete: o.frete }))), [q.data, contrato, placa]);

  if (q.error) return <QueryErrorCard error={q.error as Error} />;
  if (q.isLoading) return <Card className="p-8 text-center text-sm text-muted-foreground">Carregando descontos e fretes…</Card>;
  const t = ind.totais;

  async function exportarExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const r = wb.addWorksheet("Indicadores");
    r.columns = [{ header: "Indicador", width: 42 }, { header: "Valor", width: 22 }];
    ([
      ["Ordens de compra aprovadas", t.os], ["Peças e serviços (antes do desconto)", t.bruto], ["Descontos aprovados (R$)", t.desconto],
      ["Desconto sobre peças e serviços", pct(t.pctDesconto)], ["O.S. com desconto", t.comDesconto], ["Desconto médio por O.S. com desconto", t.descontoMedio ?? "—"],
      ["Frete aprovado (R$)", t.frete], ["Frete sobre peças e serviços", pct(t.pctFrete)], ["O.S. com frete", t.comFrete], ["Frete médio por O.S. com frete", t.freteMedio ?? "—"],
      ["Total das ordens de compra", t.liquido],
    ] as [string, string | number][]).forEach((x) => r.addRow(x));
    const m = wb.addWorksheet("Por mês");
    m.columns = [{ header: "Mês", width: 10 }, { header: "O.S.", width: 8 }, { header: "Peças e serviços", width: 18 }, { header: "Desconto", width: 14 }, { header: "% desconto", width: 12 }, { header: "Frete", width: 14 }, { header: "% frete", width: 10 }, { header: "Total", width: 16 }];
    for (const x of ind.porMes) m.addRow([rotuloMes(x.mes), x.os, x.bruto, x.desconto, pct(x.pctDesconto), x.frete, pct(x.pctFrete), x.liquido]);
    const f = wb.addWorksheet("Por fornecedor");
    f.columns = [{ header: "Fornecedor", width: 36 }, { header: "O.S.", width: 8 }, { header: "Peças e serviços", width: 18 }, { header: "Desconto", width: 14 }, { header: "% desconto", width: 12 }, { header: "O.S. com desconto", width: 16 }, { header: "Frete", width: 14 }, { header: "% frete", width: 10 }, { header: "O.S. com frete", width: 14 }];
    for (const x of ind.porFornecedor) f.addRow([x.fornecedor, x.os, x.bruto, x.desconto, pct(x.pctDesconto), x.comDesconto, x.frete, pct(x.pctFrete), x.comFrete]);
    const l = wb.addWorksheet("O.S. com desconto ou frete");
    l.columns = [{ header: "O.S.", width: 8 }, { header: "Placa", width: 11 }, { header: "Fornecedor", width: 34 }, { header: "OC emitida", width: 12 }, { header: "Peças e serviços", width: 18 }, { header: "Desconto", width: 14 }, { header: "Frete", width: 12 }, { header: "Total", width: 14 }];
    for (const o of ind.lista) l.addRow([o.numero, o.placa ?? "", o.fornecedor ?? "", dataBr(o.oc_emitida_em), o.bruto, o.desconto, o.frete, Math.round((o.bruto - o.desconto + o.frete) * 100) / 100]);
    for (const ws of wb.worksheets) {
      ws.getRow(1).font = { bold: true };
      ws.columns.forEach((c) => { if (/Peças|Desconto$|Frete$|Total|médio|\(R\$\)/.test(String(c.header))) c.numFmt = '"R$" #,##0.00'; });
    }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = `descontos-frete-manutencao-${inicio.slice(0, 7)}-a-${termino.slice(0, 7)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-xs text-muted-foreground">
          Descontos e fretes aprovados = os de cada fornecedor aprovado (orçamento completo ou parcial), levados para a sua ordem de compra (O.S. canceladas não contam). Mês = emissão da ordem de compra.
          Percentuais sobre o valor das peças e serviços antes do desconto.
        </p>
        <Button size="sm" variant="outline" onClick={exportarExcel}><FileSpreadsheet className="mr-1.5 h-4 w-4" />Excel</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={BadgePercent} titulo="Descontos aprovados" valor={brl(t.desconto)} detalhe={`${pct(t.pctDesconto)} das peças e serviços`} />
        <Kpi icon={Receipt} titulo="O.S. com desconto" valor={`${t.comDesconto} de ${t.os}`} detalhe={t.descontoMedio != null ? `média ${brl(t.descontoMedio)} por O.S.` : "nenhum desconto no período"} />
        <Kpi icon={Truck} titulo="Frete aprovado" valor={brl(t.frete)} detalhe={`${pct(t.pctFrete)} das peças e serviços · ${t.comFrete} O.S.${t.freteMedio != null ? ` · média ${brl(t.freteMedio)}` : ""}`} />
        <Kpi icon={ShoppingCart} titulo="Ordens de compra" valor={brl(t.liquido)} detalhe={`${t.os} OC · peças e serviços ${brl(t.bruto)}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-display text-lg font-semibold">Desconto e frete por mês</h2>
          {ind.porMes.length ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ind.porMes.map((m) => ({ mes: rotuloMes(m.mes), Desconto: m.desconto, Frete: m.frete }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="mes" fontSize={11} /><YAxis fontSize={11} />
                  <Tooltip formatter={(v) => brl(Number(v))} /><Legend />
                  <Bar dataKey="Desconto" fill="var(--success)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Frete" fill="var(--warning)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-muted-foreground">Nenhuma ordem de compra emitida no período.</p>}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 font-display text-lg font-semibold">Por fornecedor</h2>
          <div className="max-h-60 overflow-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Fornecedor</TableHead><TableHead className="text-right">O.S.</TableHead><TableHead className="text-right">Desconto</TableHead><TableHead className="text-right">%</TableHead><TableHead className="text-right">Frete</TableHead><TableHead className="text-right">%</TableHead></TableRow></TableHeader>
              <TableBody>
                {ind.porFornecedor.map((f) => (
                  <TableRow key={f.fornecedor}><TableCell className="text-sm">{f.fornecedor}</TableCell><TableCell className="text-right">{f.os}</TableCell>
                    <TableCell className="text-right">{f.desconto ? brl(f.desconto) : "—"}</TableCell><TableCell className="text-right text-xs">{pct(f.pctDesconto)}</TableCell>
                    <TableCell className="text-right">{f.frete ? brl(f.frete) : "—"}</TableCell><TableCell className="text-right text-xs">{pct(f.pctFrete)}</TableCell></TableRow>
                ))}
                {!ind.porFornecedor.length && <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">Sem ordens de compra no período.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-3 font-display text-lg font-semibold">O.S. com desconto ou frete</h2>
        <div className="max-h-[28rem] overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Placa</TableHead><TableHead>Fornecedor</TableHead><TableHead>OC emitida</TableHead><TableHead className="text-right">Peças e serviços</TableHead><TableHead className="text-right">Desconto</TableHead><TableHead className="text-right">Frete</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {ind.lista.map((o) => (
                <TableRow key={o.id}><TableCell className="font-medium">{o.numero}</TableCell><TableCell>{o.placa ?? "—"}</TableCell><TableCell className="text-sm">{o.fornecedor ?? "—"}</TableCell>
                  <TableCell className="text-xs">{dataBr(o.oc_emitida_em)}</TableCell><TableCell className="text-right">{brl(o.bruto)}</TableCell>
                  <TableCell className="text-right text-success">{o.desconto ? `− ${brl(o.desconto)}` : "—"}</TableCell><TableCell className="text-right">{o.frete ? brl(o.frete) : "—"}</TableCell>
                  <TableCell className="text-right font-semibold">{brl(Math.round((o.bruto - o.desconto + o.frete) * 100) / 100)}</TableCell></TableRow>
              ))}
              {!ind.lista.length && <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Nenhuma O.S. com desconto ou frete no período.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

function Kpi({ icon: Icon, titulo, valor, detalhe }: { icon: typeof Truck; titulo: string; valor: string; detalhe: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5 text-primary" />{titulo}</div>
      <div className="mt-1 font-display text-2xl font-semibold">{valor}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{detalhe}</div>
    </Card>
  );
}
