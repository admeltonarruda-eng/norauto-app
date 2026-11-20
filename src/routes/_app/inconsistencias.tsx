import { createFileRoute, Link } from "@tanstack/react-router";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Printer, SearchCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SemPermissao } from "@/components/sgg/shared";
import { PODE_VER } from "@/components/manutencao/shared";
import { useAuth } from "@/hooks/use-auth";
import { useAjustesPrecos } from "@/components/abastecimento/RevisaoPrecos";
import { buscaTemPlaca } from "@/lib/placa";
import { HodometroPendencias } from "@/components/frota/HodometroPendencias";
import { PADRAO, analisarInconsistencias, confiabilidade, type AbastInc, type Inconsistencia, type Modulo, type OsInc, type PneuInc, type Severidade, type VeiculoInc } from "@/lib/inconsistencias";

export const Route = createFileRoute("/_app/inconsistencias")({
  component: InconsistenciasPage,
  head: () => ({
    meta: [
      { title: "Relatório de inconsistências | Norauto Gestão" },
      { name: "description", content: "Inconsistências dos lançamentos de abastecimento, frota, pneus e manutenção comparadas com os padrões do histórico, para tratar e corrigir." },
      { property: "og:title", content: "Relatório de inconsistências | Norauto Gestão" },
      { property: "og:description", content: "O que saiu do padrão em cada lançamento, explicado e pronto para tratar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

async function todas<T>(q: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await q(f, f + 999);
    if (error) throw new Error(error.message);
    const xs = (data ?? []) as T[];
    out.push(...xs);
    if (xs.length < 1000) return out;
  }
}
const TRAT_KEY = ["inconsistencia-tratativas"];
const MODULOS: Modulo[] = ["Abastecimento", "Frota", "Pneus", "Manutenção"];
const SEV: Record<Severidade, { l: string; v: "destructive" | "secondary" | "outline" }> = { alta: { l: "Alta", v: "destructive" }, media: { l: "Média", v: "secondary" }, baixa: { l: "Baixa", v: "outline" } };
const fd = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const hoje = () => new Date().toISOString().slice(0, 10);

function InconsistenciasPage() {
  const { isAnyRole, rolesLoading } = useAuth();
  const qc = useQueryClient();
  const dados = useQuery({
    queryKey: ["inconsistencias-dados"],
    queryFn: async () => {
      const [abast, veiculos, pneus, os] = await Promise.all([
        todas<AbastInc>((a, b) => supabase.from("frota_abastecimentos").select("id,veiculo_id,placa,data,km,litros,valor_total,combustivel,posto,origem,motorista,colaborador_id").order("id").range(a, b)),
        todas<VeiculoInc>((a, b) => supabase.from("manut_veiculos").select("id,placa,ativo,filial_id,km_atual,modelo,contract_id,locacao_contrato,chassi,renavam").order("id").range(a, b)),
        todas<PneuInc>((a, b) => supabase.from("frota_pneus").select("id,numero_fogo,status,veiculo_id,sulco_atual,custo_total,nf_numero").order("id").range(a, b)),
        todas<OsInc>((a, b) => supabase.from("manut_os").select("id,numero,status,aberta_em,veiculo_id,tipo").order("id").range(a, b)),
      ]);
      return { abast, veiculos, pneus, os };
    },
  });
  const ajustes = useAjustesPrecos();
  const trat = useQuery({
    queryKey: TRAT_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("inconsistencia_tratativas").select("chave,modulo,tipo,status,nota,criado_em").order("criado_em", { ascending: false }).limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [modulo, setModulo] = useState<Modulo | "todos">("todos");
  const [sev, setSev] = useState<Severidade | "todas">("todas");
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);

  const incs = useMemo(() => {
    if (!dados.data || !ajustes.data || !trat.data) return [];
    const precosConferidos = new Set(ajustes.data.filter((a) => ["aplicada", "mantido", "desfeita"].includes(a.status)).map((a) => a.abastecimento_id).filter((x): x is string => !!x));
    return analisarInconsistencias({ ...dados.data, precosConferidos, tratadas: new Set(trat.data.map((t) => t.chave)), hoje: hoje() });
  }, [dados.data, ajustes.data, trat.data]);

  const totais = dados.data ? { Abastecimento: dados.data.abast.length, Frota: dados.data.veiculos.filter((v) => v.ativo).length, Pneus: dados.data.pneus.length, "Manutenção": dados.data.os.length } : {};
  const conf = confiabilidade(incs, totais);
  const filtradas = incs.filter((i) => (modulo === "todos" || i.modulo === modulo) && (sev === "todas" || i.severidade === sev) && (!tipo || i.tipo === tipo) && (!busca.trim() || buscaTemPlaca(i.placa, busca) || i.detalhe.toLowerCase().includes(busca.toLowerCase())));
  const pagFiltradas = usePaginacao(filtradas);
  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;
  const porTipo = new Map<string, { n: number; sev: Severidade; modulo: Modulo }>();
  for (const i of incs.filter((x) => modulo === "todos" || x.modulo === modulo)) { const t = porTipo.get(i.tipo) ?? { n: 0, sev: i.severidade, modulo: i.modulo }; t.n++; porTipo.set(i.tipo, t); }
  const tipos = [...porTipo].sort((a, b) => b[1].n - a[1].n);
  const carregando = dados.isLoading || ajustes.isLoading || trat.isLoading;

  const tratar = async (i: Inconsistencia, status: "conferido" | "ignorar") => {
    setSalvando(i.chave);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("inconsistencia_tratativas").upsert({ chave: i.chave, modulo: i.modulo, tipo: i.tipo, status, nota: status === "conferido" ? "Conferido: está correto" : "Ignorar este caso", usuario: u.user?.id });
    setSalvando(null);
    if (error) return toast.error(error.message);
    toast.success(status === "conferido" ? "Marcado como conferido. Não aparece mais no relatório." : "Caso ignorado.");
    qc.invalidateQueries({ queryKey: TRAT_KEY });
  };
  const reabrir = async (chave: string) => {
    const { error } = await supabase.from("inconsistencia_tratativas").delete().eq("chave", chave);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: TRAT_KEY });
  };

  const exportar = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const r = wb.addWorksheet("Resumo");
    r.addRow(["Relatório de inconsistências — Norauto Gestão", `Gerado em ${new Date().toLocaleString("pt-BR")}`]).font = { bold: true, size: 13 };
    r.addRow([]);
    r.addRow(["Módulo", "Registros", "Com inconsistência", "Confiabilidade (%)"]).font = { bold: true };
    conf.forEach((c) => r.addRow([c.modulo, c.total, c.comProblema, c.pct]));
    r.addRow([]);
    r.addRow(["Tipo", "Módulo", "Quantidade", "Severidade"]).font = { bold: true };
    tipos.forEach(([t, x]) => r.addRow([t, x.modulo, x.n, SEV[x.sev].l]));
    [44, 16, 18, 18].forEach((w, i) => (r.getColumn(i + 1).width = w));
    for (const m of MODULOS) {
      const xs = incs.filter((i) => i.modulo === m);
      if (!xs.length) continue;
      const ws = wb.addWorksheet(m);
      ws.addRow(["Severidade", "Tipo", "Placa", "Data", "Registros", "O que foi lançado", "Padrão (de onde vem)", "O que fazer"]).font = { bold: true };
      xs.forEach((i) => {
        const row = ws.addRow([SEV[i.severidade].l, i.tipo, i.placa ?? "", fd(i.data), i.registros, i.detalhe, i.padrao, i.sugestao]);
        if (i.severidade === "alta") row.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE2E2" } }));
      });
      [11, 36, 11, 11, 10, 60, 60, 50].forEach((w, i) => (ws.getColumn(i + 1).width = w));
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: xs.length + 1, column: 8 } };
    }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = `inconsistencias-${hoje()}.xlsx`; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <SearchCheck className="mt-1 h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-bold">Relatório de inconsistências</h1>
            <p className="max-w-3xl text-sm text-muted-foreground">
              Cada lançamento é comparado com o padrão do próprio histórico (consumo de cada veículo, sequência do hodômetro, preço de cada posto, capacidade habitual).
              O que sai do padrão aparece aqui desmontado: o que foi lançado, qual é o padrão e o que fazer. Quanto mais lançamentos, mais preciso fica o padrão.
            </p>
          </div>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
          <Button size="sm" onClick={exportar} disabled={!incs.length}><Download className="mr-1 h-4 w-4" />Exportar Excel</Button>
        </div>
      </div>

      {dados.error && <Card className="border-destructive p-3 text-sm text-destructive">Não foi possível carregar os dados: {(dados.error as Error).message}</Card>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {conf.map((c) => (
          <button aria-pressed={modulo === c.modulo} key={c.modulo} type="button" onClick={() => { setModulo(modulo === c.modulo ? "todos" : c.modulo); setTipo(null); }}
            className={`rounded-lg border p-3 text-left transition-colors hover:bg-muted ${modulo === c.modulo ? "border-primary ring-1 ring-primary" : ""}`}>
            <div className="text-xs text-muted-foreground">{c.modulo}</div>
            <div className={`text-2xl font-bold ${c.pct < 95 ? "text-destructive" : ""}`}>{carregando ? "…" : `${c.pct.toLocaleString("pt-BR")}%`}</div>
            <div className="text-xs text-muted-foreground">confiável · {c.comProblema.toLocaleString("pt-BR")} de {c.total.toLocaleString("pt-BR")} registros a tratar</div>
          </button>
        ))}
      </div>

      <HodometroPendencias />

      <div className="grid gap-3 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <Card className="space-y-1 p-3">
          <div className="mb-1 text-sm font-semibold">Por tipo {modulo !== "todos" && <span className="font-normal text-muted-foreground">· {modulo}</span>}</div>
          {tipos.map(([t, x]) => (
            <button aria-pressed={tipo === t} key={t} type="button" onClick={() => setTipo(tipo === t ? null : t)} className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-muted ${tipo === t ? "bg-muted font-semibold" : ""}`}>
              <span className="flex items-center gap-1.5"><span className={`h-2 w-2 shrink-0 rounded-full ${x.sev === "alta" ? "bg-destructive" : x.sev === "media" ? "bg-primary" : "bg-muted-foreground/40"}`} />{t}</span>
              <span className="font-semibold">{x.n}</span>
            </button>
          ))}
          {!tipos.length && <p className="text-xs text-muted-foreground">{carregando ? "Analisando…" : "Nada fora do padrão."}</p>}
          <div className="mt-3 space-y-1 border-t pt-2 text-xs text-muted-foreground">
            <div className="font-semibold text-foreground">Como o padrão é calculado</div>
            <p>Consumo: mediana de km/l de cada veículo em períodos de 3 abastecimentos; fora de {Math.round(PADRAO.consumoBaixo * 100)}%–{Math.round(PADRAO.consumoAlto * 100)}% do padrão é desvio.</p>
            <p>Hodômetro: só sobe; mais de {PADRAO.kmPorDiaMax.toLocaleString("pt-BR")} km/dia é digitação.</p>
            <p>Preço: mediana do posto por produto; ±{Math.round(PADRAO.precoPosto * 100)}% é desvio.</p>
            <p>O que você marca como conferido sai do relatório; correções de placa e de preço ficam aprendidas para as próximas cargas.</p>
          </div>
        </Card>

        <Card className="space-y-2 p-3">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="flex rounded-md border p-0.5" role="group" aria-label="Severidade">
              {(["todas", "alta", "media", "baixa"] as const).map((s) => (
                <Button key={s} size="sm" variant={sev === s ? "default" : "ghost"} className="h-7 text-xs" onClick={() => setSev(s)}>
                  {s === "todas" ? `Todas (${incs.length})` : `${SEV[s].l} (${incs.filter((i) => i.severidade === s).length})`}
                </Button>
              ))}
            </div>
            <Input className="h-8 w-56" placeholder="Buscar placa ou texto" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {(tipo || modulo !== "todos") && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setTipo(null); setModulo("todos"); }}>Limpar filtros</Button>}
            <span className="ml-auto text-xs text-muted-foreground">{filtradas.length} item(ns)</span>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Severidade</TableHead><TableHead>Placa</TableHead><TableHead>Data</TableHead><TableHead>Inconsistência</TableHead><TableHead className="print:hidden" /></TableRow></TableHeader>
              <TableBody>
                {pagFiltradas.itens.map((i) => (
                  <TableRow key={i.chave}>
                    <TableCell><Badge variant={SEV[i.severidade].v}>{SEV[i.severidade].l}</Badge></TableCell>
                    <TableCell className="whitespace-nowrap font-semibold">{i.placa ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{fd(i.data)}</TableCell>
                    <TableCell className="min-w-[22rem] text-xs">
                      <div className="font-semibold">{i.tipo}{i.registros > 1 && <span className="font-normal text-muted-foreground"> · {i.registros} registros</span>} <span className="font-normal text-muted-foreground">· {i.modulo}</span></div>
                      <div><span className="text-muted-foreground">Lançado: </span>{i.detalhe}</div>
                      <div><span className="text-muted-foreground">Padrão: </span>{i.padrao}</div>
                      <div><span className="text-muted-foreground">O que fazer: </span>{i.sugestao}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap print:hidden">
                      {i.link.to === "/abastecimento"
                        ? <Button asChild size="sm" className="h-7 px-2 text-xs"><Link to="/abastecimento" search={{ aba: i.link.aba as "lancamentos" }}>Corrigir</Link></Button>
                        : <Button asChild size="sm" className="h-7 px-2 text-xs"><Link to={i.link.to as "/gestao-frota"}>Corrigir</Link></Button>}
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={salvando === i.chave} onClick={() => tratar(i, "conferido")}>Está certo</Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={salvando === i.chave} onClick={() => tratar(i, "ignorar")}>Ignorar</Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!filtradas.length && <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">{carregando ? "Analisando todos os lançamentos…" : "Nenhuma inconsistência com esses filtros."}</TableCell></TableRow>}
              </TableBody>
            </Table><Paginacao {...pagFiltradas} />
          </div>
          {filtradas.length > 300 && <p className="text-xs text-muted-foreground">Mostrando 300 de {filtradas.length}. Use os filtros ou exporte o Excel para ver todos.</p>}
        </Card>
      </div>

      {(trat.data ?? []).length > 0 && (
        <Card className="space-y-2 p-3 print:hidden">
          <div className="text-sm font-semibold">Tratadas ({trat.data!.length})</div>
          <div className="max-h-64 overflow-y-auto text-xs">
            {trat.data!.slice(0, 200).map((t) => (
              <div key={t.chave} className="flex items-center justify-between gap-2 border-b py-1">
                <span>{t.tipo} · <span className="text-muted-foreground">{t.status === "conferido" ? "conferido" : "ignorado"} em {new Date(t.criado_em).toLocaleDateString("pt-BR")}</span></span>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => reabrir(t.chave)}>Reabrir</Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
