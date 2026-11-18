import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useFinanceiro, type EmpresaSel } from "@/components/financeiro/dados";
import { endividamento } from "@/lib/fluxo-caixa";
import { comparativoPorEmpresa, type DividaFluxo, type LinhaBanco, type LinhaEmpresa } from "@/lib/financiamento-comparativo";
import { brl, pct, type ContratoVM } from "./dados";

/** Saldo devedor e taxa contratada por empresa e banco, lado a lado com o Endividamento do Fluxo de caixa. */
export function ComparativoEmpresas({ contratos, empresa, hoje }: { contratos: ContratoVM[]; empresa: EmpresaSel; hoje: string }) {
  const f = useFinanceiro();
  const saldos = useQuery({ queryKey: ["fin-dividas-saldo"], queryFn: async () => { const { data, error } = await supabase.from("fin_dividas_saldo").select("*").order("data_ref", { ascending: false }); if (error) throw error; return data ?? []; } });
  const empresas = empresa === "TODAS" ? ["NRT", "LOG"] : [empresa];
  const semFluxo = !!f.erro || !!saldos.error;
  const carregandoFluxo = !semFluxo && (f.carregando || saldos.isLoading);

  const fluxo = useMemo<DividaFluxo[] | null>(() => {
    if (semFluxo || carregandoFluxo) return null;
    return ["NRT", "LOG"].flatMap((emp) => endividamento(f.todos.filter((l) => l.empresa === emp), f.classificar, hoje)
      .filter((d) => d.credor !== "Entre empresas")
      .map((d) => {
        const inf = (saldos.data ?? []).find((s) => s.empresa === emp && s.credor === d.credor); // mais recente primeiro
        return { empresa: emp, credor: d.credor, saldoInformado: inf ? Number(inf.saldo_devedor) : null, saldoEstimado: d.saldoEstimado, programado: d.programado };
      }));
  }, [semFluxo, carregandoFluxo, f.todos, f.classificar, hoje, saldos.data]);

  const linhas = useMemo(() => comparativoPorEmpresa(
    contratos.map((c) => ({ empresa: c.empresa, credor: c.credor, saldo: c.resumo.saldo.total, taxaAa: c.resumo.taxaTotal, cetAa: c.resumo.cet })),
    fluxo, empresas,
  ), [contratos, fluxo, empresas.join()]);
  const total = linhas.length > 1 ? {
    saldo: linhas.reduce((s, l) => s + l.saldo, 0), contratos: linhas.reduce((s, l) => s + l.contratos, 0),
    fluxo: linhas.some((l) => l.fluxo != null) ? linhas.reduce((s, l) => s + (l.fluxo ?? 0), 0) : null,
    diferenca: linhas.some((l) => l.diferenca != null) ? linhas.reduce((s, l) => s + (l.diferenca ?? 0), 0) : null,
    taxaAa: pondera(linhas.map((l) => [l.saldo, l.taxaAa])), cetAa: pondera(linhas.map((l) => [l.saldo, l.cetAa])),
  } : null;
  const presumidas = contratos.reduce((s, c) => s + c.resumo.saldo.presumidas, 0);
  const semSaldo = linhas.flatMap((l) => l.semSaldoNoFluxo.map((b) => (linhas.length > 1 ? `${b} (${l.empresa})` : b)));
  const fluxoCel = (v: number | null, fonte?: LinhaBanco["fluxoFonte"]) =>
    semFluxo ? <span className="text-muted-foreground">sem acesso</span> : carregandoFluxo ? <span className="text-muted-foreground">carregando…</span>
      : v == null ? <span className="text-muted-foreground">{fonte === "nao_informado" ? "não informado" : "—"}</span>
      : <>{brl(v)}{fonte && <span className="block text-[11px] text-muted-foreground">{fonte === "informado" ? "informado pelo extrato" : "estimado pelas parcelas"}</span>}</>;
  const difCel = (d: number | null) => (d == null || semFluxo || carregandoFluxo ? <span className="text-muted-foreground">—</span>
    : <span className={Math.abs(d) < 1 ? "text-success" : "text-warning-foreground"}>{d > 0 ? "+" : ""}{brl(d)}</span>);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Saldo devedor e taxa contratada por empresa</h3>
          <p className="text-xs text-muted-foreground">Saldo para quitar hoje dos contratos conferidos, ao lado do que o Fluxo de caixa mostra em Endividamento (saldo informado pelo extrato ou estimado pelas parcelas “x/y”). Taxa e CET ponderados pelo saldo.</p>
        </div>
        <Link to="/financeiro/endividamento" className="text-sm text-primary hover:underline">Abrir Endividamento do Fluxo de caixa</Link>
      </div>
      <div className="space-y-2 sm:hidden">
        {linhas.map((l) => <EmpresaCelular key={l.empresa} l={l} fluxoCel={fluxoCel} difCel={difCel} />)}
        {total && <div className="flex justify-between rounded border p-2 text-sm font-semibold"><span>Consolidado · {total.contratos}</span><span className="text-right tabular-nums">{brl(total.saldo)}<span className="block text-xs font-normal text-muted-foreground">taxa {pct(total.taxaAa)} · CET {pct(total.cetAa)}</span></span></div>}
      </div>
      <div className="hidden overflow-x-auto rounded border sm:block">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Empresa / banco</TableHead><TableHead className="text-right">Contratos</TableHead><TableHead className="text-right">Saldo devedor</TableHead>
            <TableHead className="text-right">Taxa contratada a.a.</TableHead><TableHead className="text-right">CET a.a.</TableHead>
            <TableHead className="text-right">No Fluxo de caixa</TableHead><TableHead className="text-right">Diferença</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {linhas.map((l) => <Empresa key={l.empresa} l={l} fluxoCel={fluxoCel} difCel={difCel} />)}
            {total && (
              <TableRow className="border-t-2 font-semibold">
                <TableCell>Consolidado</TableCell><TableCell className="text-right tabular-nums">{total.contratos}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(total.saldo)}</TableCell><TableCell className="text-right tabular-nums">{pct(total.taxaAa)}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(total.cetAa)}</TableCell><TableCell className="text-right tabular-nums">{fluxoCel(total.fluxo)}</TableCell>
                <TableCell className="text-right tabular-nums">{difCel(total.diferenca)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Diferença = financiamento − Fluxo de caixa, só onde os dois têm saldo. Bancos que só aparecem no Fluxo de caixa (capital de giro, CDC sem contrato importado) entram com saldo zero aqui.
        {semSaldo.length > 0 && ` Sem saldo devedor no Fluxo de caixa (“não informado” em Endividamento): ${semSaldo.join(", ")} — informe o saldo lá para comparar.`}
        {presumidas > 0 && ` O saldo presume pagas ${presumidas} parcela(s) já vencidas que o banco ainda não confirmou (sem extrato ou depois do último extrato).`}
      </p>
    </Card>
  );
}

