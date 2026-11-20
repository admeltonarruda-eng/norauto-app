import { ColaboradorNome } from "@/components/ColaboradorNome";
import { clicavel } from "@/lib/clicavel";
import { createFileRoute } from "@tanstack/react-router";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { AlertasLista, ContratoFiltro, NivelBadge, agruparAjustes, useAjustes, useEscalas } from "@/components/escala/shared";
import { gerarDias, gerarMes, nivelMaximo, resumir, somarDias, validar } from "@/lib/escala";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/escalas/anual")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Visão anual das escalas | Norauto" },
      { name: "description", content: "Dias trabalhados, folgas, domingos de folga e horas por motorista em cada mês do ano." },
      { property: "og:title", content: "Visão anual das escalas | Norauto" },
      { property: "og:description", content: "Planejamento anual de escalas por contrato." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function Page() {
  const [ano, setAno] = useState(Number(hojeIso().slice(0, 4)));
  const [contrato, setContrato] = useState("todos");
  const [aberta, setAberta] = useState<string | null>(null);
  const escalas = useEscalas();
  const contratos = useContratos();
  const ajustes = useAjustes(`${ano - 1}-12-25`, `${ano}-12-31`);
  const porEscala = useMemo(() => agruparAjustes(ajustes.data), [ajustes.data]);
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);

  const linhas = useMemo(() => (escalas.data ?? [])
    .filter((e) => e.ativo && (contrato === "todos" || e.contract_id === contrato))
    .map((e) => {
      const aj = porEscala.get(e.id) ?? [];
      const meses = MESES.map((_, i) => resumir(gerarMes(e, ano, i + 1, aj), e.horarios));
      const anoDias = gerarDias(e, `${ano}-01-01`, `${ano}-12-31`, aj);
      const total = resumir(anoDias, e.horarios);
      const al = validar(e, gerarDias(e, somarDias(`${ano}-01-01`, -7), `${ano}-12-31`, aj));
      return { e, meses, total, al };
    })
    .sort((a, b) => (nomeContrato.get(a.e.contract_id) ?? "").localeCompare(nomeContrato.get(b.e.contract_id) ?? "") || a.e.motorista.localeCompare(b.e.motorista)),
  [escalas.data, porEscala, contrato, ano, nomeContrato]);

  if (escalas.error) return <QueryErrorCard error={escalas.error} onRetry={() => escalas.refetch()} />;
  const totalHoras = linhas.reduce((t, l) => t + l.total.horas, 0);
  let grupo = "";

  return (
    <Card className="p-4 print:border-0 print:p-0 print:shadow-none">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="outline" size="icon" aria-label="Ano anterior" onClick={() => setAno(ano - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="w-16 text-center font-semibold">{ano}</span>
        <Button variant="outline" size="icon" aria-label="Próximo ano" onClick={() => setAno(ano + 1)}><ChevronRight className="h-4 w-4" /></Button>
        <ContratoFiltro value={contrato} onChange={setContrato} />
        <span className="text-sm text-muted-foreground">{linhas.length} escala(s) · {Math.round(totalHoras).toLocaleString("pt-BR")} h no ano</span>
        <Button variant="outline" className="ml-auto" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
      </div>
      {(() => {
        const c = (contratos.data ?? []).find((x) => x.id === contrato);
        return (
          <ReportLogosHeader
            sempreVisivel
            cnpj={c?.cnpj}
            nome={c?.contratada}
            titulo={`Escalas ${ano}`}
            subtitulo={contrato !== "todos" ? nomeContrato.get(contrato) : "Todos os contratos"}
          />
        );
      })()}
      <p className="mb-2 text-xs text-muted-foreground">Cada mês mostra dias trabalhados / folgas. Clique no motorista para ver a checagem legal do ano.</p>
      {!linhas.length ? <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhuma escala ativa.</div> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="min-w-48 p-1 text-left">Motorista</th>
                {MESES.map((m) => <th key={m} className="p-1 text-center">{m}</th>)}
                <th className="p-1">Trab.</th><th className="p-1">Folgas</th><th className="p-1" title="Domingos de folga">Dom. folga</th><th className="p-1">Horas</th><th className="p-1 print:hidden">Lei</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map(({ e, meses, total, al }) => {
                const novo = e.contract_id !== grupo;
                grupo = e.contract_id;
                const sev = al.filter((a) => a.nivel !== "info");
                return [
                  novo && <tr key={`g-${e.contract_id}`}><td colSpan={18} className="border-t-2 border-border bg-secondary p-1 font-semibold">{nomeContrato.get(e.contract_id)}</td></tr>,
                  <tr key={e.id} className="cursor-pointer border-t border-border hover:bg-muted/50" {...clicavel(() => setAberta(aberta === e.id ? null : e.id))} aria-expanded={aberta === e.id}>
                    <td className="p-1"><div className="font-medium"><ColaboradorNome nome={e.motorista} /></div><div className="text-3xs text-muted-foreground">{e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase()}</div></td>
                    {meses.map((m, i) => <td key={i} className="p-1 text-center">{m.trabalhados || m.folgas ? <><b>{m.trabalhados}</b>/<span className="text-muted-foreground">{m.folgas}</span></> : "—"}</td>)}
                    <td className="p-1 text-center font-semibold">{total.trabalhados}</td>
                    <td className="p-1 text-center">{total.folgas}</td>
                    <td className="p-1 text-center">{total.domingosFolga}</td>
                    <td className="p-1 text-center">{total.horas ? Math.round(total.horas) : "—"}</td>
                    <td className="p-1 print:hidden"><NivelBadge nivel={nivelMaximo(sev)} n={sev.length} /></td>
                  </tr>,
                  aberta === e.id && <tr key={`a-${e.id}`}><td colSpan={18} className="bg-muted/30 p-3"><AlertasLista alertas={al} /></td></tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
