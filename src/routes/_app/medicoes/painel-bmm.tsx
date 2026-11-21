import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, Loader2, RotateCcw, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { exportarDados, type FormatoExport } from "@/lib/exportar-dados";
import { falhasPendentes } from "@/lib/bm-lote";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { buscarTodas } from "@/lib/buscar-todas";
import { brl } from "@/lib/panel-filters";
import { BaseBmmCard } from "@/components/medicoes/BaseBmmCard";

export const Route = createFileRoute("/_app/medicoes/painel-bmm")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Painel BMM | Norauto" },
      { name: "description", content: "Volumes de BMM enviados, lançados e com falha por contrato, período e etapa." },
      { property: "og:title", content: "Painel BMM | Norauto" },
      { property: "og:description", content: "Acompanhe envio, lançamento e falhas da importação de BMM." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Ev = { created_at: string; acao: string; arquivo_nome: string; arquivo_sha256: string; contract_id: string | null; competencia: string | null; valor: number | null; detalhe: string | null; tipo_documento: string };
const ETAPAS: Record<string, string> = { identificado: "Enviado / identificado", conferido: "Conferido", lancado: "Lançado", falhou: "Falha", arquivado: "Arquivado" };

function Page() {
  const [contrato, setContrato] = useState(""); const [etapa, setEtapa] = useState("");
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const q = useQuery({
    queryKey: ["painel-bmm"],
    queryFn: () => buscarTodas<Ev>((a, b) => supabase.from("bm_lote_eventos")
      .select("created_at,acao,arquivo_nome,arquivo_sha256,contract_id,competencia,valor,detalhe,tipo_documento")
      .order("created_at", { ascending: false }).range(a, b) as never),
  });
  const contratos = useQuery({
    queryKey: ["painel-bmm-contratos"],
    queryFn: async () => { const { data, error } = await supabase.from("contracts").select("id,numero_contrato,contratada"); if (error) throw error; return data ?? []; },
  });
  const nome = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.numero_contrato ?? "s/ nº"} · ${c.contratada ?? "—"}`])), [contratos.data]);

  const filtrados = useMemo(() => (q.data ?? []).filter((e) => {
    const dia = e.created_at.slice(0, 10);
    return (!contrato || e.contract_id === contrato) && (!etapa || e.acao === etapa) && (!de || dia >= de) && (!ate || dia <= ate);
  }), [q.data, contrato, etapa, de, ate]);

  const kpi = useMemo(() => {
    const docs = (a: string) => new Set(filtrados.filter((e) => e.acao === a).map((e) => e.arquivo_sha256)).size;
    return { enviados: docs("identificado"), lancados: docs("lancado"), falhas: filtrados.filter((e) => e.acao === "falhou").length,
      valor: filtrados.filter((e) => e.acao === "lancado").reduce((s, e) => s + (e.valor ?? 0), 0) };
  }, [filtrados]);

  const porContrato = useMemo(() => {
    const m = new Map<string, { enviados: Set<string>; lancados: Set<string>; falhas: number }>();
    for (const e of filtrados) {
      const k = e.contract_id ?? "";
      const r = m.get(k) ?? { enviados: new Set(), lancados: new Set(), falhas: 0 };
      if (e.acao === "identificado") r.enviados.add(e.arquivo_sha256);
      if (e.acao === "lancado") r.lancados.add(e.arquivo_sha256);
      if (e.acao === "falhou") r.falhas++;
      m.set(k, r);
    }
    return [...m.entries()].map(([k, r]) => ({ k, enviados: r.enviados.size, lancados: r.lancados.size, falhas: r.falhas }));
  }, [filtrados]);
  const pag = usePaginacao(filtrados);
  const pendentes = useMemo(() => falhasPendentes((q.data ?? []).filter((e) => e.tipo_documento === "bmm_pdf" && (!contrato || e.contract_id === contrato))), [q.data, contrato]);
  const [exportando, setExportando] = useState<FormatoExport | null>(null);
  const exportar = async (formato: FormatoExport) => {
    setExportando(formato);
    const br = (d: string) => d.split("-").reverse().join("/");
    try {
      await exportarDados({
        formato, modulo: "Medições", assunto: "Painel BMM", periodo: de || ate ? `${de ? br(de) : "início"} a ${ate ? br(ate) : "hoje"}` : "Todo o histórico",
        filtros: [`Contrato: ${contrato ? nome.get(contrato) ?? "—" : "Todos"}`, `Etapa: ${etapa ? ETAPAS[etapa] ?? etapa : "Todas"}`,
          `Enviados ${kpi.enviados} · Lançados ${kpi.lancados} · Falhas ${kpi.falhas} · Valor lançado ${brl(kpi.valor)}`],
        linhas: filtrados.map((e) => ({ data: e.created_at, etapa: ETAPAS[e.acao] ?? e.acao, arquivo: e.arquivo_nome, contrato: e.contract_id ? nome.get(e.contract_id) ?? "—" : "—",
          competencia: e.competencia ?? "—", valor: e.valor, detalhe: e.detalhe ?? "—" })),
        colunas: [
          { titulo: "Data", chave: "data", tipo: "datahora" }, { titulo: "Etapa", chave: "etapa" }, { titulo: "Arquivo", chave: "arquivo" },
          { titulo: "Contrato", chave: "contrato" }, { titulo: "Competência", chave: "competencia" }, { titulo: "Valor", chave: "valor", tipo: "moeda" }, { titulo: "Detalhe", chave: "detalhe" },
        ],
      });
      window.__lovableEvents?.track?.("project.bm_painel_exportado", { formato, linhas: filtrados.length });
    } catch (err) { console.error(err); toast.error("Não foi possível gerar o arquivo."); }
    finally { setExportando(null); }
  };

  if (q.isError) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  return (
    <PaginaInterna embutida icone={TrendingUp} titulo="Painel BMM" descricao="Volumes de boletins enviados, lançados e com falha na importação em lote.">
      <BaseBmmCard />
      <Card className="grid gap-3 p-4 sm:grid-cols-4">
        <div><Label htmlFor="ct">Contrato</Label>
          <NativeSelect id="ct" value={contrato} onChange={(e) => setContrato(e.target.value)}>
            <option value="">Todos</option>
            {[...nome.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </NativeSelect></div>
        <div><Label htmlFor="et">Etapa</Label>
          <NativeSelect id="et" value={etapa} onChange={(e) => setEtapa(e.target.value)}>
            <option value="">Todas</option>{Object.entries(ETAPAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect></div>
        <div><Label htmlFor="de">De</Label><Input id="de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><Label htmlFor="ate">Até</Label><Input id="ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
      </Card>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={!!exportando || !filtrados.length} onClick={() => exportar("pdf")}>{exportando === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}PDF</Button>
        <Button size="sm" variant="outline" disabled={!!exportando || !filtrados.length} onClick={() => exportar("csv")}>{exportando === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}CSV</Button>
      </div>
      {pendentes.length > 0 && (
        <Card className="space-y-2 border-warning p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold">{pendentes.length} BMM com falha ainda não resolvida</div>
            <Button size="sm" asChild><Link to="/medicoes/importar-lote"><RotateCcw className="mr-1 h-4 w-4" />Reprocessar falhas</Link></Button>
          </div>
          <ul className="space-y-1 text-xs">{pendentes.slice(0, 8).map((p) => (
            <li key={p.arquivo_sha256}><strong>{p.arquivo_nome}</strong> · {p.contract_id ? nome.get(p.contract_id) ?? "—" : "contrato não identificado"} · <span className="text-destructive">{p.detalhe ?? "falha"}</span></li>
          ))}</ul>
          <div className="text-xs text-muted-foreground">Corrija o motivo (crie a medição do mês, ajuste o cadastro ou o boletim) e envie o mesmo arquivo de novo na importação. BMs já lançados não são lançados outra vez.</div>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        <Card className="p-4"><div className="text-xs text-muted-foreground">BMs enviados</div><div className="text-2xl font-semibold">{kpi.enviados}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">BMs lançados</div><div className="text-2xl font-semibold text-success">{kpi.lancados}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Falhas</div><div className="text-2xl font-semibold text-destructive">{kpi.falhas}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Valor lançado</div><div className="text-2xl font-semibold">{brl(kpi.valor)}</div></Card>
      </div>
      {q.isLoading ? <Carregando /> : filtrados.length === 0 ? <EstadoVazio texto="Nenhum evento no filtro" /> : (<>
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Contrato</TableHead><TableHead className="text-right">Enviados</TableHead><TableHead className="text-right">Lançados</TableHead><TableHead className="text-right">Falhas</TableHead></TableRow></TableHeader>
            <TableBody>{porContrato.map((r) => (
              <TableRow key={r.k}><TableCell>{nome.get(r.k) ?? "Contrato não identificado"}</TableCell><TableCell className="text-right">{r.enviados}</TableCell><TableCell className="text-right">{r.lancados}</TableCell><TableCell className="text-right">{r.falhas}</TableCell></TableRow>
            ))}</TableBody>
          </Table>
        </Card>
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Etapa</TableHead><TableHead>Arquivo</TableHead><TableHead>Contrato</TableHead><TableHead>Competência</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Detalhe</TableHead></TableRow></TableHeader>
            <TableBody>{pag.itens.map((e, i) => (
              <TableRow key={`${e.created_at}-${i}`}>
                <TableCell className="whitespace-nowrap text-xs">{new Date(e.created_at).toLocaleString("pt-BR")}</TableCell>
                <TableCell className="text-xs">{ETAPAS[e.acao] ?? e.acao}</TableCell>
                <TableCell className="text-xs">{e.arquivo_nome}</TableCell>
                <TableCell className="text-xs">{e.contract_id ? nome.get(e.contract_id) ?? "—" : "—"}</TableCell>
                <TableCell className="text-xs">{e.competencia ?? "—"}</TableCell>
                <TableCell className="text-right text-xs">{e.valor != null ? brl(e.valor) : "—"}</TableCell>
                <TableCell className="max-w-[320px] text-xs text-muted-foreground">{e.detalhe ?? "—"}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </Card>
        <Paginacao {...pag} />
      </>)}
    </PaginaInterna>
  );
}
