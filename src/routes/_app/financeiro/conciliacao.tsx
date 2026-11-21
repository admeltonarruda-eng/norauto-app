import { createFileRoute } from "@tanstack/react-router";
import { ExperienciaFinanceiro } from "@/components/financeiro/DemonstracaoFinanceiro";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, FilterBar, StatusPill, type Coluna } from "@/components/dados";
import { brl, dataBr, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, Kpi, valorCls } from "@/components/financeiro/ui";
import { bancoDoLancamento, bancoPadrao, conciliar, saldoDiario } from "@/lib/fluxo-caixa";
import { numero } from "@/lib/abastecimento-planilha";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/financeiro/conciliacao")({
  component: Conciliacao,
  head: () => ({
    meta: [
      { title: "Conciliação bancária | Norauto" },
      { name: "description", content: "Saldo dos extratos de cada banco somado e comparado com o saldo calculado do fluxo de caixa na mesma data." },
      { property: "og:title", content: "Conciliação bancária | Norauto" },
      { property: "og:description", content: "Extrato dos bancos × saldo do fluxo de caixa, com a diferença a investigar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Conciliacao() {
  return <ExperienciaFinanceiro tela="conciliacao"><ConciliacaoReal /></ExperienciaFinanceiro>;
}

function ConciliacaoReal() {
  const f = useFinanceiro();
  const qc = useQueryClient();
  const { pode } = usePermissoes();
  const [data, setData] = useState(f.hoje);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [novoBanco, setNovoBanco] = useState("");
  const [situacao, setSituacao] = useState("todas"); const [pde, setPde] = useState(""); const [pate, setPate] = useState("");
  const empresa = f.empresa === "TODAS" ? null : f.empresa;
  const ext = useQuery({ queryKey: ["fin-saldos-banco"], queryFn: async () => { const { data, error } = await supabase.from("fin_saldos_banco").select("*").order("data", { ascending: false }); if (error) throw error; return data ?? []; } });
  const extratos = (ext.data ?? []).filter((e) => !empresa || e.empresa === empresa);
  const bancos = useMemo(() => {
    const s = new Set<string>();
    f.saldosIniciais.filter((b) => !empresa || b.empresa === empresa).forEach((b) => s.add(bancoPadrao(b.banco)));
    extratos.forEach((e) => s.add(e.banco));
    return [...s].sort();
  }, [f.saldosIniciais, extratos, empresa]);
  const r = useMemo(() => {
    const diario = saldoDiario(f.lancs, f.saldoInicial);
    const linhas = conciliar(diario, f.saldoInicial, extratos.map((e) => ({ banco: e.banco, data: e.data, saldo_extrato: Number(e.saldo_extrato) })));
    // Movimento por banco identificado na descrição (só informativo: muitas linhas não citam o banco).
    const porBanco = new Map<string, number>();
    let semBanco = 0;
    for (const l of f.lancs) {
      if (l.data > f.hoje) continue;
      const b = bancoDoLancamento(l.descricao);
      if (!b) { semBanco += l.tipo === "entrada" ? l.valor : -l.valor; continue; }
      porBanco.set(b, (porBanco.get(b) ?? 0) + (l.tipo === "entrada" ? l.valor : -l.valor));
    }
    return { linhas, porBanco, semBanco };
  }, [f.lancs, f.saldoInicial, f.hoje, extratos]);

  const salvar = async () => {
    if (!empresa) { toast.error("Escolha NRT ou LOG no topo para informar extratos."); return; }
    const rows = Object.entries(valores).map(([banco, v]) => ({ banco, v: numero(v) })).filter((x) => x.v != null).map((x) => ({ empresa, banco: x.banco, data, saldo_extrato: x.v! }));
    if (!rows.length) { toast.error("Informe ao menos um saldo."); return; }
    const { error } = await supabase.from("fin_saldos_banco").upsert(rows, { onConflict: "empresa,banco,data" });
    if (error) { toast.error(error.message); return; }
    toast.success(`${rows.length} saldo(s) de extrato registrado(s).`);
    setValores({});
    qc.invalidateQueries({ queryKey: ["fin-saldos-banco"] });
  };
  const apagar = async (id: string) => {
    const { error } = await supabase.from("fin_saldos_banco").delete().eq("id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["fin-saldos-banco"] });
  };
  const ult = r.linhas[0];
  const linhasVis = r.linhas.filter((l) => (situacao === "todas" || (situacao === "confere") === l.confere) && (!pde || l.data >= pde) && (!pate || l.data <= pate));
  type LC = (typeof r.linhas)[number];
  const colunasConc: Coluna<LC>[] = [
    { id: "data", titulo: "Data", valor: (l) => l.data, celula: (l) => <span className="text-xs">{dataBr(l.data)}<div className="text-2xs text-muted-foreground">{extratos.filter((e) => e.data === l.data).map((e) => `${e.banco} ${brl(Number(e.saldo_extrato))}`).join(" · ")}</div></span> },
    { id: "extrato", titulo: "Soma dos extratos", numero: true, valor: (l) => l.extrato, celula: (l) => brl(l.extrato) },
    { id: "calculado", titulo: "Saldo do fluxo", numero: true, valor: (l) => l.calculado, celula: (l) => brl(l.calculado) },
    { id: "diferenca", titulo: "Diferença", numero: true, valor: (l) => l.diferenca, celula: (l) => <span className={`font-semibold ${valorCls(l.confere ? 0 : -1)}`}>{brl(l.diferenca)}</span> },
    { id: "status", titulo: "Status", valor: (l) => (l.confere ? "Confere" : "Investigar"), celula: (l) => <StatusPill status={l.confere ? "ok" : "inv"} mapa={{ ok: { rotulo: "Confere", tom: "sucesso" }, inv: { rotulo: "Investigar", tom: "perigo" } }} /> },
  ];
  return (
    <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi titulo="Última conciliação" valor={ult ? dataBr(ult.data) : "nenhuma"} sub={ult ? `${ult.bancos} banco(s) informados` : "Informe os saldos dos extratos abaixo"} />
          <Kpi titulo="Diferença na última data" valor={ult ? brl(ult.diferenca) : "—"} periodo={ult ? dataBr(ult.data) : undefined} fonte="Extratos informados × fluxo" comparacao={{ atual: ult ? Math.abs(ult.diferenca) : null, anterior: r.linhas[1] ? Math.abs(r.linhas[1].diferenca) : null, rotulo: `diferença vs ${r.linhas[1] ? dataBr(r.linhas[1].data) : "anterior"}`, formato: brl, melhorQuando: "menor", periodoAtual: ult ? dataBr(ult.data) : undefined, periodoAnterior: r.linhas[1] ? dataBr(r.linhas[1].data) : "conciliação anterior", regra: "Diferença absoluta entre extratos informados e saldo do fluxo na data. Sem conciliação anterior, não há base." }} tom={ult ? (ult.confere ? "bom" : "ruim") : undefined} sub="Extratos − saldo calculado do fluxo" />
          <Kpi titulo="Datas conciliadas sem diferença" valor={`${r.linhas.filter((l) => l.confere).length} de ${r.linhas.length}`} />
        </div>
        {pode("financeiro", "editar") && (
          <Card className="space-y-3 p-3">
            <p className="text-sm font-semibold">Informar saldos dos extratos {empresa ? `— ${empresa}` : "(escolha NRT ou LOG no topo)"}</p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1"><Label htmlFor="dt">Data</Label><Input id="dt" type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-9 w-40" /></div>
              {bancos.map((b) => (
                <div key={b} className="space-y-1"><Label htmlFor={`b-${b}`}>{b}</Label><Input id={`b-${b}`} inputMode="decimal" value={valores[b] ?? ""} onChange={(e) => setValores((v) => ({ ...v, [b]: e.target.value }))} placeholder="0,00" className="h-9 w-36" /></div>
              ))}
              <div className="space-y-1"><Label htmlFor="nb">Outro banco</Label><div className="flex gap-1"><Input id="nb" value={novoBanco} onChange={(e) => setNovoBanco(e.target.value.toUpperCase())} className="h-9 w-32" /><Button variant="outline" size="sm" className="h-9" onClick={() => { if (novoBanco) { setValores((v) => ({ ...v, [novoBanco]: "" })); setNovoBanco(""); } }}>Incluir</Button></div></div>
              {Object.keys(valores).filter((b) => !bancos.includes(b)).map((b) => (
                <div key={b} className="space-y-1"><Label htmlFor={`b-${b}`}>{b}</Label><Input id={`b-${b}`} inputMode="decimal" value={valores[b]} onChange={(e) => setValores((v) => ({ ...v, [b]: e.target.value }))} className="h-9 w-36" /></div>
              ))}
              <Button onClick={salvar} disabled={!empresa}>Salvar extratos</Button>
            </div>
          </Card>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <FilterBar status={{ value: situacao, onChange: setSituacao, opcoes: [{ value: "todas", label: "Todas as datas" }, { value: "investigar", label: "Investigar" }, { value: "confere", label: "Confere" }] }}
              periodo={{ de: pde, ate: pate, onChange: (d, a) => { setPde(d); setPate(a); } }}
              ativos={(situacao !== "todas" ? 1 : 0) + (pde || pate ? 1 : 0)} onLimpar={() => { setSituacao("todas"); setPde(""); setPate(""); }} />
            <DataTable className="mt-2" linhas={linhasVis} colunas={colunasConc} chave={(l) => l.data} exportar={{ arquivo: "financeiro_conciliacao", titulo: "Conciliação bancária" }}
              visoes={{ id: "financeiro.conciliacao", estado: { situacao, pde, pate }, aplicar: (e) => { setSituacao((e.situacao as string) ?? "todas"); setPde((e.pde as string) ?? ""); setPate((e.pate as string) ?? ""); } }}
              tituloDetalhe={(l) => `Conciliação de ${dataBr(l.data)}`} textoVazio="Nenhum extrato informado ainda." />
          </div>
          <Card className="space-y-2 p-3 text-xs">
            <p className="text-sm font-semibold">Saldos iniciais do ano (planilha)</p>
            {f.saldosIniciais.filter((b) => !empresa || b.empresa === empresa).map((b) => <div key={`${b.empresa}${b.banco}`} className="flex justify-between"><span>{b.empresa} · {b.banco}</span><span className={`tabular-nums ${valorCls(Number(b.saldo))}`}>{brl(Number(b.saldo))}</span></div>)}
            <p className="pt-2 text-sm font-semibold">Movimento até hoje por banco citado</p>
            {[...r.porBanco.entries()].map(([b, v]) => <div key={b} className="flex justify-between"><span>{b}</span><span className={`tabular-nums ${valorCls(v)}`}>{brl(v)}</span></div>)}
            <div className="flex justify-between text-muted-foreground"><span>Sem banco na descrição</span><span className="tabular-nums">{brl(r.semBanco)}</span></div>
            <p className="text-muted-foreground">A conciliação usa o total da empresa. Para conciliar banco a banco, a descrição precisa terminar com o banco (ex.: "-ITAÚ").</p>
            {pode("financeiro", "excluir") && extratos.length > 0 && (
              <details className="pt-2"><summary className="cursor-pointer">Excluir extrato informado</summary>
                <ul className="mt-1 space-y-1">{extratos.slice(0, 30).map((e) => <li key={e.id} className="flex items-center justify-between gap-2"><span>{dataBr(e.data)} · {e.empresa} · {e.banco} · {brl(Number(e.saldo_extrato))}</span><button aria-label="Apagar" onClick={() => apagar(e.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></button></li>)}</ul>
              </details>
            )}
          </Card>
        </div>
      </div>
    </Estado>
  );
}
