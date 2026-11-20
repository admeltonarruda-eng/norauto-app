import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable, FilterBar, StatusPill, type Coluna, type TomStatus } from "@/components/dados";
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
  const [busca, setBusca] = useState(""); const [faixa, setFaixa] = useState("todas");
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
  const vis = r.futuros.filter((l) => (!q || normTexto(`${l.descricao} ${l.finalidade}`).includes(q)) && (faixa === "todas" || faixaAgenda(l.data, f.hoje) === faixa));
  const TOM_FAIXA: Record<FaixaAgenda, TomStatus> = { vencido: "perigo", hoje: "atencao", "7d": "andamento", "30d": "info", depois: "neutro" };
  const MAPA = Object.fromEntries((Object.keys(FAIXA) as FaixaAgenda[]).map((k) => [k, { rotulo: FAIXA[k], tom: TOM_FAIXA[k] }])) as Record<FaixaAgenda, { rotulo: string; tom: TomStatus }>;
  const colunas: Coluna<Lanc>[] = [
    { id: "data", titulo: "Data", valor: (l) => l.data, celula: (l) => <span className="text-xs">{dataBr(l.data)}</span> },
    { id: "nome", titulo: tipo === "saida" ? "Fornecedor" : "Cliente", valor: (l) => l.descricao ?? "", celula: (l) => <span className="text-xs">{f.empresa === "TODAS" && <Badge variant="secondary" className="mr-1 text-3xs">{l.empresa}</Badge>}{l.descricao ?? "—"}</span> },
    { id: "conta", titulo: "Conta", valor: (l) => nomeConta(f.classificar(l).conta), celula: (l) => <span className="text-xs text-muted-foreground">{nomeConta(f.classificar(l).conta)}</span> },
    { id: "prazo", titulo: "Prazo", valor: (l) => l.data, celula: (l) => <StatusPill status={faixaAgenda(l.data, f.hoje)} mapa={MAPA} /> },
    { id: "valor", titulo: "Valor", numero: true, valor: (l) => l.valor, celula: (l) => brl(l.valor) },
    { id: "saldo", titulo: "Saldo previsto ao fim do dia", numero: true, valor: (l) => r.diario.get(l.data) ?? 0, celula: (l) => <span className={valorCls(r.diario.get(l.data) ?? 0)}>{brl(r.diario.get(l.data) ?? 0)}</span> },
  ];
  const total = r.futuros.reduce((a, l) => a + l.valor, 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi titulo={tipo === "saida" ? "Total a pagar lançado" : "Total a receber lançado"} valor={brl(total)} sub={`${r.futuros.length} compromisso(s) a partir de hoje`} />
        {(["hoje", "7d", "30d", "depois"] as FaixaAgenda[]).map((k) => <Kpi key={k} titulo={FAIXA[k]} valor={brl(r.faixas[k])} tom={k === "hoje" && r.faixas[k] ? "atencao" : undefined} />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-2 lg:col-span-2">
          <FilterBar busca={{ value: busca, onChange: setBusca, placeholder: tipo === "saida" ? "Buscar fornecedor ou finalidade" : "Buscar cliente" }}
            status={{ value: faixa, onChange: setFaixa, rotulo: "Prazo", opcoes: [{ value: "todas", label: "Todos os prazos" }, ...(["hoje", "7d", "30d", "depois"] as FaixaAgenda[]).map((k) => ({ value: k, label: FAIXA[k] }))] }}
            ativos={(busca ? 1 : 0) + (faixa !== "todas" ? 1 : 0)} onLimpar={() => { setBusca(""); setFaixa("todas"); }} />
          <DataTable linhas={vis} colunas={colunas} chave={(l) => `${l.empresa}${l.origem_id}`} exportar={{ arquivo: `financeiro_agenda_${tipo === "saida" ? "pagar" : "receber"}`, titulo: tipo === "saida" ? "Agenda a pagar" : "Agenda a receber" }}
            visoes={{ id: `financeiro.agenda.${tipo}`, estado: { busca, faixa }, aplicar: (e) => { setBusca((e.busca as string) ?? ""); setFaixa((e.faixa as string) ?? "todas"); } }}
            textoVazio="Nenhum compromisso lançado a partir de hoje." />
        </div>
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
