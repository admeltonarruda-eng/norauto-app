import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, Loader2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { CAMPOS, LIMITE_LINHAS, LOTE, contar, converter, sugerirMapeamento, type Campo, type Mapeamento, type ResultadoLinha } from "@/lib/revisao-preco/importacao";
import { csv } from "@/lib/revisao-preco/painel";
import { gravarImportacao, previaImportacao } from "@/lib/revisao-preco/importacao.functions";

async function lerArquivo(f: File): Promise<unknown[][]> {
  if (/\.csv$|\.txt$/i.test(f.name)) {
    const Papa = (await import("papaparse")).default;
    const r = Papa.parse<string[]>(await f.text(), { skipEmptyLines: true, delimiter: "" });
    if (r.errors.length) throw new Error(`CSV inválido: ${r.errors[0]!.message} (linha ${(r.errors[0]!.row ?? 0) + 1})`);
    return r.data;
  }
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
  const ws = wb.worksheets[0]; if (!ws) throw new Error("Planilha sem abas.");
  const out: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const l: unknown[] = []; for (let c = 1; c <= ws.columnCount; c++) { const v = row.getCell(c).value as unknown; l.push(v && typeof v === "object" && !(v instanceof Date) ? (row.getCell(c).text ?? "") : v ?? ""); }
    out.push(l);
  });
  return out;
}
const baixar = (texto: string, nome: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8" })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
const NOME = { aprovada: "Aprovada", retida: "Retida (fila)", rejeitada: "Rejeitada" } as const;
const COR = { aprovada: "text-success", retida: "text-warning", rejeitada: "text-destructive" } as const;

export function ImportacaoLote() {
  const filiais = useQuery({ queryKey: ["rp-fila-filiais"], queryFn: async () => (await supabase.from("filiais").select("id,nome").order("nome")).data ?? [] });
  const fnPrevia = useServerFn(previaImportacao), fnGravar = useServerFn(gravarImportacao);
  const [filial, setFilial] = useState(""); const [arquivo, setArquivo] = useState("");
  const [grade, setGrade] = useState<unknown[][]>([]); const [mapa, setMapa] = useState<Mapeamento>({});
  const [res, setRes] = useState<ResultadoLinha[] | null>(null); const [gravado, setGravado] = useState(false);
  const [prog, setProg] = useState<string | null>(null);
  const cab = (grade[0] ?? []).map((x) => String(x ?? ""));
  const linhas = useMemo(() => (grade.length > 1 ? converter(grade.slice(1), mapa) : []), [grade, mapa]);
  const faltam = CAMPOS.filter((c) => c.obrigatorio && mapa[c.chave] == null);
  const pag = usePaginacao(res ?? []);

  const abrir = async (f: File | undefined) => {
    if (!f) return;
    try {
      const g = await lerArquivo(f);
      if (g.length - 1 > LIMITE_LINHAS) throw new Error(`Arquivo com ${g.length - 1} linhas; o limite é ${LIMITE_LINHAS}. Divida o arquivo.`);
      setGrade(g); setMapa(sugerirMapeamento((g[0] ?? []).map((x) => String(x ?? "")))); setArquivo(f.name); setRes(null); setGravado(false);
    } catch (e) { toast.error((e as Error).message); }
  };
  const rodar = async (gravar: boolean) => {
    if (!filial) return toast.error("Escolha a filial.");
    const locais: ResultadoLinha[] = linhas.filter((l) => l.erros.length).map((l) => ({ linha: l.linha, situacao: "rejeitada", decisao: null, score: null, mensagens: l.erros }));
    const validas = linhas.filter((l) => !l.erros.length).map(({ erros: _e, ...l }) => l);
    const out: ResultadoLinha[] = [...locais];
    try {
      for (let i = 0; i < validas.length; i += LOTE) {
        setProg(`${gravar ? "Gravando" : "Avaliando"} ${Math.min(i + LOTE, validas.length)} de ${validas.length}…`);
        const lote = validas.slice(i, i + LOTE);
        out.push(...(await (gravar ? fnGravar : fnPrevia)({ data: { filial_id: filial, linhas: lote } })));
      }
      out.sort((a, b) => a.linha - b.linha); setRes(out); setGravado(gravar);
      const c = contar(out); toast.success(`${gravar ? "Gravação" : "Prévia"}: ${c.aprovada} aprovadas, ${c.retida} retidas, ${c.rejeitada} rejeitadas.`);
    } catch (e) { toast.error((e as Error).message); if (out.length) setRes(out); } finally { setProg(null); }
  };
  const c = res ? contar(res) : null;
  const exportar = () => baixar(csv(["Linha", "Situação", "Decisão", "Score", "Mensagens"], (res ?? []).filter((r) => r.situacao !== "aprovada" || r.mensagens.length).map((r) => [r.linha, NOME[r.situacao], r.decisao ?? "", r.score ?? "", r.mensagens.join(" | ")])), `importacao-${gravado ? "resultado" : "previa"}-${arquivo.replace(/\.\w+$/, "")}.csv`);

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor="filial">Filial</Label><NativeSelect id="filial" className="w-full" value={filial} onChange={(e) => setFilial(e.target.value)}><option value="">Escolha…</option>{(filiais.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="arq">Planilha (CSV ou XLSX, 1ª aba, cabeçalho na 1ª linha)</Label><Input id="arq" type="file" accept=".csv,.txt,.xlsx" onChange={(e) => abrir(e.target.files?.[0])} /></div>
      </Card>
      {grade.length > 0 && <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Mapeamento de colunas — {arquivo} ({grade.length - 1} linhas)</h3>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{CAMPOS.map((f) => (
          <div key={f.chave} className="space-y-1"><Label htmlFor={`m-${f.chave}`}>{f.rotulo}{f.obrigatorio ? " *" : ""}</Label>
            <NativeSelect id={`m-${f.chave}`} className="w-full" value={mapa[f.chave] ?? ""} onChange={(e) => { setRes(null); setMapa((m) => { const n = { ...m }; if (e.target.value === "") delete n[f.chave as Campo]; else n[f.chave as Campo] = Number(e.target.value); return n; }); }}>
              <option value="">—</option>{cab.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}</NativeSelect></div>))}</div>
        <p className="text-xs text-muted-foreground">Sem valor total, ele é calculado (litros × preço − desconto). Sem tipo, a linha conta como abastecimento completo. {linhas.filter((l) => l.erros.length).length} linhas já têm erro de formato ou campo obrigatório.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => rodar(false)} disabled={!!prog || faltam.length > 0 || !filial}>{prog && !gravado ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Gerar prévia</Button>
          <Button variant="default" onClick={() => rodar(true)} disabled={!!prog || !res || gravado || (c?.aprovada ?? 0) + (c?.retida ?? 0) === 0}><Upload className="h-4 w-4" />Gravar {c ? c.aprovada + c.retida : 0} linhas</Button>
          {prog && <span className="self-center text-sm text-muted-foreground">{prog}</span>}
          {faltam.length > 0 && <span className="self-center text-sm text-destructive">Mapeie: {faltam.map((f) => f.rotulo).join(", ")}</span>}
        </div>
      </Card>}
      {res && c && <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="font-semibold">{gravado ? "Resultado da gravação" : "Prévia (nada gravado)"}</span>
          <span className={COR.aprovada}>{c.aprovada} aprovadas</span><span className={COR.retida}>{c.retida} retidas</span><span className={COR.rejeitada}>{c.rejeitada} rejeitadas</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={exportar}><Download className="h-4 w-4" />Relatório de erros (CSV)</Button>
        </div>
        {!gravado && <p className="text-xs text-muted-foreground">Na gravação cada linha é avaliada de novo pelo servidor; a decisão que vale é a do momento da gravação. Rejeitadas não são gravadas; retidas entram na fila de revisão.</p>}
        <Table><TableHeader><TableRow><TableHead>Linha</TableHead><TableHead>Situação</TableHead><TableHead>Decisão</TableHead><TableHead className="text-right">Score</TableHead><TableHead>Mensagens</TableHead></TableRow></TableHeader>
          <TableBody>{pag.itens.map((r) => <TableRow key={r.linha}><TableCell>{r.linha}</TableCell><TableCell className={COR[r.situacao]}>{NOME[r.situacao]}</TableCell><TableCell>{r.decisao ?? "—"}</TableCell><TableCell className="text-right">{r.score ?? "—"}</TableCell><TableCell className="text-xs">{r.mensagens.join(" · ") || "—"}</TableCell></TableRow>)}</TableBody></Table>
        <Paginacao {...pag} />
      </Card>}
    </div>
  );
}
