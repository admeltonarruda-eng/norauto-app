import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NativeSelect } from "@/components/ui/native-select";
import { brlValor } from "@/lib/format";
import { buscarTodas } from "@/lib/buscar-todas";
import { contratoDaFatura, criteriosBlueFleet, lerFaturaBlueFleet, placaNorm, type FaturaBlueFleet, type PeriodoRef, type VeiculoRef } from "@/lib/bluefleet-fatura";

/** Lê a fatura de locação do Blue Fleet, cruza com contrato/frota/períodos já pagos e grava só após "Confirmar". */
export function ImportarFaturaLocacao({ arquivo: inicial, onGravado }: { arquivo?: File; onGravado?: () => void }) {
  const qc = useQueryClient();
  const [arquivo, setArquivo] = useState<File | null>(inicial ?? null);
  const [f, setF] = useState<FaturaBlueFleet | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [gravado, setGravado] = useState(false);
  const [contratoId, setContratoId] = useState("");
  const [confirma, setConfirma] = useState(false);

  const contratos = useQuery({ queryKey: ["bf-contratos"], queryFn: async () => (await supabase.from("contracts").select("id,numero_contrato,cnpj,contratada")).data ?? [] });
  const placas = useMemo(() => [...new Set(f?.linhas.map((l) => l.placa) ?? [])], [f]);
  const veiculos = useQuery({ enabled: !!f, queryKey: ["bf-veiculos"], queryFn: () => buscarTodas<VeiculoRef & { placa: string }>((a, b) => supabase.from("manut_veiculos").select("id,placa,contract_id").order("id").range(a, b) as never) });
  const periodos = useQuery({ enabled: placas.length > 0, queryKey: ["bf-periodos", placas.join(",")], queryFn: async () => {
    const { data, error } = await supabase.from("frota_locacao_periodos").select("placa,periodo_inicio,periodo_fim,valor,tipo,fatura_numero,estornado_em").in("placa", placas);
    if (error) throw error; return (data ?? []) as PeriodoRef[];
  } });

  const candidatos = useMemo(() => (f ? contratoDaFatura(f, contratos.data ?? []) : []), [f, contratos.data]);
  useEffect(() => { if (candidatos.length === 1 && !contratoId) setContratoId(candidatos[0]!.id); }, [candidatos, contratoId]);
  const contrato = (contratos.data ?? []).find((c) => c.id === contratoId) ?? null;
  const achados = useMemo(() => (f && arquivo ? criteriosBlueFleet({ f, arquivo: arquivo.name, contrato, candidatos: candidatos.length, veiculos: veiculos.data ?? [], periodos: periodos.data ?? [] }) : []), [f, arquivo, contrato, candidatos.length, veiculos.data, periodos.data]);
  const bloqueia = achados.filter((a) => a.nivel === "bloqueia");
  const porPlaca = useMemo(() => new Map((veiculos.data ?? []).map((v) => [placaNorm(v.placa), v])), [veiculos.data]);

  async function ler(file: File) {
    setLendo(true); setF(null); setGravado(false); setConfirma(false); setContratoId(""); setArquivo(file);
    try {
      const { readPdfTextItems } = await import("@/lib/bm-file-reader");
      const { groupPdfLines } = await import("@/lib/norauto-bmm-pdf");
      const { textoDasLinhas } = await import("@/lib/awa-bm");
      const { sha256Arquivo } = await import("@/lib/bm-lote-historico");
      const texto = textoDasLinhas(groupPdfLines(await readPdfTextItems(file)));
      const lida = lerFaturaBlueFleet(texto);
      if (!lida || !lida.linhas.length) throw new Error("Não reconheci uma fatura de locação do Blue Fleet neste PDF.");
      setF(lida); setSha(await sha256Arquivo(file));
    } catch (e) { toast.error((e as Error).message); } finally { setLendo(false); }
  }
  useEffect(() => { if (inicial) void ler(inicial); }, [inicial]); // eslint-disable-line react-hooks/exhaustive-deps

  async function gravar() {
    if (!f || !contrato) return;
    if (bloqueia.length && !confirma) return toast.error("Confirme as divergências antes de lançar.");
    setSalvando(true);
    try {
      const itens = f.linhas.map((l) => ({ ...l, veiculo_id: porPlaca.get(l.placa)?.id ?? null, fatura_numero: f.numero ?? "?", emissao: f.emissao, vencimento: f.vencimento, arquivo_nome: arquivo?.name, arquivo_sha256: sha }));
      const { data, error } = await supabase.rpc("importar_fatura_locacao", { p_contract: contrato.id, p_itens: itens as never, p_confirmacoes: bloqueia.map((a) => a.motivo) as never });
      if (error) throw error;
      toast.success(`${data} lançamento(s) da fatura ${f.numero} gravado(s). Períodos fechados por veículo.`);
      window.__lovableEvents?.track?.("project.fatura_locacao_importada", { linhas: itens.length, divergencias: achados.length });
      setGravado(true); qc.invalidateQueries({ queryKey: ["bf-periodos"] }); qc.invalidateQueries({ queryKey: ["lucro-veiculos"] }); onGravado?.();
    } catch (e) { toast.error((e as Error).message); } finally { setSalvando(false); }
  }

  const loc = f?.linhas.filter((l) => l.tipo === "locacao") ?? [];
  const reemb = f?.linhas.filter((l) => l.tipo === "reembolso") ?? [];
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Fatura de locação (Blue Fleet){f?.numero ? ` nº ${f.numero}` : ""}</p>
          <p className="text-xs text-muted-foreground">{arquivo?.name ?? "Envie o PDF da fatura gerada pelo Blue Fleet."}</p>
        </div>
        {!inicial && <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent"><Upload className="h-4 w-4" />Escolher PDF<input type="file" accept="application/pdf" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) void ler(x); e.target.value = ""; }} /></label>}
      </div>
      {lendo && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Lendo a fatura…</p>}
      {f && (<>
        <div className="grid gap-2 text-sm sm:grid-cols-4">
          <div><span className="text-muted-foreground">Cliente</span><div className="font-medium">{f.cliente ?? "—"}</div></div>
          <div><span className="text-muted-foreground">Contrato/OC na fatura</span><div className="font-medium">{f.contrato ?? "—"}</div></div>
          <div><span className="text-muted-foreground">Emissão · vencimento</span><div className="font-medium">{f.emissao ?? "—"} · {f.vencimento ?? "—"}</div></div>
          <div><span className="text-muted-foreground">Total</span><div className="font-medium">{brlValor(f.total)}</div></div>
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm">Contrato no sistema
          <NativeSelect className="h-8 w-80" value={contratoId} onChange={(e) => setContratoId(e.target.value)}>
            <option value="">Escolher…</option>
            {(candidatos.length ? candidatos : contratos.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.numero_contrato}</option>)}
          </NativeSelect>
        </label>
        <div className={`space-y-1 rounded border p-3 text-sm ${bloqueia.length ? "border-destructive" : achados.length ? "border-warning" : ""}`}>
          <p className="font-semibold">Validação cruzada: contrato, CNPJ, frota, períodos já pagos, soma, valor habitual e nome do arquivo</p>
          {!achados.length ? <p className="text-xs text-success">Todos os critérios conferem.</p> : (
            <ul className="space-y-0.5 text-xs">{achados.map((a, i) => <li key={i} className={a.nivel === "bloqueia" ? "text-destructive" : "text-warning-foreground"}>{a.nivel === "bloqueia" ? "Conferir: " : "Atenção: "}{a.motivo}</li>)}</ul>
          )}
          {bloqueia.length > 0 && !gravado && <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={confirma} onChange={(e) => setConfirma(e.target.checked)} />Conferi as divergências e confirmo o lançamento</label>}
        </div>
        <div className="max-h-80 overflow-auto rounded border">
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Tipo</TableHead><TableHead>Período</TableHead><TableHead>Descrição</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
            <TableBody>{[...loc, ...reemb].map((l, i) => (
              <TableRow key={i}>
                <TableCell className="font-mono text-xs">{l.placa}{!porPlaca.has(l.placa) && veiculos.data && <Badge variant="destructive" className="ml-1">fora da frota</Badge>}</TableCell>
                <TableCell className="text-xs">{l.tipo === "locacao" ? "Locação" : l.tipo === "adicional" ? "Verba adicional" : `Reembolso ${l.os_numero ?? ""}`}</TableCell>
                <TableCell className="text-xs">{l.periodo_inicio ?? "—"} a {l.periodo_fim ?? "—"}</TableCell>
                <TableCell className="text-xs">{l.tipo === "locacao" ? l.modelo ?? "—" : l.descricao}</TableCell>
                <TableCell className="text-right text-xs">{brlValor(l.valor)}</TableCell>
              </TableRow>))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">{loc.length} locação(ões) · {reemb.length} item(ns) de reembolso · {f?.linhas.filter((l) => l.tipo === "adicional").length ?? 0} verba(s) adicional(is) (retroativo/reajuste). Ao lançar, cada veículo recebe o período pago com o número da fatura; km, contrato e situação do veículo não mudam.</p>
        {gravado ? <p className="text-sm text-success">Fatura lançada.</p> : (
          <Button onClick={gravar} disabled={salvando || !contrato || (bloqueia.length > 0 && !confirma)}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Lançar períodos pagos</Button>
        )}
      </>)}
    </Card>
  );
}
