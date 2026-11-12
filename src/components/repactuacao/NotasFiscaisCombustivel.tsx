import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, Paperclip, Percent, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatarCnpj, lerDanfe, periodoPresumido, type AnaliseNotas, type NotaNfe, type NotaSalva } from "@/lib/nfe-combustivel";

const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const nf = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v: number | null | undefined, sinal = false) => (v == null ? "—" : `${sinal && v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const dataBr = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
export const NFE_QUERY_KEY = ["combustivel-nfe"] as const;

type Lida = { nome: string; arquivo: Blob; nota: NotaNfe | null; avisos: string[]; erro: string | null; jaExiste: boolean };

async function arquivosPdf(files: File[]): Promise<{ nome: string; arquivo: Blob }[]> {
  const out: { nome: string; arquivo: Blob }[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(await f.arrayBuffer());
      for (const e of Object.values(zip.files)) {
        if (e.dir || !/\.pdf$/i.test(e.name)) continue;
        out.push({ nome: e.name.split("/").pop() ?? e.name, arquivo: new Blob([await e.async("arraybuffer")], { type: "application/pdf" }) });
      }
    } else if (/\.pdf$/i.test(f.name)) out.push({ nome: f.name, arquivo: f });
  }
  return out;
}

export function NotasFiscaisCombustivel({ analise, carregando, produto, todas, onTodas, anexar, onAnexar, onUsarVariacao }: {
  analise: AnaliseNotas<NotaSalva> | null; carregando: boolean; produto: string;
  todas: boolean; onTodas: (v: boolean) => void; anexar: boolean; onAnexar: (v: boolean) => void;
  onUsarVariacao: (pct: number) => void;
}) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [lidas, setLidas] = useState<Lida[] | null>(null);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const escolher = async (files: FileList | null) => {
    if (!files?.length) return;
    setLendo(true);
    try {
      const { readPdfLines } = await import("@/lib/bm-file-reader");
      const pdfs = await arquivosPdf([...files]);
      if (!pdfs.length) { toast.error("Nenhum PDF encontrado nos arquivos escolhidos."); return; }
      const lidasAgora: Lida[] = [];
      for (const p of pdfs) {
        try {
          const r = lerDanfe(await readPdfLines(p.arquivo), p.nome);
          lidasAgora.push({ ...p, ...r, jaExiste: false });
        } catch (e) { lidasAgora.push({ ...p, nota: null, avisos: [], erro: e instanceof Error ? e.message : "Não foi possível ler o PDF.", jaExiste: false }); }
      }
      const chaves = lidasAgora.map((l) => l.nota?.chave).filter((c): c is string => !!c);
      const { data } = chaves.length ? await supabase.from("combustivel_nfe").select("chave").in("chave", chaves) : { data: [] };
      const existentes = new Set((data ?? []).map((d) => d.chave));
      const vistas = new Set<string>();
      for (const l of lidasAgora) if (l.nota) { l.jaExiste = existentes.has(l.nota.chave) || vistas.has(l.nota.chave); vistas.add(l.nota.chave); }
      setLidas(lidasAgora.sort((a, b) => (a.nota?.emissao ?? "").localeCompare(b.nota?.emissao ?? "")));
    } catch (e) {
      toast.error("Não foi possível ler os arquivos", { description: e instanceof Error ? e.message : String(e) });
    } finally { setLendo(false); if (input.current) input.current.value = ""; }
  };

  const salvar = async () => {
    const novas = (lidas ?? []).filter((l) => l.nota && !l.jaExiste);
    if (!novas.length) return;
    setSalvando(true);
    try {
      const { data: filiais } = await supabase.from("filiais").select("id,cnpj");
      const filialDe = (cnpj: string | null) => filiais?.find((f) => (f.cnpj ?? "").replace(/\D/g, "") === (cnpj ?? "").replace(/\D/g, ""))?.id ?? null;
      let ok = 0; const falhas: string[] = [];
      for (const l of novas) {
        const n = l.nota!;
        const path = `${n.emitente_cnpj}/${n.chave}.pdf`;
        const up = await supabase.storage.from("combustivel-nfe").upload(path, l.arquivo, { contentType: "application/pdf", upsert: false });
        if (up.error && !/exists|duplicate/i.test(up.error.message)) { falhas.push(`NF ${n.numero}: ${up.error.message}`); continue; }
        const { error } = await supabase.from("combustivel_nfe").insert({
          chave: n.chave, numero: n.numero, serie: n.serie, emitente_nome: n.emitente_nome, emitente_cnpj: n.emitente_cnpj,
          destinatario_nome: n.destinatario_nome, destinatario_cnpj: n.destinatario_cnpj, emissao: n.emissao, vencimento: n.vencimento,
          valor_total: n.valor_total, natureza: n.natureza, estorno: n.estorno, nf_referenciada_chave: n.nf_referenciada_chave,
          itens: n.itens, arquivo_path: path, arquivo_nome: l.nome, filial_id: filialDe(n.destinatario_cnpj),
          observacoes: l.avisos.length ? l.avisos.join(" ") : null,
        });
        if (error && !/duplicate/i.test(error.message)) falhas.push(`NF ${n.numero}: ${error.message}`); else ok++;
      }
      await qc.invalidateQueries({ queryKey: NFE_QUERY_KEY });
      if (falhas.length) toast.error(`${ok} nota(s) salvas, ${falhas.length} com erro`, { description: falhas.slice(0, 3).join(" · ") });
      else toast.success(`${ok} nota(s) fiscal(is) salvas`);
      setLidas(null);
    } finally { setSalvando(false); }
  };

  const abrir = async (path: string | null) => {
    if (!path) return;
    const { data, error } = await supabase.storage.from("combustivel-nfe").createSignedUrl(path, 300);
    if (error || !data) { toast.error("Não foi possível abrir o PDF"); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const p = analise?.principal;
  const evo = new Map((analise?.evolucao ?? []).flatMap((e) => e.linhas.map((l) => [l.nota.chave, l] as const)));
  const conf = new Map((analise?.conferencias ?? []).map((c) => [c.nota.chave, c]));

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Notas fiscais de combustível do período</h2>
          <p className="text-xs text-muted-foreground">DANFEs dos postos (PDF ou ZIP). O aumento do preço é calculado NF a NF e as notas vão anexadas ao PDF do relatório.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept=".pdf,.zip,application/pdf,application/zip" multiple className="hidden" onChange={(e) => escolher(e.target.files)} />
          <Button variant="outline" size="sm" disabled={lendo} onClick={() => input.current?.click()}><Upload className="mr-2 h-4 w-4" />{lendo ? "Lendo notas…" : "Enviar notas (PDF/ZIP)"}</Button>
        </div>
      </div>

      {carregando ? <p className="text-sm text-muted-foreground">Carregando notas…</p> : !analise?.notas.length ? (
        <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhuma nota fiscal cadastrada para este período{analise?.soDoContrato === false && !todas ? "" : " nos postos deste contrato"}. Envie os PDFs ou o ZIP baixado do portal.</p>
      ) : (
        <>
          {p?.resumo && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Resumo titulo={`${produto} na 1ª nota`} valor={`R$ ${nf(p.resumo.inicial.preco, 4)}`} sub={`NF ${p.resumo.inicial.nota.numero} · ${dataBr(p.resumo.inicial.nota.emissao)}`} />
              <Resumo titulo={`${produto} na última nota`} valor={`R$ ${nf(p.resumo.final.preco, 4)}`} sub={`NF ${p.resumo.final.nota.numero} · ${dataBr(p.resumo.final.nota.emissao)}`} />
              <Resumo titulo="Aumento no período (notas)" valor={pct(p.resumo.aumento, true)} destaque sub={`maior preço: R$ ${nf(p.resumo.maior.preco, 4)} (${pct(p.resumo.aumentoAteMaior, true)})`} />
              <Resumo titulo="Total das notas válidas" valor={brl(analise.valorTotal)} sub={`${analise.validas.length} nota(s) · ${p.emitente}`} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {p?.resumo && <Button size="sm" onClick={() => onUsarVariacao(p.resumo!.aumento)}><Percent className="mr-2 h-4 w-4" />Usar {pct(p.resumo.aumento, true)} na memória de cálculo</Button>}
            <label className="flex items-center gap-2"><Checkbox checked={anexar} onCheckedChange={(v) => onAnexar(v === true)} /><Paperclip className="h-4 w-4" />Anexar os PDFs das notas ao relatório</label>
            <label className="flex items-center gap-2"><Checkbox checked={todas} onCheckedChange={(v) => onTodas(v === true)} />Mostrar notas de todos os postos</label>
          </div>
          {analise.anuladas.length > 0 && (
            <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
              {analise.anuladas.map((a) => `NF ${a.nota.numero} (${brl(a.nota.valor_total)}) foi anulada pela nota de estorno ${a.estornoPor.numero}`).join("; ")} — não entram na soma nem no aumento.
            </p>
          )}
          <div className="overflow-x-auto">
            <Table className="text-xs">
              <TableHeader><TableRow>
                <TableHead>NF</TableHead><TableHead>Emissão</TableHead><TableHead>Quinzena coberta</TableHead><TableHead className="text-right">Valor da nota</TableHead>
                <TableHead className="text-right">{produto} (L)</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead className="text-right">Aumento vs NF anterior</TableHead><TableHead className="text-right">Aumento acumulado</TableHead>
                <TableHead className="text-right">No sistema (mesmo posto)</TableHead><TableHead className="text-right">Diferença</TableHead><TableHead>Conferência</TableHead><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {[...analise.notas].sort((a, b) => a.emissao.localeCompare(b.emissao) || a.numero - b.numero).map((n) => {
                  const e = evo.get(n.chave); const c = conf.get(n.chave); const per = periodoPresumido(n.emissao);
                  const anulada = analise.anuladas.some((a) => a.nota.chave === n.chave);
                  return (
                    <TableRow key={n.chave} className={anulada || n.estorno ? "text-muted-foreground line-through decoration-muted-foreground/50" : ""}>
                      <TableCell className="whitespace-nowrap font-medium">{n.numero}{n.estorno && <Badge variant="outline" className="ml-1 no-underline">estorno</Badge>}</TableCell>
                      <TableCell className="whitespace-nowrap">{dataBr(n.emissao)}</TableCell>
                      <TableCell className="whitespace-nowrap">{dataBr(per.inicio).slice(0, 5)} a {dataBr(per.fim).slice(0, 5)}/{per.fim.slice(2, 4)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{brl(n.valor_total)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{e ? nf(e.quantidade, 1) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{e ? nf(e.preco, 4) : "—"}</TableCell>
                      <TableCell className={`whitespace-nowrap text-right ${e?.variacaoAnterior && e.variacaoAnterior > 0 ? "text-destructive" : ""}`}>{e ? pct(e.variacaoAnterior, true) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium">{e ? pct(e.variacaoAcumulada, true) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{c ? (c.sistema.lancamentos ? brl(c.sistema.valor) : "sem lançamentos") : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{c && c.sistema.lancamentos ? brl(c.diferenca) : "—"}</TableCell>
                      <TableCell className="min-w-40">
                        {c ? <><Badge variant={c.situacao === "confere" ? "secondary" : c.situacao === "diferenca" ? "destructive" : "outline"}>{c.situacao === "confere" ? "Confere" : c.situacao === "diferenca" ? `Diferença ${pct(c.diferencaPct, true)}` : c.situacao === "parcial" ? "Sistema incompleto" : "Sem lançamentos"}</Badge>
                          {c.quinzenaQueBate && <div className="mt-1 text-muted-foreground">Bate com {dataBr(c.quinzenaQueBate.inicio).slice(0, 5)} a {dataBr(c.quinzenaQueBate.fim).slice(0, 5)} ({brl(c.quinzenaQueBate.valor)})</div>}</> : anulada ? "Anulada" : n.estorno ? "Estorno" : "—"}
                      </TableCell>
                      <TableCell><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Abrir PDF da NF ${n.numero}`} disabled={!n.arquivo_path} onClick={() => abrir(n.arquivo_path)}><FileText className="h-4 w-4" /></Button></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">Quinzena coberta: nota emitida até o dia 10 = 2ª quinzena do mês anterior; depois do dia 10 = 1ª quinzena do mês. "No sistema" soma os abastecimentos de todos os contratos lançados no mesmo posto nessa quinzena; diferença acima de 1% é apontada; abaixo da metade do valor da nota aparece como "Sistema incompleto" (lançamentos ainda não cadastrados).</p>
        </>
      )}

      <Dialog open={!!lidas} onOpenChange={(o) => !o && setLidas(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Notas lidas</DialogTitle>
            <DialogDescription>Confira antes de salvar. Notas já cadastradas são ignoradas (a chave de acesso é única).</DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] overflow-auto">
            <Table className="text-xs">
              <TableHeader><TableRow><TableHead>NF</TableHead><TableHead>Emissão</TableHead><TableHead>Emitente</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Itens</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
              <TableBody>
                {(lidas ?? []).map((l, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{l.nota?.numero ?? l.nome}</TableCell>
                    <TableCell>{dataBr(l.nota?.emissao ?? null)}</TableCell>
                    <TableCell>{l.nota ? `${l.nota.emitente_nome ?? ""} · ${formatarCnpj(l.nota.emitente_cnpj)}` : "—"}</TableCell>
                    <TableCell className="text-right">{l.nota ? brl(l.nota.valor_total) : "—"}</TableCell>
                    <TableCell>{l.nota?.itens.length ?? "—"}</TableCell>
                    <TableCell>
                      {l.erro ? <span className="text-destructive">{l.erro}</span> : l.jaExiste ? <Badge variant="outline">Já cadastrada</Badge> : l.nota?.estorno ? <Badge variant="outline">Estorno</Badge> : <Badge variant="secondary">Nova</Badge>}
                      {l.avisos.length > 0 && <div className="mt-1 text-warning-foreground">{l.avisos.join(" ")}</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLidas(null)}>Cancelar</Button>
            <Button disabled={salvando || !(lidas ?? []).some((l) => l.nota && !l.jaExiste)} onClick={salvar}>
              {salvando ? "Salvando…" : `Salvar ${(lidas ?? []).filter((l) => l.nota && !l.jaExiste).length} nota(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function Resumo({ titulo, valor, sub, destaque }: { titulo: string; valor: string; sub?: string; destaque?: boolean }) {
  return (
    <div className={`rounded-md border p-3 ${destaque ? "border-primary/40 bg-primary/5" : ""}`}>
      <div className="text-xs text-muted-foreground">{titulo}</div>
      <div className={`font-display text-xl font-semibold ${destaque ? "text-primary" : ""}`}>{valor}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
