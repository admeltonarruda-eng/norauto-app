import { cobre, mesmoPeriodoAnoAnterior } from "@/lib/comparacao";
import { createFileRoute } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { DataTable, type Coluna } from "@/components/dados";
import { brl, dataBr, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, Kpi } from "@/components/financeiro/ui";
import { endividamento, entreEmpresas, type Divida } from "@/lib/fluxo-caixa";
import { numero } from "@/lib/abastecimento-planilha";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/financeiro/endividamento")({
  component: Endividamento,
  head: () => ({
    meta: [
      { title: "Endividamento: CDC, leasing e empréstimos | Norauto" },
      { name: "description", content: "Parcelas pagas e programadas por banco e financeira, saldo devedor informado ou estimado e quanto da receita vai para dívidas." },
      { property: "og:title", content: "Endividamento: CDC, leasing e empréstimos | Norauto" },
      { property: "og:description", content: "Dívidas por credor com parcelas, saldo devedor e comprometimento da receita." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Endividamento() {
  const f = useFinanceiro();
  const qc = useQueryClient();
  const { pode } = usePermissoes();
  const [form, setForm] = useState<{ credor: string; empresa: string; data: string; saldo: string; parcelas: string; obs: string } | null>(null);
  const saldos = useQuery({ queryKey: ["fin-dividas-saldo"], queryFn: async () => { const { data, error } = await supabase.from("fin_dividas_saldo").select("*").order("data_ref", { ascending: false }); if (error) throw error; return data ?? []; } });
  const r = useMemo(() => {
    const dividas = endividamento(f.lancs, f.classificar, f.hoje).filter((d) => d.credor !== "Entre empresas");
    const ano = f.hoje.slice(0, 4);
    const receitaOp = f.lancs.filter((l) => l.tipo === "entrada" && l.data <= f.hoje && l.data.startsWith(ano) && f.classificar(l).conta?.startsWith("01.01") && !entreEmpresas(l)).reduce((a, l) => a + l.valor, 0);
    const informado = (d: Divida) => (saldos.data ?? []).filter((s) => s.credor === d.credor && d.empresas.includes(s.empresa)).reduce((acc, s) => {
      if (!acc.has(s.empresa)) acc.set(s.empresa, s);
      return acc;
    }, new Map<string, { saldo_devedor: number; data_ref: string; parcelas_restantes: number | null }>());
    const linhas = dividas.map((d) => {
      const inf = [...informado(d).values()];
      return { d, inf: inf.length ? { saldo: inf.reduce((a, s) => a + Number(s.saldo_devedor), 0), data: inf.map((s) => s.data_ref).sort()[0], parcelas: inf.reduce((a, s) => a + (s.parcelas_restantes ?? 0), 0) } : null };
    });
    const pago = dividas.reduce((a, d) => a + d.pagoAteHoje, 0);
    // Mesmo período do ano anterior, só com dados que cobrem a janela inteira.
    const ja = mesmoPeriodoAnoAnterior(f.hoje);
    const primeira = f.lancs.reduce<string | undefined>((m, l) => (!m || l.data < m ? l.data : m), undefined);
    const pagoAnt = cobre(primeira, ja) ? endividamento(f.lancs.filter((l) => l.data >= ja.de && l.data <= ja.ate), f.classificar, ja.ate).filter((d) => d.credor !== "Entre empresas").reduce((a, d) => a + d.pagoAteHoje, 0) : null;
    return { pagoAnt, ja, linhas, pago, programado: dividas.reduce((a, d) => a + d.programado, 0), saldoInformado: linhas.reduce((a, x) => a + (x.inf?.saldo ?? 0), 0), comprometimento: receitaOp ? pago / receitaOp : 0, receitaOp };
  }, [f.lancs, f.classificar, f.hoje, saldos.data]);

  type L = (typeof r.linhas)[number];
  const saldoDe = (x: L) => x.inf?.saldo ?? x.d.saldoEstimado ?? null;
  const colunas: Coluna<L>[] = [
    { id: "credor", titulo: "Credor", valor: (x) => x.d.credor, celula: ({ d }) => <span className="text-xs font-medium">{d.credor}<div className="text-2xs font-normal text-muted-foreground">{d.empresas.join(" · ")} · {d.parcelas} parcela(s) no fluxo · {d.series} contrato(s) ativo(s)</div></span> },
    { id: "tipo", titulo: "Tipo", valor: (x) => x.d.tipos.join(", "), className: "max-w-[14rem]", celula: ({ d }) => <span className="text-2xs text-muted-foreground">{d.tipos.join(", ")}</span> },
    { id: "pago", titulo: "Pago até hoje", numero: true, valor: (x) => x.d.pagoAteHoje, celula: ({ d }) => brl(d.pagoAteHoje) },
    { id: "programado", titulo: "Programado", numero: true, valor: (x) => x.d.programado, celula: ({ d }) => brl(d.programado) },
    { id: "proximo", titulo: "Próxima", valor: (x) => x.d.proximo, celula: ({ d }) => <span className="text-xs">{dataBr(d.proximo)}</span> },
    { id: "saldo", titulo: "Saldo devedor", numero: true, valor: saldoDe, celula: ({ d, inf }) => inf ? <>{brl(inf.saldo)}<div className="text-2xs text-muted-foreground">informado em {dataBr(inf.data)}{inf.parcelas ? ` · ${inf.parcelas} parcelas` : ""}</div></>
      : d.saldoEstimado ? <>{brl(d.saldoEstimado)}<div className="text-2xs text-muted-foreground">estimado pelas parcelas "x/y"{d.seriesSemParcela ? ` (${d.seriesSemParcela} contrato(s) sem "x/y" fora)` : ""}</div></>
      : <span className="text-muted-foreground">não informado</span> },
  ];
  const salvar = async () => {
    if (!form) return;
    const saldo = numero(form.saldo);
    if (saldo == null || saldo < 0) { toast.error("Informe o saldo devedor."); return; }
    const { error } = await supabase.from("fin_dividas_saldo").upsert({ empresa: form.empresa, credor: form.credor, data_ref: form.data, saldo_devedor: saldo, parcelas_restantes: form.parcelas ? Number(form.parcelas) : null, observacao: form.obs || null }, { onConflict: "empresa,credor,data_ref" });
    if (error) { toast.error(error.message); return; }
    toast.success("Saldo devedor registrado.");
    setForm(null);
    qc.invalidateQueries({ queryKey: ["fin-dividas-saldo"] });
  };

  return (
    <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi titulo="Pago em dívidas até hoje (ano)" valor={brl(r.pago)} periodo={`até ${dataBr(f.hoje)}`} comparacao={{ atual: r.pago, anterior: r.pagoAnt, rotulo: `vs mesmo período de ${r.ja.de.slice(0, 4)}`, formato: brl, melhorQuando: "neutro", periodoAtual: `Até ${dataBr(f.hoje)}`, periodoAnterior: `${dataBr(r.ja.de)} a ${dataBr(r.ja.ate)}`, regra: "Parcelas de dívida realizadas no período; só conta quando a planilha cobre o ano anterior inteiro até a mesma data." }} />
          <Kpi titulo="Parcelas programadas na planilha" valor={brl(r.programado)} sub="De hoje até o fim dos lançamentos" />
          <Kpi titulo="Comprometimento da receita" valor={`${(r.comprometimento * 100).toFixed(1)}%`} tom={r.comprometimento > 0.5 ? "ruim" : r.comprometimento > 0.3 ? "atencao" : "bom"} sub={`Dívidas pagas ÷ faturamento recebido (${brl(r.receitaOp)})`} />
          <Kpi titulo="Saldo devedor informado" valor={brl(r.saldoInformado)} sub="Pelo extrato de cada credor" />
        </div>
        <DataTable linhas={r.linhas} colunas={colunas} chave={(x) => x.d.credor} ordemInicial={{ coluna: "proximo", direcao: "asc" }}
          exportar={{ arquivo: "financeiro_endividamento", titulo: "Endividamento por credor" }} tituloDetalhe={(x) => x.d.credor}
          visoes={{ id: "financeiro.endividamento", estado: {}, aplicar: () => {} }}
          acoesLinha={(x) => [{ id: "saldo", rotulo: "Informar saldo", modulo: "financeiro", acao: "editar", onClick: () => setForm({ credor: x.d.credor, empresa: x.d.empresas[0] ?? "NRT", data: f.hoje, saldo: "", parcelas: "", obs: "" }) }]}
          textoVazio="Nenhuma dívida identificada nos lançamentos." />
        <p className="text-xs text-muted-foreground">Credores identificados pela descrição dos lançamentos de CDC, leasing, consórcio, capital de giro, conta garantida e empréstimos. O saldo devedor real vem do extrato do banco; sem ele, só é estimado quando a descrição traz a parcela (ex.: "PC 11/36").</p>
        {form && (
          <Dialog open onOpenChange={(o) => !o && setForm(null)}>
            <DialogContent>
              <DialogHeader><DialogTitle>Saldo devedor — {form.credor}</DialogTitle></DialogHeader>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="emp">Empresa</Label><NativeSelect id="emp" value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"><option value="NRT">NRT</option><option value="LOG">LOG</option></NativeSelect></div>
                <div className="space-y-1"><Label htmlFor="dt">Data do extrato</Label><Input id="dt" type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="sd">Saldo devedor (R$)</Label><Input id="sd" inputMode="decimal" value={form.saldo} onChange={(e) => setForm({ ...form, saldo: e.target.value })} placeholder="1.234.567,89" /></div>
                <div className="space-y-1"><Label htmlFor="pr">Parcelas restantes</Label><Input id="pr" type="number" min={0} value={form.parcelas} onChange={(e) => setForm({ ...form, parcelas: e.target.value })} /></div>
                <div className="space-y-1 sm:col-span-2"><Label htmlFor="ob">Observação</Label><Input id="ob" value={form.obs} onChange={(e) => setForm({ ...form, obs: e.target.value })} /></div>
              </div>
              <DialogFooter><Button onClick={salvar}>Salvar</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </Estado>
  );
}
