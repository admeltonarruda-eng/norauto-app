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
import { DataTable, FilterBar, StatusPill, type Coluna } from "@/components/dados";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { bmsEntreguesDetalhe, bmsEntreguesPorMes, mediaDiasPorMes } from "@/lib/bm-entregues";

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
  const [ate, setAte] = useState(""); const [busca, setBusca] = useState(""); const [sit, setSit] = useState("");
  const q = useQuery({
    queryKey: ["bm-entregues"],
    queryFn: async () => {
      const [m, e, c, h] = await Promise.all([
        supabase.from("measurements").select("id,contract_id,competencia,status,aprovado_gestor_em").eq("status", "aprovado").limit(10000),
        supabase.from("measurement_dispatches").select("measurement_id,status,enviado_em").limit(10000),
        supabase.from("contracts").select("id,contratada,numero_contrato").order("contratada"),
        supabase.from("measurement_status_history").select("measurement_id,to_status,changed_at").eq("to_status", "aprovado").limit(10000),
      ]);
      if (h.error) throw h.error;
      if (m.error) throw m.error; if (e.error) throw e.error; if (c.error) throw c.error;
      return { meds: m.data ?? [], envios: e.data ?? [], contratos: c.data ?? [], hist: h.data ?? [] };
    },
  });
  const linhas = useMemo(() => q.data ? bmsEntreguesPorMes(q.data.meds as any, q.data.envios as any, {
    ...(contrato ? { contrato } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}),
  }) : [], [q.data, contrato, de, ate]);
  const detalhe = useMemo(() => q.data ? bmsEntreguesDetalhe(q.data.meds as any, q.data.hist as any, q.data.envios as any, {
    ...(contrato ? { contrato } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}),
  }) : [], [q.data, contrato, de, ate]);
  const mediaMes = useMemo(() => mediaDiasPorMes(detalhe), [detalhe]);
  const nomeContrato = useMemo(() => new Map((q.data?.contratos ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [q.data]);
  const dataBr = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
  type LB = (typeof detalhe)[number];
  const colunasBm: Coluna<LB>[] = [
    { id: "contrato", titulo: "Contrato", valor: (l) => nomeContrato.get(l.contract_id) ?? "", celula: (l) => nomeContrato.get(l.contract_id) ?? "—" },
    { id: "mes", titulo: "Competência", valor: (l) => l.mes, celula: (l) => l.mes.split("-").reverse().join("/") },
    { id: "aprovado", titulo: "Aprovado em", valor: (l) => l.aprovado_em ?? "", celula: (l) => dataBr(l.aprovado_em) },
    { id: "enviado", titulo: "Enviado ao cliente em", valor: (l) => l.enviado_em ?? "", celula: (l) => l.enviado_em ? dataBr(l.enviado_em) : <span className="text-attention">Não enviado</span> },
    { id: "dias", titulo: "Dias até o envio", numero: true, valor: (l) => l.dias, celula: (l) => (l.dias == null ? "—" : l.dias) },
  ];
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

  type LE = (typeof linhas)[number];
  const vis = linhas.filter((l) => (!busca || nomeMes(l.mes).toLowerCase().includes(busca.toLowerCase())) && (!sit || (sit === "pend" ? l.pendentes > 0 : l.pendentes === 0)));
  const colunas: Coluna<LE>[] = [
    { id: "mes", titulo: "Mês", valor: (l) => l.mes, celula: (l) => <span className="capitalize">{nomeMes(l.mes)}</span> },
    { id: "aprovados", titulo: "Aprovados", numero: true, valor: (l) => l.aprovados, celula: (l) => l.aprovados },
    { id: "entregues", titulo: "Entregues", numero: true, valor: (l) => l.entregues, celula: (l) => l.entregues },
    { id: "pendentes", titulo: "Aprovados sem envio", numero: true, valor: (l) => l.pendentes, celula: (l) => <span className={l.pendentes ? "text-attention" : ""}>{l.pendentes}</span> },
    { id: "situacao", titulo: "Situação", valor: (l) => (l.pendentes ? "Pendente" : "Entregue"), celula: (l) => <StatusPill status={l.pendentes ? "p" : "ok"} mapa={{ p: { rotulo: "Envio pendente", tom: "atencao" }, ok: { rotulo: "Tudo entregue", tom: "sucesso" } }} /> },
    { id: "media", titulo: "Média de dias aprovação → envio", numero: true, valor: (l) => mediaMes.get(l.mes) ?? null, celula: (l) => { const v = mediaMes.get(l.mes); return v == null ? "—" : v.toLocaleString("pt-BR"); } },
    { id: "taxa", titulo: "Taxa de entrega", detalhe: true, valor: (l) => (l.aprovados ? Math.round((l.entregues / l.aprovados) * 100) : null), celula: (l) => (l.aprovados ? `${Math.round((l.entregues / l.aprovados) * 100)}%` : "—") },
  ];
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
          <FilterBar busca={{ value: busca, onChange: setBusca, placeholder: "Buscar mês" }}
            status={{ value: sit, onChange: setSit, rotulo: "Situação", opcoes: [{ value: "", label: "Todos os meses" }, { value: "pend", label: "Com aprovados sem envio" }, { value: "ok", label: "Tudo entregue" }] }}
            ativos={(busca ? 1 : 0) + (sit ? 1 : 0)} onLimpar={() => { setBusca(""); setSit(""); }} />
          <DataTable linhas={vis} colunas={colunas} chave={(l) => l.mes} ordemInicial={{ coluna: "mes", direcao: "desc" }}
            exportar={{ arquivo: "medicoes_bms_entregues", titulo: "BMs entregues ao cliente" }} tituloDetalhe={(l) => nomeMes(l.mes)}
            visoes={{ id: "medicoes.entregues", estado: { contrato, de, ate, busca, sit }, aplicar: (e) => { setContrato((e.contrato as string) ?? ""); setDe((e.de as string) ?? ""); setAte((e.ate as string) ?? ""); setBusca((e.busca as string) ?? ""); setSit((e.sit as string) ?? ""); } }}
            textoVazio="Nenhum mês com esse filtro." />
          <h2 className="pt-2 text-base font-semibold">Registro de cada BM aprovado</h2>
          <DataTable linhas={detalhe} colunas={colunasBm} chave={(l) => l.id} ordemInicial={{ coluna: "mes", direcao: "desc" }}
            exportar={{ arquivo: "medicoes_bms_aprovados_envio", titulo: "BMs aprovados e entregues — datas" }} tituloDetalhe={(l) => `${nomeContrato.get(l.contract_id) ?? ""} · ${l.mes.split("-").reverse().join("/")}`}
            textoVazio="Nenhum BM aprovado com esse filtro." />
        </>
      )}
    </PaginaInterna>
  );
}
