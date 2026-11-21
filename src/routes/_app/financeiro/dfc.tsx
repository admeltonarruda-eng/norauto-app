import { createFileRoute } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, brlK, mesBr, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, valorCls } from "@/components/financeiro/ui";
import { dfc, entreEmpresas, realizado, resumoMensal } from "@/lib/fluxo-caixa";
import { CaixaAtividades } from "@/components/financeiro/CaixaAtividades";

export const Route = createFileRoute("/_app/financeiro/dfc")({
  component: Dfc,
  head: () => ({
    meta: [
      { title: "DFC mensal por plano de contas | Norauto" },
      { name: "description", content: "Demonstrativo do fluxo de caixa por conta e mês, montado sozinho a partir dos lançamentos — realizado, previsto ou tudo." },
      { property: "og:title", content: "DFC mensal por plano de contas | Norauto" },
      { property: "og:description", content: "Fluxo de caixa por conta do plano e por mês, sem somar à mão." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Visao = "tudo" | "realizado" | "previsto";

function Dfc() {
  const f = useFinanceiro();
  const [nivel, setNivel] = useState(3);
  const [visao, setVisao] = useState<Visao>("tudo");
  const [semEntre, setSemEntre] = useState(true);
  const r = useMemo(() => {
    const filtro = (l: Parameters<typeof realizado>[0] & { empresa: string; descricao: string | null; finalidade_norm: string }) =>
      (visao === "tudo" || (visao === "realizado") === realizado(l, f.hoje)) && !(f.empresa === "TODAS" && semEntre && entreEmpresas(l));
    const d = dfc(f.lancs, f.classificar, filtro as never);
    const res = resumoMensal(f.lancs, f.saldoInicial, f.hoje);
    return { ...d, saldos: new Map(res.map((m) => [m.competencia, m])) };
  }, [f.lancs, f.classificar, f.hoje, f.saldoInicial, f.empresa, visao, semEntre]);
  const linhas = r.linhas.filter((l) => l.nivel <= nivel);
  const resultado = (m: string) => r.linhas.filter((l) => l.nivel === 1).reduce((a, l) => a + (l.valores[m] ?? 0), 0) + (r.semConta[m] ?? 0);
  return (
    <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}>
      <div className="space-y-3">
        <CaixaAtividades financeiro={f} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1">Detalhe
            <NativeSelect value={nivel} onChange={(e) => setNivel(Number(e.target.value))} className="h-8 rounded-md border border-input bg-background px-2 text-sm">
              <option value={1}>Seções</option><option value={2}>Grupos</option><option value={3}>Subgrupos</option><option value={4}>Contas</option>
            </NativeSelect>
          </label>
          <div className="inline-flex gap-1">
            {([["tudo", "Realizado + previsto"], ["realizado", "Só realizado"], ["previsto", "Só previsto"]] as const).map(([k, l]) => (
              <button aria-pressed={visao === k} key={k} onClick={() => setVisao(k)} className={`rounded-md border px-2.5 py-1 text-xs ${visao === k ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{l}</button>
            ))}
          </div>
          {f.empresa === "TODAS" && <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={semEntre} onChange={(e) => setSemEntre(e.target.checked)} /> Tirar movimentos entre NRT e LOG</label>}
          <span className="text-xs text-muted-foreground">Entradas positivas, saídas negativas. Montado sozinho pela classificação — nada é somado à mão.</span>
        </div>
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow><TableHead className="sticky left-0 z-10 min-w-[16rem] bg-card">Conta</TableHead>{r.meses.map((m) => <TableHead key={m} className="text-right">{mesBr(m)}</TableHead>)}<TableHead className="text-right">Total</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((l) => (
                <TableRow key={l.codigo} className={l.nivel === 1 ? "bg-muted/50 font-semibold" : l.nivel === 2 ? "font-medium" : ""}>
                  <TableCell className="sticky left-0 z-10 bg-card text-xs" style={{ paddingLeft: `${0.5 + (l.nivel - 1) * 0.9}rem` }}>{l.codigo} {l.nome}</TableCell>
                  {r.meses.map((m) => <TableCell key={m} className={`whitespace-nowrap text-right text-xs tabular-nums ${valorCls(l.valores[m] ?? 0)}`} title={brl(l.valores[m] ?? 0)}>{l.valores[m] ? brlK(l.valores[m]) : "—"}</TableCell>)}
                  <TableCell className={`whitespace-nowrap text-right text-xs font-medium tabular-nums ${valorCls(l.total)}`} title={brl(l.total)}>{brlK(l.total)}</TableCell>
                </TableRow>
              ))}
              {Object.values(r.semConta).some((v) => v) && (
                <TableRow><TableCell className="sticky left-0 z-10 bg-card text-xs text-destructive">Sem classificação</TableCell>{r.meses.map((m) => <TableCell key={m} className="text-right text-xs tabular-nums text-destructive">{r.semConta[m] ? brlK(r.semConta[m]) : "—"}</TableCell>)}<TableCell className="text-right text-xs text-destructive">{brlK(Object.values(r.semConta).reduce((a, b) => a + b, 0))}</TableCell></TableRow>
              )}
              <TableRow className="border-t-2 font-semibold">
                <TableCell className="sticky left-0 z-10 bg-card text-xs">Resultado do mês</TableCell>
                {r.meses.map((m) => <TableCell key={m} className={`text-right text-xs tabular-nums ${valorCls(resultado(m))}`}>{brlK(resultado(m))}</TableCell>)}
                <TableCell />
              </TableRow>
              {visao === "tudo" && (
                <TableRow className="font-semibold">
                  <TableCell className="sticky left-0 z-10 bg-card text-xs">Saldo final</TableCell>
                  {r.meses.map((m) => { const v = r.saldos.get(m)?.saldoFinal ?? 0; return <TableCell key={m} className={`text-right text-xs tabular-nums ${valorCls(v)}`} title={brl(v)}>{brlK(v)}</TableCell>; })}
                  <TableCell />
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
    </Estado>
  );
}
