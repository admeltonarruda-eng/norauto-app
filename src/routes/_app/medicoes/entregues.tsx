import { janelaAnterior } from "@/lib/comparacao";
import { KpiCard } from "@/components/dados/KpiCard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { PackageCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { bmsEntreguesPorMes } from "@/lib/bm-entregues";

export const Route = createFileRoute("/_app/medicoes/entregues")({
  component: Page,
  head: () => ({
    meta: [
      { title: "BMs entregues ao cliente | Norauto" },
      { name: "description", content: "Boletins de medição aprovados e entregues ao cliente a cada mês, por contrato e período." },
      { property: "og:title", content: "BMs entregues ao cliente | Norauto" },
      { property: "og:description", content: "Métrica mensal de boletins aprovados e entregues ao cliente." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const nomeMes = (iso: string) => new Date(`${iso}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

function Page() {
  const [contrato, setContrato] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const q = useQuery({
    queryKey: ["bm-entregues"],
    queryFn: async () => {
      const [m, e, c] = await Promise.all([
        supabase.from("measurements").select("id,contract_id,competencia,status").eq("status", "aprovado").limit(10000),
        supabase.from("measurement_dispatches").select("measurement_id,status,enviado_em").limit(10000),
        supabase.from("contracts").select("id,contratada,numero_contrato").order("contratada"),
      ]);
      if (m.error) throw m.error; if (e.error) throw e.error; if (c.error) throw c.error;
      return { meds: m.data ?? [], envios: e.data ?? [], contratos: c.data ?? [] };
    },
  });
  const linhas = useMemo(() => q.data ? bmsEntreguesPorMes(q.data.meds as any, q.data.envios as any, {
    ...(contrato ? { contrato } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}),
  }) : [], [q.data, contrato, de, ate]);
  const tot = linhas.reduce((s, l) => ({ a: s.a + l.aprovados, e: s.e + l.entregues }), { a: 0, e: 0 });
  // Período anterior de mesma duração, só quando há período escolhido (consulta já carregada; valor atual inalterado).
  const anterior = useMemo(() => {
    if (!q.data || !de) return null;
    const fim = ate || linhas.map((l) => l.mes).sort().at(-1); if (!fim) return null;
    const j = janelaAnterior(de, fim); if (!j) return null; const pDe = j.de, pAte = j.ate;
    const ls = bmsEntreguesPorMes(q.data.meds as any, q.data.envios as any, { ...(contrato ? { contrato } : {}), de: pDe, ate: pAte });
    const t = ls.reduce((s, l) => ({ a: s.a + l.aprovados, e: s.e + l.entregues }), { a: 0, e: 0 });
    return t.a || t.e ? { ...t, rotulo: `vs ${pDe.split("-").reverse().join("/")} a ${pAte.split("-").reverse().join("/")}` } : null;
  }, [q.data, contrato, de, ate, linhas]);
  const taxa = tot.a ? Math.round((tot.e / tot.a) * 100) : null;
  const taxaAnt = anterior?.a ? Math.round((anterior.e / anterior.a) * 100) : null;
  const periodoTxt = de || ate ? `${de ? de.split("-").reverse().join("/") : "início"} a ${ate ? ate.split("-").reverse().join("/") : "hoje"}` : "Todo o histórico";
  const fonteTxt = "Medições aprovadas e envios de e-mail";

  return (
    <PaginaInterna titulo="BMs entregues ao cliente" icone={PackageCheck}
      descricao="Boletins aprovados por mês de competência e quantos já foram enviados ao cliente por e-mail.">
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div><Label htmlFor="f-contrato">Contrato</Label>
          <NativeSelect id="f-contrato" value={contrato} onChange={(ev) => setContrato(ev.target.value)}>
            <option value="">Todos os contratos</option>
            {q.data?.contratos.map((c) => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</option>)}
          </NativeSelect></div>
        <div><Label htmlFor="f-de">De (competência)</Label><Input id="f-de" type="month" value={de} onChange={(ev) => setDe(ev.target.value)} /></div>
        <div><Label htmlFor="f-ate">Até (competência)</Label><Input id="f-ate" type="month" value={ate} onChange={(ev) => setAte(ev.target.value)} /></div>
      </Card>
      {q.error && <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />}
      {q.isLoading ? <Carregando /> : !linhas.length ? <EstadoVazio texto="Nenhum BM aprovado no período escolhido." /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard titulo="Aprovados" valor={tot.a.toLocaleString("pt-BR")} unidade="BMs" periodo={periodoTxt} fonte={fonteTxt}
              variacao={anterior ? { valor: tot.a - anterior.a, rotulo: anterior.rotulo, melhorQuando: "maior" } : undefined} />
            <KpiCard titulo="Entregues ao cliente" valor={tot.e.toLocaleString("pt-BR")} unidade="BMs" periodo={periodoTxt} fonte={fonteTxt}
              variacao={anterior ? { valor: tot.e - anterior.e, rotulo: anterior.rotulo, melhorQuando: "maior" } : undefined} />
            <KpiCard titulo="Taxa de entrega" valor={taxa == null ? "—" : `${taxa}%`} periodo={periodoTxt} fonte={fonteTxt}
              variacao={taxa != null && taxaAnt != null ? { valor: taxa - taxaAnt, texto: `${taxa - taxaAnt > 0 ? "+" : ""}${taxa - taxaAnt} p.p.`, rotulo: anterior!.rotulo, melhorQuando: "maior" } : undefined} />
          </div>
          <Card className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead>Aprovados</TableHead><TableHead>Entregues</TableHead><TableHead>Aprovados sem envio</TableHead></TableRow></TableHeader>
              <TableBody>{linhas.map((l) => (
                <TableRow key={l.mes}><TableCell className="capitalize">{nomeMes(l.mes)}</TableCell><TableCell>{l.aprovados}</TableCell><TableCell>{l.entregues}</TableCell><TableCell className={l.pendentes ? "text-attention" : ""}>{l.pendentes}</TableCell></TableRow>
              ))}</TableBody>
            </Table>
          </Card>
        </>
      )}
    </PaginaInterna>
  );
}
