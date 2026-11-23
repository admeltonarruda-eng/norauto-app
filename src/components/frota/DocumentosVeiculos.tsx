import { Status } from "@/components/dados/StatusPill";
import { useMemo, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { CarregandoInline } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileCheck2, FileText, Paperclip, Pencil, Plus, Search, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { normPlaca } from "@/lib/placa";
import {
  aplicaAoVeiculo, documentoAtual, painelDocumentos, resumoDocumentos, situacaoDocumento, SITUACAO_DOC_LABEL, validadeSugerida, prazoEmMeses, PRAZOS_VALIDADE_MESES, marcoRegua, MARCO_REGUA_LABEL,
  type DocVeiculo, type LinhaDoc, type SituacaoDocVeiculo, type TipoDocVeiculo, type VeiculoDoc,
} from "@/lib/frota-documentos";

const BUCKET = "frota-documentos";
const TIPOS_VEICULO = ["HATCH", "SEDAN", "SUV", "PICK-UP", "UTILITÁRIO", "MINIVAN", "VAN", "MICROÔNIBUS", "ÔNIBUS", "CAMINHÃO", "MOTOCICLETA"];

const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fd = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");

const SIT_CLS: Record<SituacaoDocVeiculo, string> = {
  ok: "bg-success text-success-foreground",
  a_vencer: "bg-warning text-warning-foreground",
  vencido: "bg-destructive text-destructive-foreground",
  faltando: "border border-destructive/40 bg-destructive/10 text-destructive",
  sem_validade: "bg-muted text-muted-foreground",
};
export function SituacaoDocBadge({ s, dias }: { s: SituacaoDocVeiculo; dias?: number | null }) {
  const extra = dias == null ? "" : dias < 0 ? ` há ${-dias} d` : s === "a_vencer" ? ` em ${dias} d` : "";
  const m = s === "faltando" || s === "sem_validade" ? null : marcoRegua(dias ?? null);
  return <span className="inline-flex flex-wrap items-center gap-1"><Status dominio="documento" valor={s} rotulo={`${SITUACAO_DOC_LABEL[s]}${extra}`} />{m && <span className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">{MARCO_REGUA_LABEL[m]}</span>}</span>;
}

export function useDocTipos() {
  return useQuery({
    queryKey: ["frota-doc-tipos"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_doc_tipos").select("*").order("nome");
      if (error) throw error;
      return (data ?? []) as TipoDocVeiculo[];
    },
  });
}

export function useDocsVeiculos() {
  return useQuery({
    queryKey: ["frota-veiculo-docs"],
    queryFn: async () => {
      const out: DocVeiculo[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("frota_veiculo_documentos").select("*").order("created_at").range(from, from + 999);
        if (error) throw error;
        out.push(...((data ?? []) as DocVeiculo[]));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });
}

async function abrirArquivo(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data) return toast.error("Não foi possível abrir o anexo.");
  window.open(data.signedUrl, "_blank", "noopener");
}

/** Aba "Documentos" da Gestão da frota: vencimentos, anexos e tipos manuais. */
export function DocumentosVeiculos({ veiculos }: { veiculos: VeiculoDoc[] }) {
  const tipos = useDocTipos();
  const docs = useDocsVeiculos();
  const hoje = hojeLocal();
  const [busca, setBusca] = useState("");
  const [sit, setSit] = useState<string>("pendentes");
  const [tipoF, setTipoF] = useState<string>("todos");
  const [registrar, setRegistrar] = useState<{ veiculoId?: string; tipoId?: string; editar?: DocVeiculo } | null>(null);
  const [verVeiculo, setVerVeiculo] = useState<VeiculoDoc | null>(null);
  const [gerirTipos, setGerirTipos] = useState(false);

  const linhas = useMemo(() => painelDocumentos(veiculos, tipos.data ?? [], docs.data ?? [], hoje), [veiculos, tipos.data, docs.data, hoje]);
  const resumo = resumoDocumentos(linhas);
  const b = busca.trim().toUpperCase();
  const ordem: Record<SituacaoDocVeiculo, number> = { vencido: 0, faltando: 1, a_vencer: 2, sem_validade: 3, ok: 4 };
  const lista = linhas
    .filter((l) => sit === "todos" || (sit === "pendentes" ? ["vencido", "a_vencer", "faltando"].includes(l.situacao) : l.situacao === sit))
    .filter((l) => tipoF === "todos" || l.tipo.id === tipoF)
    .filter((l) => !b || normPlaca(l.veiculo.placa).includes(normPlaca(b)) || l.tipo.nome.toUpperCase().includes(b) || (l.doc?.numero ?? "").toUpperCase().includes(b))
    .sort((x, y) => ordem[x.situacao] - ordem[y.situacao] || (x.dias ?? -99999) - (y.dias ?? -99999) || x.veiculo.placa.localeCompare(y.veiculo.placa));

  const exportar = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Documentos");
    ws.addRow(["Placa", "Tipo veículo", "Documento", "Nº", "Órgão / emissor", "Emissão", "Validade", "Situação", "Dias", "Obrigatório", "Anexo"]).font = { bold: true };
    for (const l of lista) {
      const row = ws.addRow([l.veiculo.placa, l.veiculo.tipo ?? "", l.tipo.nome, l.doc?.numero ?? "", l.doc?.emissor ?? "", fd(l.doc?.emissao), fd(l.doc?.validade),
        SITUACAO_DOC_LABEL[l.situacao], l.dias ?? "", l.exigido ? "Sim" : "Não", l.doc?.arquivo_nome ?? (l.doc ? "sem anexo" : "")]);
      if (l.situacao === "vencido" || l.situacao === "faltando") row.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE2E2" } }));
    }
    [11, 14, 44, 16, 22, 11, 11, 13, 7, 11, 28].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: lista.length + 1, column: 11 } };
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Documentos dos veículos" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = `documentos-veiculos-${hoje}.xlsx`; a.click(); URL.revokeObjectURL(url);
  };

  if (tipos.error || docs.error) return <Card className="p-4 text-sm text-destructive">Não foi possível carregar os documentos: {(tipos.error ?? docs.error)?.message}</Card>;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Mini l="Vencidos" v={resumo.vencido} cls="text-destructive" onClick={() => setSit("vencido")} />
        <Mini l="A vencer" v={resumo.a_vencer} cls="text-warning" onClick={() => setSit("a_vencer")} />
        <Mini l="Obrigatórios faltando" v={resumo.faltando} cls="text-destructive" onClick={() => setSit("faltando")} />
        <Mini l="Em dia" v={resumo.ok} cls="text-success" onClick={() => setSit("ok")} />
        <Mini l="Conformidade dos obrigatórios" v={`${resumo.conformidade.toLocaleString("pt-BR")}%`} cls="text-primary" onClick={() => setSit("todos")} />
      </div>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar placa, documento ou número" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <Select value={sit} onValueChange={setSit}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pendentes">Pendências (vencidos, a vencer, faltando)</SelectItem>
              {(Object.keys(SITUACAO_DOC_LABEL) as SituacaoDocVeiculo[]).map((k) => <SelectItem key={k} value={k}>{SITUACAO_DOC_LABEL[k]}</SelectItem>)}
              <SelectItem value="todos">Todos</SelectItem>
            </SelectContent>
          </Select>
          <Select value={tipoF} onValueChange={setTipoF}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os documentos</SelectItem>
              {(tipos.data ?? []).filter((t) => t.ativo).map((t) => <SelectItem key={t.id} value={t.id}>{t.nome}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => setGerirTipos(true)}><Settings2 className="mr-1 h-4 w-4" />Tipos de documento</Button>
          <Button variant="outline" onClick={exportar} disabled={!lista.length}><Download className="mr-1 h-4 w-4" />Excel</Button>
          <Button onClick={() => setRegistrar({})}><Plus className="mr-1 h-4 w-4" />Registrar documento</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {lista.length} registro(s). Aparecem os documentos obrigatórios de cada veículo ativo (conforme o tipo do veículo) e qualquer outro documento já lançado.
          O aviso de "a vencer" usa a antecedência de cada tipo de documento.
        </p>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Placa</TableHead><TableHead>Documento</TableHead><TableHead>Nº / emissor</TableHead><TableHead>Emissão</TableHead>
              <TableHead>Validade</TableHead><TableHead>Situação</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(tipos.isLoading || docs.isLoading) && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground"><CarregandoInline /></TableCell></TableRow>}
              {lista.slice(0, 400).map((l) => (
                <TableRow key={`${l.veiculo.id}-${l.tipo.id}`}>
                  <TableCell><button className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => setVerVeiculo(l.veiculo)}>{l.veiculo.placa}</button>
                    <div className="text-3xs text-muted-foreground">{l.veiculo.tipo ?? "tipo não informado"}</div></TableCell>
                  <TableCell className="text-sm">{l.tipo.nome}{!l.exigido && <span className="ml-1 text-xs text-muted-foreground">(manual)</span>}</TableCell>
                  <TableCell className="text-xs">{l.doc?.numero ?? "—"}{l.doc?.emissor && <div className="text-muted-foreground">{l.doc.emissor}</div>}</TableCell>
                  <TableCell className="text-xs">{fd(l.doc?.emissao)}</TableCell>
                  <TableCell className="text-xs">{fd(l.doc?.validade)}</TableCell>
                  <TableCell><SituacaoDocBadge s={l.situacao} dias={l.dias} /></TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {l.doc?.arquivo_path
                      ? <Button size="icon" variant="ghost" aria-label="Abrir anexo" title={l.doc.arquivo_nome ?? "Anexo"} onClick={() => abrirArquivo(l.doc!.arquivo_path!)}><Paperclip className="h-4 w-4" /></Button>
                      : l.doc && <span className="mr-2 text-3xs text-muted-foreground">sem anexo</span>}
                    <Button size="sm" variant="outline" onClick={() => setRegistrar({ veiculoId: l.veiculo.id, tipoId: l.tipo.id })}>
                      <Plus className="mr-1 h-3.5 w-3.5" />{l.doc ? "Renovar" : "Lançar"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!tipos.isLoading && !docs.isLoading && !lista.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Nenhum documento nesta seleção.</TableCell></TableRow>}
            </TableBody>
          </Table>
          {lista.length > 400 && <p className="p-2 text-xs text-muted-foreground">Mostrando 400 de {lista.length}. Refine a busca.</p>}
        </div>
      </Card>

      <RegistrarDocDialog
        open={!!registrar} onOpenChange={(o) => !o && setRegistrar(null)}
        veiculos={veiculos} tipos={tipos.data ?? []} veiculoId={registrar?.veiculoId} tipoId={registrar?.tipoId} editar={registrar?.editar}
      />
      <DocumentosDoVeiculoDialog veiculo={verVeiculo} onClose={() => setVerVeiculo(null)}
        onRegistrar={(tipoId, editar) => setRegistrar({ veiculoId: verVeiculo?.id, tipoId, editar })} />
      <TiposDocDialog open={gerirTipos} onOpenChange={setGerirTipos} />
    </div>
  );
}

function Mini({ l, v, cls, onClick }: { l: string; v: number | string; cls: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/50">
      <div className="text-xs text-muted-foreground">{l}</div>
      <div className={cn("text-xl font-bold", cls)}>{v}</div>
    </button>
  );
}

function RegistrarDocDialog({ open, onOpenChange, veiculos, tipos, veiculoId, tipoId, editar }: {
  open: boolean; onOpenChange: (o: boolean) => void; veiculos: VeiculoDoc[]; tipos: TipoDocVeiculo[];
  veiculoId?: string; tipoId?: string; editar?: DocVeiculo;
}) {
  const qc = useQueryClient();
  const [placa, setPlaca] = useState("");
  const [tipo, setTipo] = useState("");
  const [numero, setNumero] = useState("");
  const [emissor, setEmissor] = useState("");
  const [emissao, setEmissao] = useState("");
  const [validade, setValidade] = useState("");
  // Prazo escolhido: número de meses, "data" (data exata digitada) ou "sem" (documento sem vencimento).
  const [prazo, setPrazo] = useState<string>("");
  const [outro, setOutro] = useState("");
  const [obs, setObs] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [chave, setChave] = useState("");
  const chaveAtual = `${open}-${veiculoId}-${tipoId}-${editar?.id}`;
  if (chave !== chaveAtual) {
    setChave(chaveAtual);
    if (open) {
      const v = veiculos.find((x) => x.id === (editar?.veiculo_id ?? veiculoId));
      setPlaca(v?.placa ?? ""); setTipo(editar?.tipo_id ?? tipoId ?? ""); setNumero(editar?.numero ?? ""); setEmissor(editar?.emissor ?? "");
      setEmissao(editar?.emissao ?? ""); setValidade(editar?.validade ?? "");
      const t0 = tipos.find((t) => t.id === (editar?.tipo_id ?? tipoId));
      const p0 = editar ? (editar.validade ? prazoEmMeses(editar.emissao, editar.validade) : null) : t0?.validade_meses ?? null;
      const ini = editar ? (editar.validade ? (p0 ? String(p0) : "data") : "sem") : p0 ? String(p0) : "";
      setPrazo(ini); setOutro(ini && !["data", "sem"].includes(ini) && !PRAZOS_VALIDADE_MESES.includes(Number(ini) as never) ? ini : ""); setObs(editar?.observacoes ?? ""); setArquivo(null);
    }
  }
  const veiculo = veiculos.find((v) => normPlaca(v.placa) === normPlaca(placa));
  const tipoSel = tipos.find((t) => t.id === tipo);
  const ativos = tipos.filter((t) => t.ativo || t.id === tipo);
  const aplicaPrazo = (p: string, em = emissao) => {
    setPrazo(p);
    if (p === "sem") setValidade("");
    else if (p !== "data" && p) setValidade(validadeSugerida(em, Number(p)) ?? "");
  };
  const trocaTipo = (t?: TipoDocVeiculo) => { if (prazo !== "data" && prazo !== "sem") aplicaPrazo(t?.validade_meses ? String(t.validade_meses) : prazo); };
  const mesesPrazo = prazo && prazo !== "data" && prazo !== "sem" ? Number(prazo) : null;

  async function salvar() {
    if (!veiculo) return toast.error("Informe uma placa cadastrada.");
    if (!tipoSel) return toast.error("Escolha o tipo de documento.");
    if (validade && emissao && validade < emissao) return toast.error("A validade não pode ser antes da emissão.");
    if (prazo !== "sem" && !validade) return toast.error(mesesPrazo && !emissao ? "Informe a data de emissão para calcular a validade." : "Informe a validade do documento ou marque \"Sem validade\".");
    if (!editar && !arquivo && !(await confirmar("Salvar sem anexo? O documento fica marcado como \"sem anexo\" até ser enviado."))) return;
    setSalvando(true);
    try {
      let arquivo_path = editar?.arquivo_path ?? null;
      let arquivo_nome = editar?.arquivo_nome ?? null;
      if (arquivo) {
        const limpo = arquivo.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
        const path = `${veiculo.id}/${crypto.randomUUID()}-${limpo}`;
        const up = await supabase.storage.from(BUCKET).upload(path, arquivo, { contentType: arquivo.type || undefined });
        if (up.error) throw up.error;
        if (editar?.arquivo_path) await supabase.storage.from(BUCKET).remove([editar.arquivo_path]);
        arquivo_path = path; arquivo_nome = arquivo.name;
      }
      const dados = {
        veiculo_id: veiculo.id, tipo_id: tipoSel.id, numero: numero.trim() || null, emissor: emissor.trim() || null,
        emissao: emissao || null, validade: validade || null, observacoes: obs.trim() || null, arquivo_path, arquivo_nome,
      };
      if (editar) {
        const { error } = await supabase.from("frota_veiculo_documentos").update({ ...dados, updated_at: new Date().toISOString() }).eq("id", editar.id);
        if (error) throw error;
      } else {
        const { data: u } = await supabase.auth.getUser();
        const { error } = await supabase.from("frota_veiculo_documentos").insert({ ...dados, created_by: u.user?.id ?? null });
        if (error) throw error;
      }
      toast.success(`${tipoSel.nome} — ${veiculo.placa} salvo.`);
      qc.invalidateQueries({ queryKey: ["frota-veiculo-docs"] });
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar o documento.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{editar ? "Editar documento" : "Registrar documento do veículo"}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Placa</Label>
              <Input list="frota-doc-placas" value={placa} disabled={!!editar} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="ABC1D23" />
              <datalist id="frota-doc-placas">{veiculos.filter((v) => v.ativo).map((v) => <option key={v.id} value={v.placa}>{v.modelo ?? ""}</option>)}</datalist>
              {placa && !veiculo && <span className="text-xs text-destructive">Placa não encontrada.</span>}
              {veiculo && <span className="text-xs text-muted-foreground">{veiculo.tipo ?? "tipo não informado"}{veiculo.modelo ? ` · ${veiculo.modelo}` : ""}</span>}
            </div>
            <div className="grid gap-1.5">
              <Label>Documento</Label>
              <Select value={tipo} onValueChange={(v) => { setTipo(v); trocaTipo(tipos.find((t) => t.id === v)); }}>
                <SelectTrigger><SelectValue placeholder="Escolha…" /></SelectTrigger>
                <SelectContent>{ativos.map((t) => <SelectItem key={t.id} value={t.id}>{t.nome}</SelectItem>)}</SelectContent>
              </Select>
              {tipoSel && veiculo && !aplicaAoVeiculo(tipoSel, veiculo.tipo) && <span className="text-xs text-muted-foreground">Não é exigido para este tipo de veículo, mas será controlado.</span>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Número / certificado</Label><Input value={numero} onChange={(e) => setNumero(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>Órgão / empresa emissora</Label><Input value={emissor} onChange={(e) => setEmissor(e.target.value)} placeholder="Ex.: INMETRO, Detran" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Emissão / realização</Label><Input type="date" value={emissao} onChange={(e) => { setEmissao(e.target.value); if (mesesPrazo) aplicaPrazo(prazo, e.target.value); }} /></div>
            <div className="grid gap-1.5"><Label>Validade</Label><Input type="date" value={validade} disabled={prazo === "sem"} onChange={(e) => { setValidade(e.target.value); setPrazo(e.target.value ? (prazoEmMeses(emissao, e.target.value)?.toString() ?? "data") : prazo); }} /></div>
          </div>
          <div className="grid gap-1.5">
            <Label>Prazo de validade</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRAZOS_VALIDADE_MESES.map((n) => (
                <button key={n} type="button" aria-pressed={prazo === String(n)} onClick={() => { setOutro(""); aplicaPrazo(String(n)); }}
                  className={cn("rounded-full border px-2.5 py-1 text-xs", prazo === String(n) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50")}>{n} meses</button>
              ))}
              <span className="flex items-center gap-1">
                <Input inputMode="numeric" value={outro} placeholder="outro" aria-label="Outro prazo em meses"
                  className={cn("h-7 w-16 px-2 text-xs", outro && prazo === outro && "border-primary")}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 3); setOutro(v); if (v && +v >= 1 && +v <= 120) aplicaPrazo(v); }} />
                <span className="text-xs text-muted-foreground">meses</span>
              </span>
              <button type="button" aria-pressed={prazo === "data"} onClick={() => setPrazo("data")}
                className={cn("rounded-full border px-2.5 py-1 text-xs", prazo === "data" ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50")}>Data exata</button>
              <button type="button" aria-pressed={prazo === "sem"} onClick={() => { setOutro(""); aplicaPrazo("sem"); }}
                className={cn("rounded-full border px-2.5 py-1 text-xs", prazo === "sem" ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50")}>Sem validade</button>
            </div>
            <p className="text-xs text-muted-foreground">
              {prazo === "sem" ? "Este documento não vence."
                : prazo === "data" ? "Digite a data de validade que consta no documento."
                : mesesPrazo && !emissao ? `Informe a emissão: a validade será a emissão + ${mesesPrazo} meses.`
                : mesesPrazo && validade ? `Vence em ${fd(validade)} — emissão + ${mesesPrazo} meses.${tipoSel?.validade_meses && tipoSel.validade_meses !== mesesPrazo ? ` (padrão deste documento: ${tipoSel.validade_meses} meses)` : ""}`
                : "Escolha o prazo ou digite a data de validade."}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label>Anexo (PDF ou foto){editar?.arquivo_nome && <span className="ml-1 font-normal text-muted-foreground">— atual: {editar.arquivo_nome}</span>}</Label>
            <Input type="file" accept=".pdf,image/*" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </div>
          <div className="grid gap-1.5"><Label>Observações</Label><Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Todos os documentos de um veículo: situação por tipo e histórico com anexos. */
export function DocumentosDoVeiculoDialog({ veiculo, onClose, onRegistrar }: {
  veiculo: VeiculoDoc | null; onClose: () => void; onRegistrar: (tipoId?: string, editar?: DocVeiculo) => void;
}) {
  const qc = useQueryClient();
  const tipos = useDocTipos();
  const docs = useDocsVeiculos();
  const hoje = hojeLocal();
  const meus = (docs.data ?? []).filter((d) => d.veiculo_id === veiculo?.id);
  const nome = new Map((tipos.data ?? []).map((t) => [t.id, t.nome]));
  const linhas: LinhaDoc[] = veiculo
    ? (tipos.data ?? []).filter((t) => (t.ativo && aplicaAoVeiculo(t, veiculo.tipo)) || meus.some((d) => d.tipo_id === t.id)).map((t) => {
      const doc = documentoAtual(meus.filter((d) => d.tipo_id === t.id));
      return { veiculo, tipo: t, doc, exigido: t.obrigatorio && aplicaAoVeiculo(t, veiculo.tipo), ...situacaoDocumento(doc, t.aviso_dias, hoje) };
    })
    : [];
  async function excluir(d: DocVeiculo) {
    if (!(await confirmar(`Excluir o registro "${nome.get(d.tipo_id) ?? "documento"}" e o anexo?`))) return;
    const { error } = await supabase.from("frota_veiculo_documentos").delete().eq("id", d.id);
    if (error) return toast.error(error.message);
    if (d.arquivo_path) await supabase.storage.from(BUCKET).remove([d.arquivo_path]);
    toast.success("Registro excluído.");
    qc.invalidateQueries({ queryKey: ["frota-veiculo-docs"] });
  }
  return (
    <Dialog open={!!veiculo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><FileCheck2 className="h-5 w-5 text-primary" />Documentos — {veiculo?.placa} <span className="text-sm font-normal text-muted-foreground">{veiculo?.tipo ?? ""}</span></DialogTitle></DialogHeader>
        <ul className="divide-y divide-border rounded-md border">
          {linhas.map((l) => (
            <li key={l.tipo.id} className="flex flex-wrap items-center gap-2 p-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{l.tipo.nome}{!l.exigido && <span className="ml-1 text-xs font-normal text-muted-foreground">(opcional)</span>}</div>
                <div className="text-xs text-muted-foreground">
                  {l.tipo.referencia ?? ""}{l.doc && <>{l.tipo.referencia ? " · " : ""}emissão {fd(l.doc.emissao)} · validade {fd(l.doc.validade)}{l.doc.numero && ` · nº ${l.doc.numero}`}</>}
                </div>
              </div>
              {(l.exigido || l.doc) ? <SituacaoDocBadge s={l.situacao} dias={l.dias} /> : <Badge variant="outline" className="text-muted-foreground">Não enviado</Badge>}
              {l.doc?.arquivo_path && <Button size="icon" variant="ghost" aria-label="Abrir anexo" onClick={() => abrirArquivo(l.doc!.arquivo_path!)}><Paperclip className="h-4 w-4" /></Button>}
              <Button size="sm" variant="outline" onClick={() => onRegistrar(l.tipo.id)}><Plus className="mr-1 h-3.5 w-3.5" />{l.doc ? "Renovar" : "Lançar"}</Button>
            </li>
          ))}
        </ul>
        <Button variant="outline" className="w-fit" onClick={() => onRegistrar()}><Plus className="mr-1 h-4 w-4" />Outro documento</Button>
        {meus.length > 0 && (
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Histórico de registros</h4>
            <ul className="divide-y divide-border rounded-md border text-sm">
              {[...meus].sort((a, b) => (b.validade ?? "").localeCompare(a.validade ?? "")).map((d) => (
                <li key={d.id} className="flex items-center gap-2 p-2">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{nome.get(d.tipo_id) ?? "Documento"} · validade {fd(d.validade)}{d.observacoes && ` · ${d.observacoes}`}</span>
                  {d.arquivo_path && <Button size="icon" variant="ghost" aria-label="Abrir anexo" onClick={() => abrirArquivo(d.arquivo_path!)}><Paperclip className="h-4 w-4" /></Button>}
                  <Button size="icon" variant="ghost" aria-label="Editar registro" onClick={() => onRegistrar(d.tipo_id, d)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir registro" onClick={() => excluir(d)}><Trash2 className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Cadastro dos tipos de documento (inclusão manual, validade padrão, antecedência do aviso, a quais veículos se aplica). */
function TiposDocDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const tipos = useDocTipos();
  const vazio = { id: "", nome: "", validade_meses: "", aviso_dias: "30", obrigatorio: false, aplica: [] as string[], referencia: "" };
  const [f, setF] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const editar = (t: TipoDocVeiculo) => setF({ id: t.id, nome: t.nome, validade_meses: t.validade_meses ? String(t.validade_meses) : "", aviso_dias: String(t.aviso_dias),
    obrigatorio: t.obrigatorio, aplica: t.aplica_tipos ?? [], referencia: t.referencia ?? "" });
  const alternarAplica = (x: string) => setF((p) => ({ ...p, aplica: p.aplica.includes(x) ? p.aplica.filter((y) => y !== x) : [...p.aplica, x] }));
  async function salvar() {
    if (f.nome.trim().length < 2) return toast.error("Informe o nome do documento.");
    const meses = f.validade_meses ? Number(f.validade_meses) : null;
    if (meses != null && (!Number.isInteger(meses) || meses < 1 || meses > 120)) return toast.error("Validade padrão: de 1 a 120 meses.");
    const aviso = Number(f.aviso_dias || 30);
    if (!Number.isInteger(aviso) || aviso < 0 || aviso > 365) return toast.error("Aviso: de 0 a 365 dias.");
    setSalvando(true);
    const dados = { nome: f.nome.trim(), validade_meses: meses, aviso_dias: aviso, obrigatorio: f.obrigatorio, aplica_tipos: f.aplica.length ? f.aplica : null, referencia: f.referencia.trim() || null };
    const { error } = f.id ? await supabase.from("frota_doc_tipos").update(dados).eq("id", f.id) : await supabase.from("frota_doc_tipos").insert(dados);
    setSalvando(false);
    if (error) return toast.error(error.code === "23505" ? "Já existe um documento com esse nome." : error.message);
    toast.success(f.id ? "Tipo de documento atualizado." : "Tipo de documento incluído.");
    setF(vazio);
    qc.invalidateQueries({ queryKey: ["frota-doc-tipos"] });
  }
  async function alternarAtivo(t: TipoDocVeiculo) {
    const { error } = await supabase.from("frota_doc_tipos").update({ ativo: !t.ativo }).eq("id", t.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["frota-doc-tipos"] });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setF(vazio); }}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>Tipos de documento dos veículos</DialogTitle></DialogHeader>
        <ul className="divide-y divide-border rounded-md border text-sm">
          {(tipos.data ?? []).map((t) => (
            <li key={t.id} className={cn("flex flex-wrap items-center gap-2 p-2", !t.ativo && "opacity-60")}>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{t.nome} {t.obrigatorio && <Badge variant="secondary" className="ml-1">obrigatório</Badge>}</div>
                <div className="text-xs text-muted-foreground">
                  {t.validade_meses ? `validade ${t.validade_meses} meses` : "sem validade padrão"} · aviso {t.aviso_dias} dias antes · {t.aplica_tipos?.length ? t.aplica_tipos.join(", ") : "todos os veículos"}
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => editar(t)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>
              <Button size="sm" variant="ghost" onClick={() => alternarAtivo(t)}>{t.ativo ? "Desativar" : "Reativar"}</Button>
            </li>
          ))}
        </ul>
        <Card className="space-y-3 p-3">
          <h4 className="text-sm font-semibold">{f.id ? "Editar tipo" : "Incluir novo tipo de documento"}</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5 sm:col-span-3"><Label>Nome</Label><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Laudo de ruído, AET, Licença ambiental" /></div>
            <div className="grid gap-1.5 sm:col-span-3">
              <Label>Validade padrão</Label>
              <div className="flex flex-wrap items-center gap-1.5">
                {PRAZOS_VALIDADE_MESES.map((n) => (
                  <button key={n} type="button" aria-pressed={f.validade_meses === String(n)} onClick={() => setF({ ...f, validade_meses: String(n) })}
                    className={cn("rounded-full border px-2.5 py-1 text-xs", f.validade_meses === String(n) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50")}>{n} meses</button>
                ))}
                <button type="button" aria-pressed={!f.validade_meses} onClick={() => setF({ ...f, validade_meses: "" })}
                  className={cn("rounded-full border px-2.5 py-1 text-xs", !f.validade_meses ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50")}>Sem validade</button>
                <Input inputMode="numeric" className="h-7 w-20 px-2 text-xs" aria-label="Validade padrão em meses" value={f.validade_meses}
                  onChange={(e) => setF({ ...f, validade_meses: e.target.value.replace(/\D/g, "").slice(0, 3) })} placeholder="outro" />
                <span className="text-xs text-muted-foreground">meses</span>
              </div>
            </div>
            <div className="grid gap-1.5"><Label>Avisar com (dias)</Label><Input inputMode="numeric" value={f.aviso_dias} onChange={(e) => setF({ ...f, aviso_dias: e.target.value.replace(/\D/g, "") })} /></div>
            <div className="flex items-end gap-2 pb-2"><Switch checked={f.obrigatorio} onCheckedChange={(v) => setF({ ...f, obrigatorio: v })} id="doc-obrig" /><Label htmlFor="doc-obrig">Obrigatório</Label></div>
            <div className="grid gap-1.5 sm:col-span-3"><Label>Referência / exigência (opcional)</Label><Input value={f.referencia} onChange={(e) => setF({ ...f, referencia: e.target.value })} /></div>
          </div>
          <div>
            <Label>Vale para os tipos de veículo (nenhum marcado = todos)</Label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TIPOS_VEICULO.map((x) => (
                <button key={x} type="button" aria-pressed={f.aplica.includes(x)} onClick={() => alternarAplica(x)}
                  className={cn("rounded-full border px-2.5 py-1 text-xs", f.aplica.includes(x) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50")}>{x}</button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {f.id && <Button variant="outline" onClick={() => setF(vazio)}>Cancelar edição</Button>}
            <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : f.id ? "Salvar alterações" : "Incluir tipo"}</Button>
          </div>
        </Card>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Atalho para abrir os documentos de um veículo a partir de outras telas (ex.: Cadastro). */
export function VeiculoDocumentosModal({ veiculo, veiculos, onClose }: { veiculo: VeiculoDoc | null; veiculos: VeiculoDoc[]; onClose: () => void }) {
  const tipos = useDocTipos();
  const [registrar, setRegistrar] = useState<{ tipoId?: string; editar?: DocVeiculo } | null>(null);
  return (
    <>
      <DocumentosDoVeiculoDialog veiculo={veiculo} onClose={onClose} onRegistrar={(tipoId, editar) => setRegistrar({ tipoId, editar })} />
      <RegistrarDocDialog open={!!registrar && !!veiculo} onOpenChange={(o) => !o && setRegistrar(null)} veiculos={veiculos} tipos={tipos.data ?? []}
        veiculoId={veiculo?.id} tipoId={registrar?.tipoId} editar={registrar?.editar} />
    </>
  );
}
