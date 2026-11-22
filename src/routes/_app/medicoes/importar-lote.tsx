import { createFileRoute, Link } from "@tanstack/react-router";
import { PaginaInterna } from "@/components/PaginaInterna";
import { CarregandoInline } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, FileText, FolderUp, Loader2, Trash2, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
const MedicaoCompletaImportDialog = lazy(() => import("@/components/MedicaoCompletaImportDialog").then((m) => ({ default: m.MedicaoCompletaImportDialog })));
import { applyBmmPdfToMeasurement } from "@/lib/measurement-automation.functions";
import { conferirBmm, groupPdfLines, parseNorautoBmm, valorDoBmm, type BmmFinding, type NorautoBmm } from "@/lib/norauto-bmm-pdf";
import { acharContrato, acharMedicao, bmJaLancado, falhasPendentes, type EventoFalha, competenciaDoBmm, situacaoLinha, type ContratoLote, type MedicaoLote } from "@/lib/bm-lote";
import { brl } from "@/lib/panel-filters";
import { ehBlueFleet } from "@/lib/bluefleet-fatura";
import { ImportarFaturaLocacao } from "@/components/frota/ImportarFaturaLocacao";
import { completarBmPeloNome, lerDocumentoAwa, textoDasLinhas, type AwaDoc } from "@/lib/awa-bm";
import { AwaLote } from "@/components/medicoes/AwaLote";
import { HistoricoLote } from "@/components/medicoes/HistoricoLote";
import { BmmHistoricoLote } from "@/components/medicoes/BmmHistoricoLote";
import { ConferenciaPlanilhaLote } from "@/components/medicoes/ConferenciaPlanilhaLote";
import { retirarArquivoBmm } from "@/lib/bm-arquivo-pendente";
import { PreviaBmmDialog } from "@/components/medicoes/PreviaBmmDialog";
import { mensagemErroPdfBmm } from "@/components/medicoes/bmm-pdf-mensagem";
import { contarDivergencias, registrarEventoLote, sha256Arquivo, type EventoLote } from "@/lib/bm-lote-historico";

/** Traduz erros do banco/servidor em motivo claro para o usuário. */
function motivoFalhaBmm(e: unknown, etapa: "leitura" | "criar_medicao" | "lancamento"): { motivo: string; codigo: string } {
  const raw = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e ?? "");
  const t = raw.toLowerCase();
  if (/row-level security|permission denied|42501|não autorizado|unauthorized/.test(t)) return { codigo: "sem_permissao", motivo: "Sem permissão: seu perfil ou filial não tem acesso de escrita a este contrato." };
  if (/duplicate key|23505|already exists|já existe/.test(t)) return { codigo: "duplicado", motivo: etapa === "criar_medicao" ? "Já existe uma medição deste mês no contrato. Atualize a página e escolha-a na lista." : "Este boletim já foi lançado nesta medição." };
  if (/status|aprovad|enviad|bloquead/.test(t)) return { codigo: "status_medicao", motivo: `A medição não aceita alterações no status atual (só rascunho ou reaberta). Detalhe: ${raw}` };
  if (/failed to fetch|network|timeout/.test(t)) return { codigo: "conexao", motivo: "Falha de conexão. Verifique a internet e tente novamente." };
  if (/null value|23502|not-null/.test(t)) return { codigo: "campo_obrigatorio", motivo: `Falta um dado obrigatório no boletim (período, competência ou valor). Detalhe: ${raw}` };
  return { codigo: "outro", motivo: raw || (etapa === "leitura" ? "Não foi possível ler o PDF." : "Falha ao salvar.") };
}

function trackFalha(etapa: string, codigo: string) {
  window.__lovableEvents?.track?.("project.bm_importacao_falhou", { modelo: "bmm", etapa, codigo });
}