function pondera(xs: [number, number | null][]) {
  const v = xs.filter(([s, t]) => t != null && s > 0);
  const peso = v.reduce((a, [s]) => a + s, 0);
  return peso ? v.reduce((a, [s, t]) => a + (t as number) * s, 0) / peso : null;
}

function Empresa({ l, fluxoCel, difCel }: { l: LinhaEmpresa; fluxoCel: (v: number | null, f?: LinhaBanco["fluxoFonte"]) => ReactNode; difCel: (d: number | null) => ReactNode }) {
  return (
    <>
      <TableRow className="bg-muted/40 font-semibold">
        <TableCell>{l.empresa}</TableCell><TableCell className="text-right tabular-nums">{l.contratos}</TableCell>
        <TableCell className="text-right tabular-nums">{brl(l.saldo)}</TableCell><TableCell className="text-right tabular-nums">{pct(l.taxaAa)}</TableCell>
        <TableCell className="text-right tabular-nums">{pct(l.cetAa)}</TableCell><TableCell className="text-right tabular-nums">{fluxoCel(l.fluxo)}</TableCell>
        <TableCell className="text-right tabular-nums">{difCel(l.diferenca)}</TableCell>
      </TableRow>
      {l.bancos.length === 0 && <TableRow><TableCell colSpan={7} className="pl-6 text-sm text-muted-foreground">Sem saldo em aberto.</TableCell></TableRow>}
      {l.bancos.map((b) => (
        <TableRow key={b.banco} className="text-sm">
          <TableCell className="pl-6">{b.banco}{b.contratos === 0 && <span className="block text-[11px] text-muted-foreground">só no Fluxo de caixa</span>}</TableCell>
          <TableCell className="text-right tabular-nums">{b.contratos || "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{b.contratos ? brl(b.saldo) : "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{b.contratos ? pct(b.taxaAa) : "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{b.contratos ? pct(b.cetAa) : "—"}</TableCell>
          <TableCell className="text-right tabular-nums">{fluxoCel(b.fluxo, b.fluxoFonte)}</TableCell>
          <TableCell className="text-right tabular-nums">{difCel(b.diferenca)}</TableCell>
        </TableRow>
      ))}
    </>
  );
}

function EmpresaCelular({ l, fluxoCel, difCel }: { l: LinhaEmpresa; fluxoCel: (v: number | null, f?: LinhaBanco["fluxoFonte"]) => ReactNode; difCel: (d: number | null) => ReactNode }) {
  return (
    <div className="rounded border text-sm">
      <div className="flex justify-between gap-2 bg-muted/40 p-2 font-semibold">
        <span>{l.empresa} · {l.contratos} contrato(s)</span>
        <span className="text-right tabular-nums">{brl(l.saldo)}<span className="block text-xs font-normal text-muted-foreground">taxa {pct(l.taxaAa)} · CET {pct(l.cetAa)}</span></span>
      </div>
      <div className="flex justify-between gap-2 border-b px-2 py-1 text-xs"><span className="text-muted-foreground">No Fluxo de caixa</span><span className="text-right">{fluxoCel(l.fluxo)} · {difCel(l.diferenca)}</span></div>
      {l.bancos.map((b) => (
        <div key={b.banco} className="flex justify-between gap-2 border-b px-2 py-1.5 last:border-b-0">
          <span>{b.banco}<span className="block text-[11px] text-muted-foreground">{b.contratos ? `taxa ${pct(b.taxaAa)} · CET ${pct(b.cetAa)}` : "só no Fluxo de caixa"}</span></span>
          <span className="text-right tabular-nums">{b.contratos ? brl(b.saldo) : "—"}<span className="block text-[11px]">{fluxoCel(b.fluxo, b.fluxoFonte)}{b.diferenca != null && <> · {difCel(b.diferenca)}</>}</span></span>
        </div>
      ))}
    </div>
  );
}
