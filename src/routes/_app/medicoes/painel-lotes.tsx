import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, Loader2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { DocumentoLoteDialog } from "@/components/medicoes/DocumentoLoteDialog";
import { exportarDados, type FormatoExport } from "@/lib/exportar-dados";
import { ChartScroller } from "@/components/ChartScroller";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { buscarTodas } from "@/lib/buscar-todas";
import { divergenciasDoPeriodo, evolucaoLotes, type Agrupamento, type EventoLoteRow } from "@/lib/evolucao-lotes";

export const Route = createFileRoute("/_app/medicoes/painel-lotes")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Evolução da importação em lote | Norauto" },
      { name: "description", content: "Lotes de BMs enviados, documentos identificados, divergências e medições arquivadas ou lançadas ao longo do tempo." },
      { property: "og:title", content: "Evolução da importação em lote | Norauto" },
      { property: "og:description", content: "Acompanhamento mensal ou semanal da importação de BMs em lote." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const SERIES = [
  { k: "lotes", nome: "Lotes enviados", cor: "var(--color-chart-1)" },
  { k: "documentos", nome: "Documentos identificados", cor: "var(--color-chart-2)" },
  { k: "divergencias", nome: "Divergências", cor: "var(--color-chart-4)" },
  { k: "arquivadas", nome: "Medições arquivadas", cor: "var(--color-chart-3)" },
  { k: "lancadas", nome: "Medições lançadas", cor: "var(--color-chart-5)" },
] as const;

const rotulo = (p: string, por: Agrupamento) => por === "mes"
  ? new Date(`${p}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" })
  : `sem. ${new Date(`${p}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`;

function Page() {
  const [por, setPor] = useState<Agrupamento>("mes");
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const q = useQuery({
    queryKey: ["bm-lote-evolucao"],
    queryFn: () => buscarTodas<EventoLoteRow & { arquivo_nome: string }>((a, b) => supabase.from("bm_lote_eventos")
      .select("created_at,lote_id,arquivo_nome,arquivo_sha256,acao,measurement_id,divergencias").order("created_at").order("id").range(a, b) as never),
  });
  const [aberto, setAberto] = useState<string | null>(null);
  const [doc, setDoc] = useState<{ nome: string; sha: string } | null>(null);
  const evs = useMemo(() => (q.data ?? []).filter((e) => (!de || e.created_at.slice(0, 10) >= de) && (!ate || e.created_at.slice(0, 10) <= ate)), [q.data, de, ate]);
  const detalhe = useMemo(() => (aberto ? divergenciasDoPeriodo(evs, aberto, por) : []), [evs, aberto, por]);
  const [exportando, setExportando] = useState<FormatoExport | null>(null);
  const exportar = async (formato: FormatoExport) => {
    if (!aberto) return;
    setExportando(formato);
    const linhas = detalhe.flatMap((l, i) => l.divergencias.map((d) => ({
      lote: `Lote ${detalhe.length - i}`, enviado: l.inicio, severidade: d.severidade === "critica" ? "Crítica" : "Alerta",
      mensagem: d.mensagem, qtd: d.arquivos.length, documentos: d.arquivos.map((a) => a.nome).join(", "),
    })));
    try {
      await exportarDados({
        formato, modulo: "Medições", assunto: "Divergências da importação em lote", periodo: rotulo(aberto, por),
        filtros: [`Agrupado por ${por === "mes" ? "mês" : "semana"}`, ...(de ? [`De ${de.split("-").reverse().join("/")}`] : []), ...(ate ? [`Até ${ate.split("-").reverse().join("/")}`] : [])],
        linhas, colunas: [
          { titulo: "Lote", chave: "lote" }, { titulo: "Enviado em", chave: "enviado", tipo: "datahora" }, { titulo: "Severidade", chave: "severidade" },
          { titulo: "Divergência", chave: "mensagem" }, { titulo: "Qtd. documentos", chave: "qtd", tipo: "numero" }, { titulo: "Documentos", chave: "documentos" },
        ],
      });
      window.__lovableEvents?.track?.("project.bm_divergencias_exportadas", { formato, linhas: linhas.length });
    } catch (e) { console.error(e); toast.error("Não foi possível gerar o arquivo."); }
    finally { setExportando(null); }
  };
  const pontos = useMemo(() => {
    return evolucaoLotes(evs, por).map((p) => ({ ...p, rotulo: rotulo(p.periodo, por) }));
  }, [evs, por]);
  const tot = pontos.reduce((s, p) => ({ lotes: s.lotes + p.lotes, documentos: s.documentos + p.documentos, divergencias: s.divergencias + p.divergencias, arquivadas: s.arquivadas + p.arquivadas, lancadas: s.lancadas + p.lancadas }),
    { lotes: 0, documentos: 0, divergencias: 0, arquivadas: 0, lancadas: 0 });

  return (
    <PaginaInterna icone={TrendingUp} titulo="Evolução da importação em lote"
      descricao={<>Números do histórico por arquivo da <Link to="/medicoes/importar-lote" className="underline">importação em lote</Link>. Uma medição conta uma vez por período, mesmo com vários documentos.</>}>
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="space-y-1"><Label htmlFor="por">Agrupar por</Label>
          <NativeSelect id="por" value={por} onChange={(e) => setPor(e.target.value as Agrupamento)}><option value="mes">Mês</option><option value="semana">Semana</option></NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="de">De</Label><Input id="de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="ate">Até</Label><Input id="ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
      </Card>
      {q.isError ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Carregando /> : !pontos.length ? (
        <EstadoVazio texto="Sem registros no período." dica="Os números aparecem assim que alguém usar a importação em lote." />
      ) : (<>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {SERIES.map((s) => (
            <Card key={s.k} className="p-3"><div className="text-xs text-muted-foreground">{s.nome}</div><div className="text-2xl font-semibold tabular-nums">{tot[s.k]}</div></Card>
          ))}
        </div>
        <Card className="p-4">
          <h2 className="mb-2 font-semibold">Evolução {por === "mes" ? "mensal" : "semanal"}</h2>
          <ChartScroller count={pontos.length} perItem={90} className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pontos}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {SERIES.map((s) => <Bar key={s.k} dataKey={s.k} name={s.nome} fill={s.cor} radius={[3, 3, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
          </ChartScroller>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2">Período</th>{SERIES.map((s) => <th key={s.k} className="p-2 text-right">{s.nome}</th>)}</tr></thead>
            <tbody>{[...pontos].reverse().map((p) => (
              <tr key={p.periodo} className={`border-b last:border-0 ${aberto === p.periodo ? "bg-muted/50" : ""}`}><td className="p-2">{p.rotulo}</td>{SERIES.map((s) => (
                <td key={s.k} className="p-2 text-right tabular-nums">{s.k === "divergencias" && p.divergencias > 0
                  ? <button type="button" className="min-h-[44px] font-medium text-primary underline sm:min-h-0" aria-expanded={aberto === p.periodo} onClick={() => setAberto(aberto === p.periodo ? null : p.periodo)}>{p.divergencias} · ver</button>
                  : p[s.k]}</td>))}</tr>
            ))}</tbody>
          </table>
        </Card>
        {aberto && (
          <Card className="space-y-3 p-4" id="divergencias-periodo">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Divergências de {rotulo(aberto, por)}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" disabled={!!exportando || !detalhe.length} onClick={() => exportar("pdf")}>{exportando === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}PDF</Button>
                <Button size="sm" variant="outline" disabled={!!exportando || !detalhe.length} onClick={() => exportar("csv")}>{exportando === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}CSV</Button>
                <button type="button" className="min-h-[44px] px-2 text-sm underline sm:min-h-0" onClick={() => setAberto(null)}>Fechar</button>
              </div>
            </div>
            {detalhe.map((l, i) => (
              <div key={l.lote_id} className="rounded-md border p-3 text-sm">
                <div className="mb-2 font-medium">Lote {detalhe.length - i} · enviado em {new Date(l.inicio).toLocaleString("pt-BR")}</div>
                <ul className="space-y-2">{l.divergencias.map((d) => (
                  <li key={d.mensagem}>
                    <div className={d.severidade === "critica" ? "text-destructive" : ""}>• {d.mensagem}</div>
                    <div className="flex flex-wrap items-center gap-1 pl-3 text-xs text-muted-foreground">{d.arquivos.length} documento(s):
                      {d.arquivos.map((a) => <button key={a.sha} type="button" className="min-h-[44px] rounded px-1 text-primary underline sm:min-h-0" onClick={() => setDoc(a)}>{a.nome}</button>)}</div>
                  </li>))}</ul>
              </div>
            ))}
          </Card>
        )}
      </>)}
      <DocumentoLoteDialog doc={doc} onClose={() => setDoc(null)} />
    </PaginaInterna>
  );
}