export const Route = createFileRoute("/_app/medicoes/importar-lote")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Importar BMs em lote | Norauto" },
      { name: "description", content: "Envie de uma vez os boletins de medição (PDF ou planilha) de vários contratos e lance cada um na medição do mês." },
      { property: "og:title", content: "Importar BMs em lote | Norauto" },
      { property: "og:description", content: "Vários boletins de medição conferidos e lançados de uma vez." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Estado = "lendo" | "lido" | "erro" | "lancando" | "lancado";
type Linha = {
  key: string;
  file: File;
  tipo: "pdf" | "excel";
  estado: Estado;
  erro?: string;
  bmm?: NorautoBmm;
  awa?: AwaDoc;
  bluefleet?: boolean;
  sha?: string;
  competencia: string | null;
  contractId: string | null;
  motivoContrato: string;
  measurementId: string | null;
};
type Resolucao = { medicao: MedicaoLote | null; findings: BmmFinding[]; pronto: boolean; motivo: string };

const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
const isExcel = (f: File) => /\.(xlsx|xlsm)$/i.test(f.name);
const MAX_ARQUIVOS = 60;

function Page() {
  const { isAnyRole } = useAuth();
  const podeHistorico = isAnyRole(["admin", "gerente_geral"]);
  const pode = isAnyRole(["admin", "gestor", "fiscal"]) || podeHistorico;
  const [modoHistorico, setModoHistorico] = useState(false);
  const qc = useQueryClient();
  const applyPdf = useServerFn(applyBmmPdfToMeasurement);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [resol, setResol] = useState<Record<string, Resolucao>>({});
  const [lancando, setLancando] = useState(false);
  const [excelAberto, setExcelAberto] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [loteId] = useState(() => crypto.randomUUID());
  const conferidos = useRef(new Set<string>());
  const falhas = useQuery({
    queryKey: ["lote-falhas-pendentes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("bm_lote_eventos").select("created_at,acao,arquivo_sha256,arquivo_nome,contract_id,competencia,detalhe")
        .eq("tipo_documento", "bmm_pdf").order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return falhasPendentes((data ?? []) as EventoFalha[]);
    },
  });
  const falhasRef = useRef<Map<string, EventoFalha>>(new Map());
  falhasRef.current = new Map((falhas.data ?? []).map((f) => [f.arquivo_sha256, f]));
  const ev = useCallback((l: Linha, e: Omit<EventoLote, "lote_id" | "arquivo_nome" | "arquivo_sha256" | "tipo_documento"> & { tipo_documento?: string }) => {
    if (!l.sha) return;
    void registrarEventoLote({ lote_id: loteId, arquivo_nome: l.file.name, arquivo_sha256: l.sha, tipo_documento: l.awa ? `awa_${l.awa.tipo}` : l.tipo === "pdf" ? "bmm_pdf" : "planilha", ...e })
      .then(() => qc.invalidateQueries({ queryKey: ["bm-lote-eventos"] }));
  }, [loteId, qc]);

  const contratos = useQuery({
    queryKey: ["lote-contratos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts")
        .select("id,numero_contrato,cod_sap,cnpj,contratada").order("contratada");
      if (error) throw error;
      return (data ?? []) as ContratoLote[];
    },
  });

  const patch = useCallback((key: string, p: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l))), []);

  const lerPdf = useCallback(async (l: Linha, lista: ContratoLote[]) => {
    try {
      const sha = await sha256Arquivo(l.file);
      l = { ...l, sha }; patch(l.key, { sha });
      const anterior = falhasRef.current.get(sha);
      if (anterior) {
        toast.info(`${l.file.name}: reprocessando falha anterior — ${anterior.detalhe ?? "sem detalhe"}`);
        window.__lovableEvents?.track?.("project.bm_reprocessado", { modelo: "bmm" });
      }
      const { readPdfTextItems } = await import("@/lib/bm-file-reader");
      const items = await readPdfTextItems(l.file);
      if (items.length < 10) throw new Error("PDF sem texto legível (escaneado). Use a Conferência de BM (IA).");
      const linhasPdf = groupPdfLines(items);
      const bmm = parseNorautoBmm(linhasPdf);
      if (!bmm) {
        const texto = textoDasLinhas(linhasPdf);
        if (ehBlueFleet(texto)) {
          patch(l.key, { estado: "lido", bluefleet: true });
          ev(l, { acao: "identificado", competencia: null, valor: null, detalhe: "Fatura de locação Blue Fleet · lançar períodos pagos por veículo" });
          return;
        }
        const lido = lerDocumentoAwa(texto);
        const awa = lido ? completarBmPeloNome(lido, l.file.name) : null;
        if (awa) {
          patch(l.key, { estado: "lido", awa });
          ev({ ...l, awa }, { acao: "identificado", competencia: null, valor: awa.valor, detalhe: `Modelo Alcoa (AWA) · ${awa.tipo}${awa.numero ? ` ${awa.numero}` : ""}${awa.oc ? ` · OC ${awa.oc}` : ""}` });
          window.__lovableEvents?.track?.("project.bm_documento_identificado", { modelo: "awa", tipo: awa.tipo });
          return;
        }
        throw new Error("O PDF não segue o modelo do BMM Norauto nem o modelo Alcoa (AWA).");
      }
      const m = acharContrato(bmm, lista);
      patch(l.key, { estado: "lido", bmm, competencia: competenciaDoBmm(bmm), contractId: m.contrato?.id ?? null, motivoContrato: m.motivo });
      ev(l, { acao: "identificado", contract_id: m.contrato?.id ?? null, competencia: competenciaDoBmm(bmm), valor: valorDoBmm(bmm), detalhe: `BMM Norauto ${bmm.bmNumero || ""} · ${m.motivo}` });
      window.__lovableEvents?.track?.("project.bm_documento_identificado", { modelo: "bmm", tipo: "bm", contrato_identificado: !!m.contrato });
    } catch (e) {
      const f = motivoFalhaBmm(e, "leitura");
      ev(l, { acao: "falhou", detalhe: f.motivo });
      patch(l.key, { estado: "erro", erro: f.motivo });
      trackFalha("leitura", f.codigo);
    }
  }, [patch, ev]);

  const adicionar = (files: FileList | File[]) => {
    const lista = contratos.data ?? [];
    const novos: Linha[] = [];
    for (const file of Array.from(files)) {
      if (linhas.length + novos.length >= MAX_ARQUIVOS) { toast.warning(`Máximo de ${MAX_ARQUIVOS} arquivos por lote.`); break; }
      if (linhas.some((l) => l.file.name === file.name && l.file.size === file.size)) continue;
      const tipo = isPdf(file) ? "pdf" : isExcel(file) ? "excel" : null;
      if (!tipo) { toast.error(`${file.name}: use PDF, .xlsx ou .xlsm.`); continue; }
      novos.push({
        key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
        file, tipo, estado: tipo === "pdf" ? "lendo" : "lido",
        competencia: null, contractId: null, measurementId: null,
        motivoContrato: tipo === "excel" ? "Escolha o contrato da planilha" : "",
      });
    }
    setLinhas((ls) => [...ls, ...novos]);
    if (novos.length) window.__lovableEvents?.track?.("project.bm_lote_enviado", { arquivos: novos.length, pdfs: novos.filter((n) => n.tipo === "pdf").length, planilhas: novos.filter((n) => n.tipo === "excel").length });
    for (const n of novos) if (n.tipo === "excel") void sha256Arquivo(n.file).then((sha) => {
      patch(n.key, { sha });
      ev({ ...n, sha }, { acao: "identificado", detalhe: "Planilha QQP / rateio" });
      window.__lovableEvents?.track?.("project.bm_documento_identificado", { modelo: "planilha", tipo: "planilha" });
    });
    // Lê os PDFs um de cada vez para não travar o navegador.
    void (async () => { for (const l of novos) if (l.tipo === "pdf") await lerPdf(l, lista); })();
  };

  // Arquivo vindo da Conferência de BM (IA): entra no lote assim que os contratos carregam.
  useEffect(() => {
    if (!contratos.data) return;
    const f = retirarArquivoBmm();
    if (f) adicionar([f]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contratos.data]);

  const onResolve = useCallback((key: string, r: Resolucao) => setResol((s) => ({ ...s, [key]: r })), []);
  useEffect(() => {
    for (const l of linhas) {
      const r = resol[l.key];
      if (l.tipo !== "pdf" || l.awa || !l.bmm || !l.sha || !r?.medicao || conferidos.current.has(`${l.key}|${r.medicao.id}`)) continue;
      conferidos.current.add(`${l.key}|${r.medicao.id}`);
      const ds = r.findings.map((f) => ({ severidade: f.severidade, mensagem: f.mensagem }));
      ev(l, { acao: "conferido", contract_id: l.contractId, measurement_id: r.medicao.id, competencia: r.medicao.competencia, valor: valorDoBmm(l.bmm), divergencias: ds, detalhe: r.motivo });
      const c = contarDivergencias(ds);
      if (c.criticas + c.alertas) window.__lovableEvents?.track?.("project.bm_divergencias_encontradas", { modelo: "bmm", ...c });
    }
  }, [linhas, resol, ev]);
  const remover = (key: string) => {
    setLinhas((ls) => ls.filter((l) => l.key !== key));
    setResol((s) => { const n = { ...s }; delete n[key]; return n; });
  };

  const prontos = linhas.filter((l) => l.tipo === "pdf" && l.estado === "lido" && resol[l.key]?.pronto);
  const totalProntos = prontos.reduce((s, l) => s + (l.bmm ? valorDoBmm(l.bmm) : 0), 0);
  const resumo = useMemo(() => ({
    total: linhas.length,
    lancados: linhas.filter((l) => l.estado === "lancado").length,
    pendentes: linhas.filter((l) => !l.awa && !l.bluefleet && l.estado !== "lancado" && !(l.tipo === "pdf" && resol[l.key]?.pronto)).length,
  }), [linhas, resol]);

  const lancarProntos = async () => {
    if (!prontos.length) {
      const bloqueados = linhas.filter((l) => l.tipo === "pdf" && !l.awa && !l.bluefleet && l.estado !== "lancado");
      const motivos = bloqueados.map((l) => `${l.file.name}: ${l.erro || resol[l.key]?.motivo || (!l.contractId ? "contrato não identificado" : "escolha o mês da medição")}`);
      toast.error(motivos.length ? `Nenhum boletim pronto. ${motivos.slice(0, 3).join(" · ")}` : "Nenhum boletim BMM na lista para lançar.");
      trackFalha("lancamento", "nada_pronto");
      return;
    }
    setLancando(true);
    let ok = 0;
    for (const l of prontos) {
      const r = resol[l.key];
      if (!r?.medicao || !l.bmm) continue;
      patch(l.key, { estado: "lancando" });
      try {
        await applyPdf({ data: { measurementId: r.medicao.id, fileName: l.file.name, bmm: l.bmm } });
        patch(l.key, { estado: "lancado", erro: undefined });
        ok++;
        ev(l, { acao: "lancado", detalhe: `BMM Norauto ${l.bmm.bmNumero || ""}`, contract_id: l.contractId, measurement_id: r.medicao.id, competencia: r.medicao.competencia, valor: valorDoBmm(l.bmm), divergencias: r.findings.map((f) => ({ severidade: f.severidade, mensagem: f.mensagem })) });
        window.__lovableEvents?.track?.("project.bm_medicao_lancada", { modelo: "bmm", documentos: 1 });
        void qc.invalidateQueries({ queryKey: ["bm-pdf-demonstrativo", r.medicao.id] });
      } catch (e) {
        const f = motivoFalhaBmm(e, "lancamento");
        patch(l.key, { estado: "lido", erro: f.motivo });
        ev(l, { acao: "falhou", contract_id: l.contractId, measurement_id: r.medicao.id, competencia: r.medicao.competencia, detalhe: f.motivo });
        trackFalha("lancamento", f.codigo);
      }
    }
    setLancando(false);
    void qc.invalidateQueries({ queryKey: ["lote-meds"] });
    void qc.invalidateQueries({ queryKey: ["lote-lancados"] });
    void qc.invalidateQueries({ queryKey: ["lote-falhas-pendentes"] });
    if (ok) toast.success(`${ok} boletim(ns) lançado(s) nas medições.`);
    if (ok < prontos.length) toast.error(`${prontos.length - ok} boletim(ns) não foram lançados. Veja o motivo na lista.`);
  };

  if (!pode) {
    return <Card className="p-6 text-sm text-muted-foreground">Somente fiscal, gestor ou administrador podem importar boletins.</Card>;
  }
  if (contratos.isError) return <QueryErrorCard error={contratos.error} onRetry={() => contratos.refetch()} />;

  const linhaExcel = linhas.find((l) => l.key === excelAberto);
  const medExcel = linhaExcel ? resol[linhaExcel.key]?.medicao : null;

  return (
    <PaginaInterna
      embutida
      icone={FolderUp}
      titulo="Importar BMs em lote"
      descricao={<>
          Envie os boletins de vários contratos de uma vez. Os PDFs no modelo BMM Norauto são identificados pelo número do
          contrato e pelo mês, conferidos e lançados juntos. As planilhas detalhadas (QQP e rateio) entram na lista e
          são conferidas uma a uma, sem sair desta tela.
      </>}
    >

      <Card
        className="flex flex-col items-center gap-3 border-2 border-dashed p-8 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.length) adicionar(e.dataTransfer.files); }}
      >
        <FolderUp className="h-10 w-10 text-primary" />
        <div className="font-semibold">Arraste os arquivos aqui</div>
        <div className="text-xs text-muted-foreground">PDF do BMM Norauto ou do modelo Alcoa (BM, release, fatura, NFS-e), .xlsx ou .xlsm — até {MAX_ARQUIVOS} por lote</div>
        <input
          ref={inputRef} type="file" multiple accept=".pdf,.xlsx,.xlsm,application/pdf" className="hidden"
          onChange={(e) => { if (e.target.files?.length) adicionar(e.target.files); e.target.value = ""; }}
        />
        <Button onClick={() => inputRef.current?.click()} disabled={contratos.isLoading}>
          <Upload className="mr-1.5 h-4 w-4" />Escolher arquivos
        </Button>
      </Card>

      {podeHistorico && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={modoHistorico} onChange={(e) => setModoHistorico(e.target.checked)} />
          Modo histórico: os BMMs de meses já faturados entram como medição aprovada e servem de base para os próximos
        </label>
      )}
      {modoHistorico && (
        <BmmHistoricoLote loteId={loteId} contratos={contratos.data ?? []}
          arquivos={linhas.filter((l) => l.tipo === "pdf" && !l.awa && l.bmm && l.sha && l.estado !== "lendo" && l.estado !== "erro")
            .map((l) => ({ key: l.key, nome: l.file.name, sha: l.sha!, bmm: l.bmm!, contractId: l.contractId, competencia: l.competencia }))} />
      )}

      {(falhas.data?.length ?? 0) > 0 && (
        <Card className="space-y-1 border-warning p-4 text-xs">
          <div className="text-sm font-semibold">Reprocessar {falhas.data!.length} BMM com falha</div>
          <div className="text-muted-foreground">Depois de resolver o motivo, envie o mesmo arquivo de novo acima. Ele é reconhecido, conferido outra vez e, se já tiver sido lançado na medição, não é lançado de novo.</div>
          <ul className="space-y-2">{falhas.data!.slice(0, 6).map((f) => <li key={f.arquivo_sha256} className="break-words"><strong>{f.arquivo_nome}</strong> · {f.competencia ?? "—"} · <span className="text-destructive">{mensagemErroPdfBmm(f.detalhe ?? "falha")}</span></li>)}</ul>
        </Card>
      )}

      {linhas.filter((l) => l.bluefleet).map((l) => <ImportarFaturaLocacao key={l.key} arquivo={l.file} />)}
      <AwaLote arquivos={linhas.filter((l) => l.awa).map((l) => ({ key: l.key, file: l.file, doc: l.awa! }))} contratos={contratos.data ?? []}
        onRemover={(keys) => setLinhas((ls) => ls.filter((l) => !keys.includes(l.key)))} loteId={loteId} leituraConcluida={linhas.every((l) => l.estado !== "lendo")}
        shas={Object.fromEntries(linhas.filter((l) => l.sha).map((l) => [l.key, l.sha!]))} />

      {linhas.some((l) => !l.awa && !l.bluefleet) && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge variant="secondary">{resumo.total} arquivo(s)</Badge>
              <Badge className="bg-success text-success-foreground">{resumo.lancados} lançado(s)</Badge>
              <Badge variant="outline">{prontos.length} pronto(s) · {brl(totalProntos)}</Badge>
              {resumo.pendentes > 0 && <Badge variant="outline" className="border-warning text-warning-foreground">{resumo.pendentes} precisam de atenção</Badge>}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" disabled={lancando} onClick={() => { setLinhas((ls) => ls.filter((l) => l.estado !== "lancado")); }}>
                Limpar lançados
              </Button>
              <Button disabled={lancando || linhas.length === 0} onClick={lancarProntos}>
                {lancando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
                Lançar {prontos.length} pronto(s)
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Arquivo</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Contrato</TableHead>
                  <TableHead>Medição</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.filter((l) => !l.awa && !l.bluefleet).map((l) => (
                  <LinhaLote
                    key={l.key}
                    linha={l}
                    contratos={contratos.data ?? []}
                    resolucao={resol[l.key]}
                    onResolve={onResolve}
                    onContrato={(id) => patch(l.key, { contractId: id, measurementId: null, motivoContrato: "Escolhido por você" })}
                    onMedicao={(id) => patch(l.key, { measurementId: id })}
                    onBmm={(bmm) => {
                      patch(l.key, { bmm, competencia: competenciaDoBmm(bmm), measurementId: null });
                      ev({ ...l, bmm }, { acao: "conferido", contract_id: l.contractId, competencia: competenciaDoBmm(bmm), valor: valorDoBmm(bmm), detalhe: "Campos do BMM corrigidos na prévia antes de salvar" });
                      window.__lovableEvents?.track?.("project.bm_previa_corrigida", { modelo: "bmm" });
                    }}
                    onAbrirExcel={() => setExcelAberto(l.key)}
                    onConferirPlanilha={(ds, abas) => {
                      const r = resol[l.key];
                      ev(l, { acao: "conferido", contract_id: l.contractId, measurement_id: r?.medicao?.id ?? null, competencia: r?.medicao?.competencia ?? null, divergencias: ds, detalhe: abas || null });
                      const c = contarDivergencias(ds);
                      if (c.criticas + c.alertas) window.__lovableEvents?.track?.("project.bm_divergencias_encontradas", { modelo: "planilha", ...c });
                    }}
                    onRemover={() => remover(l.key)}
                    bloqueado={lancando}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {linhaExcel && medExcel && linhaExcel.contractId && (
        <Suspense fallback={null}><MedicaoCompletaImportDialog
          key={linhaExcel.key}
          measurementId={medExcel.id}
          contractId={linhaExcel.contractId}
          competencia={medExcel.competencia}
          initialFile={linhaExcel.file}
          hideTrigger
          open
          onOpenChange={(v) => { if (!v) setExcelAberto(null); }}
          onImported={() => {
            patch(linhaExcel.key, { estado: "lancado", erro: undefined });
            ev(linhaExcel, { acao: "lancado", contract_id: linhaExcel.contractId, measurement_id: medExcel.id, competencia: medExcel.competencia, detalhe: "Planilha conferida e importada no diálogo de medição completa" });
            window.__lovableEvents?.track?.("project.bm_medicao_lancada", { modelo: "planilha", documentos: 1 });
          }}
        /></Suspense>
      )}

      <HistoricoLote shas={[...new Set(linhas.map((l) => l.sha).filter((x): x is string => !!x))]} />

      <p className="text-xs text-muted-foreground">
        Cada boletim passa pelas mesmas conferências da importação individual; divergências críticas bloqueiam o lançamento.
        Os valores lançados seguem o fluxo normal de aprovação. Veja as medições em <Link to="/medicoes" className="underline">Acompanhamento</Link>.
      </p>
    </PaginaInterna>
  );
}

function LinhaLote(props: {
  linha: Linha;
  contratos: ContratoLote[];
  resolucao: Resolucao | undefined;
  onResolve: (key: string, r: Resolucao) => void;
  onContrato: (id: string) => void;
  onMedicao: (id: string) => void;
  onBmm: (bmm: NorautoBmm) => void;
  onAbrirExcel: () => void;
  onConferirPlanilha: (ds: { severidade: string; mensagem: string }[], abas: string) => void;
  onRemover: () => void;
  bloqueado: boolean;
}) {
  const { linha: l, contratos, resolucao, onResolve } = props;
  const contrato = contratos.find((c) => c.id === l.contractId) ?? null;

  const meds = useQuery({
    queryKey: ["lote-meds", l.contractId],
    enabled: !!l.contractId,
    queryFn: async () => {
      const { data, error } = await supabase.from("measurements")
        .select("id,contract_id,competencia,status,periodo_inicio,periodo_fim")
        .eq("contract_id", l.contractId!).order("periodo_fim", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const lancados = useQuery({
    queryKey: ["lote-lancados", l.contractId],
    enabled: !!l.contractId,
    queryFn: async () => {
      const { data, error } = await supabase.from("bm_lote_eventos")
        .select("acao,arquivo_sha256,measurement_id,detalhe").eq("contract_id", l.contractId!).in("acao", ["identificado", "lancado"]);
      if (error) throw error;
      const rows = data ?? [];
      const numPorSha = new Map<string, string>();
      for (const e of rows) { const m = /BMM Norauto\s+([\d/]+)/.exec(e.detalhe ?? ""); if (m?.[1]) numPorSha.set(e.arquivo_sha256 ?? "", m[1]); }
      return rows.filter((e) => e.acao === "lancado").map((e) => ({ ...e, bm_numero: numPorSha.get(e.arquivo_sha256 ?? "") ?? null }));
    },
  });

  const filiaisNorauto = useQuery({
    queryKey: ["lote-cnpjs-norauto"],
    queryFn: async () => { const { data, error } = await supabase.from("filiais").select("cnpj"); if (error) throw error; return (data ?? []).map((f) => f.cnpj); },
    staleTime: 600_000,
  });

  const calc = useMemo<Resolucao>(() => {
    if (l.estado === "lendo" || l.estado === "erro") return { medicao: null, findings: [], pronto: false, motivo: "" };
    const lista = (meds.data ?? []) as (MedicaoLote & { periodo_inicio: string })[];
    let medicao: (MedicaoLote & { periodo_inicio: string }) | null = null;
    let motivo = "";
    if (l.measurementId) medicao = lista.find((m) => m.id === l.measurementId) ?? null;
    else if (l.contractId && l.tipo === "pdf") {
      const r = acharMedicao(l.contractId, l.competencia, lista);
      medicao = r.medicao as typeof medicao;
      motivo = r.medicao ? "" : r.motivo;
    }
    const findings = l.bmm && medicao && contrato
      ? conferirBmm(l.bmm, {
        cnpjsNorauto: filiaisNorauto.data ?? [],
        numeroContrato: contrato.numero_contrato, codSap: contrato.cod_sap, cnpj: contrato.cnpj,
        competencia: medicao.competencia, periodoInicio: medicao.periodo_inicio, periodoFim: medicao.periodo_fim,
      })
      : [];
    const jaImportado = l.tipo === "pdf" && l.estado !== "lancado" && bmJaLancado({ sha: l.sha ?? null, bmNumero: l.bmm?.bmNumero ?? null, measurementId: medicao?.id ?? null }, lancados.data ?? []);
    const s = situacaoLinha({ medicao, criticas: findings.filter((f) => f.severidade === "critica").length, jaImportado });
    return { medicao, findings, pronto: l.tipo === "pdf" && s.pronto, motivo: motivo || s.motivo };
  }, [l, meds.data, contrato, lancados.data, filiaisNorauto.data]);

  useEffect(() => { onResolve(l.key, calc); }, [calc, l.key, onResolve]);
  const r = resolucao ?? calc;
  const criticas = r.findings.filter((f) => f.severidade === "critica");
  const alertas = r.findings.filter((f) => f.severidade === "alerta");
  const valor = l.bmm ? valorDoBmm(l.bmm) : null;
  const travado = props.bloqueado || l.estado === "lancando" || l.estado === "lancado";
  const [criando, setCriando] = useState(false);

  return (
    <TableRow className="align-top">
      <TableCell className="max-w-[240px]">
        <div className="flex items-start gap-2">
          {l.tipo === "pdf" ? <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-success" />}
          <div className="min-w-0">
            <div className="truncate text-sm font-medium" title={l.file.name}>{l.file.name}</div>
            {l.bmm && <div className="text-xs text-muted-foreground">BMM {l.bmm.bmNumero || "—"} · {l.competencia ?? "mês ?"}</div>}
            {l.tipo === "excel" && <div className="text-xs text-muted-foreground">Planilha QQP / rateio</div>}
          </div>
        </div>
      </TableCell>
      <TableCell className="min-w-[240px] text-xs">
        {l.estado === "erro" && <div role="alert" className="max-w-lg space-y-2 break-words"><span className="flex items-start gap-1 text-destructive"><XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{mensagemErroPdfBmm(l.erro)}</span></span><Link to="/medicoes/conferencia-ia" className="inline-flex min-h-10 items-center font-medium text-primary underline">Abrir Conferência de BM (IA)</Link></div>}
        {l.estado === "lancando" && <span className="flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lançando…</span>}
        {l.estado === "lancado" && (
          <span className="flex items-center gap-1 font-medium text-success"><CheckCircle2 className="h-3.5 w-3.5" />Lançado
            {r.medicao && <Link to="/medicoes/$id" params={{ id: r.medicao.id }} className="ml-1 underline">abrir</Link>}
          </span>
        )}
        {l.estado === "lido" && (
          <div className="space-y-1">
            {l.tipo === "excel" ? (
              r.medicao && r.motivo === "Pronto para lançar"
                ? <Button size="sm" variant="outline" className="h-7 text-xs" onClick={props.onAbrirExcel}>Conferir e lançar</Button>
                : <span className="text-muted-foreground">{r.motivo || "Escolha o contrato e a medição"}</span>
            ) : null}
            {l.tipo === "excel" && <ConferenciaPlanilhaLote file={l.file} competencia={r.medicao?.competencia ?? null} onConferido={props.onConferirPlanilha} />}
            {l.tipo === "excel" ? null : r.pronto ? (
              <span className="font-medium text-success">Pronto para lançar</span>
            ) : (
              <span className="text-warning-foreground">{r.motivo}</span>
            )}
            {l.tipo === "pdf" && !r.medicao && l.contractId && l.competencia && l.bmm?.periodoInicio && l.bmm?.periodoFim && meds.data
              && !meds.data.some((m) => (m.competencia ?? "").toUpperCase() === l.competencia!.toUpperCase()) && (
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={travado || criando} onClick={async () => {
                setCriando(true);
                const { data: u } = await supabase.auth.getUser();
                const { data: nova, error } = await supabase.from("measurements").insert({
                  contract_id: l.contractId!, competencia: l.competencia!, periodo_inicio: l.bmm!.periodoInicio!, periodo_fim: l.bmm!.periodoFim!,
                  status: "rascunho", valor_bruto: 0, valor_glosa: 0, valor_glosa_sla: 0, valor_liquido: 0,
                  observacoes: `Criada na importação em lote a partir do BMM ${l.bmm!.bmNumero ?? ""} (período do boletim).`, created_by: u.user?.id ?? null,
                } as never).select("id").single();
                setCriando(false);
                if (error || !nova) {
                  const f = motivoFalhaBmm(error ?? new Error("O banco não devolveu a medição criada."), "criar_medicao");
                  toast.error(`Não foi possível criar a medição ${l.competencia}: ${f.motivo}`);
                  trackFalha("criar_medicao", f.codigo);
                  return;
                }
                toast.success(`Medição ${l.competencia} criada.`);
                window.__lovableEvents?.track?.("project.bm_medicao_criada", { modelo: "bmm", origem: "importacao_lote" });
                await meds.refetch();
                props.onMedicao((nova as { id: string }).id);
              }}>{criando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}Criar medição {l.competencia}</Button>
            )}
            {l.tipo === "pdf" && l.bmm && <PreviaBmmDialog bmm={l.bmm} disabled={travado} onSalvar={props.onBmm} />}
            {criticas.map((f, i) => <div key={`c${i}`} className="text-destructive">• {f.mensagem}</div>)}
            {alertas.map((f, i) => <div key={`a${i}`} className="text-muted-foreground">• {f.mensagem}</div>)}
            {l.erro && <div className="text-destructive">• {l.erro}</div>}
          </div>
        )}
      </TableCell>
      <TableCell className="min-w-[220px]">
        {l.estado === "lendo" ? <span className="text-xs text-muted-foreground">Lendo…</span> : l.estado === "erro" ? null : (
          <div className="space-y-1">
            <Select value={l.contractId ?? ""} onValueChange={props.onContrato} disabled={travado}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Escolha o contrato" /></SelectTrigger>
              <SelectContent>
                {contratos.map((c) => (
                  <SelectItem key={c.id} value={c.id} className="text-xs">
                    {c.numero_contrato ?? "s/ nº"} · {c.contratada ?? "—"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {l.motivoContrato && <div className="text-2xs text-muted-foreground">{l.motivoContrato}</div>}
          </div>
        )}
      </TableCell>
      <TableCell className="min-w-[170px]">
        {l.contractId && l.estado !== "erro" && (
          <Select value={r.medicao?.id ?? ""} onValueChange={props.onMedicao} disabled={travado || meds.isLoading}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder={meds.isLoading ? <CarregandoInline /> : "Escolha o mês"} /></SelectTrigger>
            <SelectContent>
              {(meds.data ?? []).map((m) => (
                <SelectItem key={m.id} value={m.id} className="text-xs">{m.competencia ?? m.periodo_fim} · {m.status.replace(/_/g, " ")}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </TableCell>
      <TableCell className="text-right text-sm font-medium tabular-nums">{valor != null ? brl(valor) : "—"}</TableCell>
      <TableCell>
        <Button size="icon" variant="ghost" className="h-7 w-7" disabled={l.estado === "lancando"} onClick={props.onRemover} aria-label="Remover da lista">
          <Trash2 className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}
