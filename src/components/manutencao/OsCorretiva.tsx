import { nomeRh } from "@/lib/nome-rh";
// O.S. corretiva: sinistro e documentos mínimos, checklist do veículo na entrada e na saída e relatório técnico de avarias.
// Regras em @/lib/os-corretiva; o banco confere as mesmas pendências ao concluir.
import { useEffect, useRef, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { confirmar } from "@/components/Confirmar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileText, Loader2, ShieldAlert, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { prepararFoto } from "@/lib/foto-evidencia";
import {
  CHECKLIST_VEICULO, DOCUMENTOS_CORRETIVA, DOCUMENTOS_SINISTRO, ESTADO_LABEL, LAUDO_MIN, NIVEIS_COMBUSTIVEL,
  checklistNovo, compararChecklists, documentosFaltando, rotuloDocumento, situacaoPecas, validarChecklist,
  type ChecklistES, type EstadoItem, type ItemChecklist, type LaudoItem,
} from "@/lib/os-corretiva";
import { CAUSAS_CORRETIVA } from "@/lib/manutencao";
import { BUCKET_OS, type CompraItemRow, type FotoRow } from "./OsCompra";
import { BotaoIaOs } from "./BotaoIaOs";

export type DocumentoRow = { id: string; os_id: string; tipo: string; arquivo_path: string; arquivo_nome: string | null; observacao: string | null; created_at: string };
export type ChecklistRow = ChecklistES & { id: string; os_id: string; observacoes: string | null; realizado_em: string };
export type LaudoRow = LaudoItem & { id: string; os_id: string };

export type SinistroOs = {
  sinistro?: boolean; sinistro_bo?: string | null; sinistro_data?: string | null; sinistro_local?: string | null; sinistro_condutor?: string | null;
  sinistro_terceiros?: boolean; sinistro_seguradora?: string | null; sinistro_numero?: string | null; sinistro_relato?: string | null;
};

/** Dados do sinistro digitados na tela (ainda não salvos) para a IA redigir o relato. */
const dadosSinistro = (f: SinistroOs) => [
  f.sinistro_bo && `B.O.: ${f.sinistro_bo}`, f.sinistro_data && `Data/hora: ${f.sinistro_data}`, f.sinistro_local && `Local: ${f.sinistro_local}`,
  f.sinistro_condutor && `Condutor: ${f.sinistro_condutor}`, `Terceiro envolvido: ${f.sinistro_terceiros ? "sim" : "não"}`,
  f.sinistro_seguradora && `Seguradora: ${f.sinistro_seguradora}`, f.sinistro_numero && `Nº sinistro: ${f.sinistro_numero}`,
].filter(Boolean).join("\n");

export function useCorretivaOs(osId: string | null | undefined, ativo = true) {
  const enabled = !!osId && ativo;
  const documentos = useQuery({
    queryKey: ["manut-os-docs", osId], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_documentos").select("*").eq("os_id", osId!).order("created_at");
      if (error) throw error;
      return (data ?? []) as DocumentoRow[];
    },
  });
  const checklists = useQuery({
    queryKey: ["manut-os-checklists", osId], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_checklists").select("*").eq("os_id", osId!);
      if (error) throw error;
      return (data ?? []).map((c) => ({ ...c, itens: (Array.isArray(c.itens) ? c.itens : []) as unknown as ItemChecklist[] })) as ChecklistRow[];
    },
  });
  const laudos = useQuery({
    queryKey: ["manut-os-laudos", osId], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_laudo_itens").select("*").eq("os_id", osId!).order("created_at");
      if (error) throw error;
      return (data ?? []) as LaudoRow[];
    },
  });
  const entrada = (checklists.data ?? []).find((c) => c.momento === "entrada") ?? null;
  const saida = (checklists.data ?? []).find((c) => c.momento === "saida") ?? null;
  return { documentos, checklists, laudos, entrada, saida };
}

const dataHora = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
async function abrir(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET_OS).createSignedUrl(path, 600);
  if (error || !data) return toast.error("Não foi possível abrir o arquivo.");
  window.open(data.signedUrl, "_blank", "noopener");
}

/** Dados do sinistro (editáveis enquanto a O.S. está aberta) e os documentos mínimos anexados. */
export function SinistroDocumentos({ os, fechada, docs }: { os: { id: string } & SinistroOs; fechada: boolean; docs: DocumentoRow[] }) {
  const qc = useQueryClient();
  const [f, setF] = useState<SinistroOs>({});
  const [tipo, setTipo] = useState("bo");
  const [enviando, setEnviando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setF({ sinistro: !!os.sinistro, sinistro_bo: os.sinistro_bo ?? "", sinistro_data: os.sinistro_data ? os.sinistro_data.slice(0, 16) : "", sinistro_local: os.sinistro_local ?? "",
      sinistro_condutor: os.sinistro_condutor ?? "", sinistro_terceiros: !!os.sinistro_terceiros, sinistro_seguradora: os.sinistro_seguradora ?? "", sinistro_numero: os.sinistro_numero ?? "", sinistro_relato: os.sinistro_relato ?? "" });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os.id]);
  const sinistro = !!f.sinistro;
  const tipos = sinistro ? [...DOCUMENTOS_SINISTRO, ...DOCUMENTOS_CORRETIVA] : DOCUMENTOS_CORRETIVA;
  const faltando = documentosFaltando(sinistro, docs);
  const t = (s: string | null | undefined) => (s ?? "").trim() || null;

  const salvar = async () => {
    setSalvando(true);
    const { error } = await supabase.from("manut_os").update({
      sinistro, sinistro_bo: t(f.sinistro_bo), sinistro_data: f.sinistro_data ? new Date(f.sinistro_data).toISOString() : null, sinistro_local: t(f.sinistro_local),
      sinistro_condutor: t(f.sinistro_condutor), sinistro_terceiros: !!f.sinistro_terceiros, sinistro_seguradora: t(f.sinistro_seguradora), sinistro_numero: t(f.sinistro_numero), sinistro_relato: t(f.sinistro_relato),
      ...(sinistro ? { causa: "acidente" } : {}),
    }).eq("id", os.id);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(sinistro ? "Dados do sinistro salvos." : "Salvo.");
    qc.invalidateQueries({ queryKey: ["manut-os"] });
  };
  const enviar = async (files: FileList | null) => {
    if (!files?.length) return;
    setEnviando(true);
    try {
      for (const file of Array.from(files)) {
        const imagem = file.type.startsWith("image/");
        const blob = imagem ? (await prepararFoto(file, 1800)).blob : file;
        const ext = imagem ? "jpg" : (file.name.split(".").pop() ?? "pdf").toLowerCase();
        const path = `${os.id}/docs/${crypto.randomUUID()}-${tipo}.${ext}`;
        const up = await supabase.storage.from(BUCKET_OS).upload(path, blob, { contentType: imagem ? "image/jpeg" : file.type || "application/pdf" });
        if (up.error) throw new Error(up.error.message);
        const { error } = await supabase.from("manut_os_documentos").insert({ os_id: os.id, tipo, arquivo_path: path, arquivo_nome: file.name });
        if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
      }
      toast.success(`${rotuloDocumento(tipo)}: ${files.length} arquivo(s) anexado(s).`);
      qc.invalidateQueries({ queryKey: ["manut-os-docs", os.id] });
    } catch (e) { toast.error(e instanceof Error ? `Não foi possível anexar: ${e.message}` : "Falha ao anexar."); }
    finally { setEnviando(false); if (ref.current) ref.current.value = ""; }
  };
  const remover = async (d: DocumentoRow) => {
    if (!(await confirmar(`Excluir ${rotuloDocumento(d.tipo)} (${d.arquivo_nome ?? "arquivo"})?`))) return;
    const { error } = await supabase.from("manut_os_documentos").delete().eq("id", d.id);
    if (error) return toast.error(error.message);
    await supabase.storage.from(BUCKET_OS).remove([d.arquivo_path]);
    qc.invalidateQueries({ queryKey: ["manut-os-docs", os.id] });
  };

  return (
    <section className={cn("space-y-3 rounded-md border p-3 text-sm break-inside-avoid", sinistro && "border-destructive/40 bg-destructive/5")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold"><ShieldAlert className={cn("h-4 w-4", sinistro ? "text-destructive" : "text-muted-foreground")} />Sinistro e documentos</h3>
        {!fechada ? (
          <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={sinistro} onCheckedChange={(v) => setF({ ...f, sinistro: !!v })} />Esta corretiva é um sinistro</label>
        ) : sinistro ? <Badge variant="destructive">Sinistro</Badge> : null}
      </div>
      {sinistro && (
        <div className="grid gap-2 sm:grid-cols-3">
          <div><Label className="text-xs" htmlFor={`sin-bo-${os.id}`}>Nº do boletim de ocorrência</Label><Input id={`sin-bo-${os.id}`} disabled={fechada} value={f.sinistro_bo ?? ""} onChange={(e) => setF({ ...f, sinistro_bo: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor={`sin-data-${os.id}`}>Data e hora da ocorrência</Label><Input id={`sin-data-${os.id}`} disabled={fechada} type="datetime-local" value={f.sinistro_data ?? ""} onChange={(e) => setF({ ...f, sinistro_data: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor={`sin-local-${os.id}`}>Local</Label><Input id={`sin-local-${os.id}`} disabled={fechada} value={f.sinistro_local ?? ""} onChange={(e) => setF({ ...f, sinistro_local: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor={`sin-condutor-${os.id}`}>Condutor</Label><Input id={`sin-condutor-${os.id}`} disabled={fechada} value={f.sinistro_condutor ?? ""} onChange={(e) => setF({ ...f, sinistro_condutor: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor={`sin-seguradora-${os.id}`}>Seguradora</Label><Input id={`sin-seguradora-${os.id}`} disabled={fechada} value={f.sinistro_seguradora ?? ""} onChange={(e) => setF({ ...f, sinistro_seguradora: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor={`sin-numero-${os.id}`}>Nº do sinistro na seguradora</Label><Input id={`sin-numero-${os.id}`} disabled={fechada} value={f.sinistro_numero ?? ""} onChange={(e) => setF({ ...f, sinistro_numero: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><Checkbox disabled={fechada} checked={!!f.sinistro_terceiros} onCheckedChange={(v) => setF({ ...f, sinistro_terceiros: !!v })} />Houve terceiro envolvido</label>
          <div className="sm:col-span-3"><div className="flex items-center justify-between gap-2"><Label className="text-xs" htmlFor={`sin-relato-${os.id}`}>Relato da ocorrência</Label><BotaoIaOs osId={os.id} campo="sinistro_relato" disabled={fechada} atual={f.sinistro_relato ?? ""} extra={dadosSinistro(f)} onTexto={(t) => setF((p) => ({ ...p, sinistro_relato: t }))} /></div><Textarea id={`sin-relato-${os.id}`} disabled={fechada} rows={2} value={f.sinistro_relato ?? ""} onChange={(e) => setF({ ...f, sinistro_relato: e.target.value })} /></div>
        </div>
      )}
      {!fechada && <div className="flex justify-end print:hidden"><Button size="sm" variant="outline" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar dados do sinistro</Button></div>}

      <div className="space-y-1">
        <p className="text-xs font-bold uppercase text-muted-foreground">{sinistro ? "Documentos mínimos da O.S." : "Documentos anexados"}</p>
        {sinistro && (
          <ul className="grid gap-1 sm:grid-cols-2">
            {DOCUMENTOS_SINISTRO.map((d) => {
              const tem = docs.some((x) => x.tipo === d.tipo);
              return <li key={d.tipo} className="flex items-center gap-1.5 text-xs">
                {tem ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : d.obrigatorio ? <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" /> : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className={cn(!tem && d.obrigatorio && "font-medium")}>{d.rotulo}{d.obrigatorio ? "" : " (opcional)"}</span>
              </li>;
            })}
          </ul>
        )}
        {docs.length > 0 && (
          <ul className="divide-y rounded-md border bg-background">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center gap-2 px-2 py-1 text-xs">
                <Badge variant="secondary" className="shrink-0">{rotuloDocumento(d.tipo)}</Badge>
                <button type="button" className="min-w-0 flex-1 truncate text-left text-primary hover:underline" onClick={() => abrir(d.arquivo_path)}>{d.arquivo_nome ?? "Abrir arquivo"}</button>
                <span className="shrink-0 text-muted-foreground">{dataHora(d.created_at)}</span>
                {!fechada && <Button size="icon" variant="ghost" className="h-6 w-6 print:hidden" title="Excluir documento" onClick={() => remover(d)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>}
              </li>
            ))}
          </ul>
        )}
        {!docs.length && !sinistro && <p className="text-xs text-muted-foreground">Nenhum documento. Marque "sinistro" quando houver acidente com boletim de ocorrência.</p>}
        {!fechada && (
          <div className="flex flex-wrap items-end gap-2 pt-1 print:hidden">
            <div><Label className="text-xs">Tipo de documento</Label>
              <Select value={tipo} onValueChange={setTipo}><SelectTrigger className="h-8 w-64"><SelectValue /></SelectTrigger>
                <SelectContent>{tipos.map((d) => <SelectItem key={d.tipo} value={d.tipo}>{d.rotulo}</SelectItem>)}</SelectContent></Select></div>
            <input ref={ref} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => enviar(e.target.files)} />
            <Button size="sm" disabled={enviando} onClick={() => ref.current?.click()}>{enviando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}Anexar (foto ou PDF)</Button>
          </div>
        )}
        {sinistro && faltando.length > 0 && <p className="text-xs text-destructive">Faltam para concluir: {faltando.map((d) => d.rotulo).join(", ")}.</p>}
      </div>
    </section>
  );
}

const ESTADO_CLS: Record<EstadoItem, string> = { ok: "bg-success text-success-foreground", avaria: "bg-destructive text-destructive-foreground", na: "bg-muted text-muted-foreground" };

/** Checklist do veículo na entrada (antes de começar) ou na saída (liberação). */
export function ChecklistVeiculo({ os, momento, atual, entrada, fechada, kmSugerido, responsavelSugerido }: {
  os: { id: string; numero: number }; momento: "entrada" | "saida"; atual: ChecklistRow | null; entrada: ChecklistRow | null; fechada: boolean;
  kmSugerido: number | null; responsavelSugerido?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const titulo = momento === "entrada" ? "Checklist de entrada do veículo" : "Checklist de saída do veículo";
  const bloqueado = momento === "saida" && !entrada;
  const comp = momento === "saida" && atual ? compararChecklists(entrada, atual) : [];
  const avarias = (atual?.itens ?? []).filter((i) => i.estado === "avaria");
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold"><ClipboardCheck className="h-4 w-4 text-primary" />{titulo}</h3>
        {atual ? <Badge variant="default">Feito em {dataHora(atual.realizado_em)}</Badge> : <Badge variant="outline">{momento === "entrada" ? "Fazer no início do processo" : "Fazer na liberação do veículo"}</Badge>}
      </div>
      {atual ? (
        <>
          <p className="text-xs text-muted-foreground">Por {nomeRh(atual.responsavel)} · {atual.km != null ? `${atual.km.toLocaleString("pt-BR")} km` : "—"} · combustível {atual.combustivel ?? "—"} · {avarias.length ? `${avarias.length} avaria(s)` : "sem avarias"}</p>
          {avarias.length > 0 && <ul className="text-xs">{avarias.map((i) => <li key={i.codigo}><b>{i.descricao}:</b> {i.obs}</li>)}</ul>}
          {comp.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              {comp.filter((c) => c.resultado === "corrigido").length > 0 && <Badge className="border-transparent bg-success text-success-foreground">{comp.filter((c) => c.resultado === "corrigido").length} corrigida(s)</Badge>}
              {comp.filter((c) => c.resultado === "mantida").length > 0 && <Badge variant="secondary">{comp.filter((c) => c.resultado === "mantida").length} continua(m)</Badge>}
              {comp.filter((c) => c.resultado === "nova_avaria").length > 0 && <Badge variant="destructive">Avaria nova: {comp.filter((c) => c.resultado === "nova_avaria").map((c) => c.descricao).join(", ")}</Badge>}
            </div>
          )}
          {atual.observacoes && <p className="text-xs"><b>Observações:</b> {atual.observacoes}</p>}
        </>
      ) : <p className="text-xs text-muted-foreground">{bloqueado ? "Disponível depois do checklist de entrada." : momento === "entrada" ? "Registre o estado do veículo ao chegar na oficina — base para comparar na saída." : "Confira o veículo antes de liberar; o sistema compara com a entrada."}</p>}
      {!fechada && !bloqueado && <div className="print:hidden"><Button size="sm" variant={atual ? "outline" : "default"} onClick={() => setAberto(true)}>{atual ? "Editar checklist" : `Fazer ${titulo.toLowerCase()}`}</Button></div>}
      {aberto && <ChecklistDialog os={os} momento={momento} atual={atual} entrada={entrada} kmSugerido={kmSugerido} responsavelSugerido={responsavelSugerido} onClose={() => setAberto(false)} />}
    </section>
  );
}

function ChecklistDialog({ os, momento, atual, entrada, kmSugerido, responsavelSugerido, onClose }: {
  os: { id: string; numero: number }; momento: "entrada" | "saida"; atual: ChecklistRow | null; entrada: ChecklistRow | null;
  kmSugerido: number | null; responsavelSugerido?: string; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [itens, setItens] = useState<ItemChecklist[]>(() => {
    const base = atual?.itens.length ? atual.itens : momento === "saida" && entrada ? entrada.itens.map((i) => ({ ...i })) : checklistNovo();
    return CHECKLIST_VEICULO.map((m) => base.find((i) => i.codigo === m.codigo) ?? { codigo: m.codigo, descricao: m.descricao, estado: "ok" as const, obs: null });
  });
  const [km, setKm] = useState(String(atual?.km ?? (momento === "saida" ? entrada?.km ?? kmSugerido : kmSugerido) ?? ""));
  const [comb, setComb] = useState(atual?.combustivel ?? "1/2");
  const [resp, setResp] = useState(atual?.responsavel ?? (responsavelSugerido || entrada?.responsavel || ""));
  const [obs, setObs] = useState(atual?.observacoes ?? "");
  const [salvando, setSalvando] = useState(false);
  const set = (codigo: string, p: Partial<ItemChecklist>) => setItens(itens.map((i) => (i.codigo === codigo ? { ...i, ...p } : i)));
  const salvar = async () => {
    const c: ChecklistES = { momento, itens, km: Number(km) || null, combustivel: comb, responsavel: resp };
    const erros = validarChecklist(c, entrada);
    if (erros.length) return toast.error(erros[0], erros.length > 1 ? { description: erros.slice(1).join(" ") } : undefined);
    setSalvando(true);
    const payload = { os_id: os.id, momento, itens: itens as unknown as never, km: c.km, combustivel: comb, responsavel: resp.trim(), observacoes: obs.trim() || null };
    const { error } = atual
      ? await supabase.from("manut_os_checklists").update(payload).eq("id", atual.id)
      : await supabase.from("manut_os_checklists").insert(payload);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(momento === "entrada" ? "Checklist de entrada registrado." : "Checklist de saída registrado.");
    qc.invalidateQueries({ queryKey: ["manut-os-checklists", os.id] });
    onClose();
  };
  const grupos = [...new Set(CHECKLIST_VEICULO.map((i) => i.grupo))];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-3xl overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{momento === "entrada" ? "Checklist de entrada" : "Checklist de saída"} — O.S. {os.numero}</DialogTitle>
          <DialogDescription>{momento === "entrada" ? "Estado do veículo ao chegar. Descreva toda avaria ou falta encontrada." : "Estado na liberação. Vem preenchido com a entrada — atualize o que mudou."}</DialogDescription></DialogHeader>
        <div className="grid gap-2 sm:grid-cols-3">
          <div><Label htmlFor="ck-km">Hodômetro</Label><Input id="ck-km" type="number" value={km} onChange={(e) => setKm(e.target.value)} /></div>
          <div><Label>Combustível</Label><Select value={comb} onValueChange={setComb}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{NIVEIS_COMBUSTIVEL.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select></div>
          <div><Label htmlFor="ck-resp">Responsável pelo checklist</Label><Input id="ck-resp" value={resp} onChange={(e) => setResp(e.target.value)} /></div>
        </div>
        <div className="space-y-3">
          {grupos.map((g) => (
            <div key={g}>
              <p className="mb-1 text-xs font-bold uppercase text-primary">{g}</p>
              <div className="divide-y rounded-md border">
                {itens.filter((i) => CHECKLIST_VEICULO.find((m) => m.codigo === i.codigo)?.grupo === g).map((i) => (
                  <div key={i.codigo} className="space-y-1 px-2 py-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 text-sm">{i.descricao}</span>
                      <div className="flex gap-1" role="radiogroup" aria-label={i.descricao}>
                        {(["ok", "avaria", "na"] as EstadoItem[]).map((e) => (
                          <button key={e} type="button" role="radio" aria-checked={i.estado === e} onClick={() => set(i.codigo, { estado: e, obs: e === "avaria" ? i.obs : null })}
                            className={cn("rounded-md border px-2 py-0.5 text-xs", i.estado === e ? ESTADO_CLS[e] : "bg-background text-muted-foreground")}>{ESTADO_LABEL[e]}</button>
                        ))}
                      </div>
                    </div>
                    {i.estado === "avaria" && <Input className="h-8" placeholder="Descreva a avaria ou falta" value={i.obs ?? ""} onChange={(e) => set(i.codigo, { obs: e.target.value })} />}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div><div className="flex items-center justify-between gap-2"><Label>Observações</Label><BotaoIaOs osId={os.id} campo="checklist_obs" atual={obs} onTexto={setObs}
          extra={[`Checklist de ${momento}`, km && `Hodômetro: ${km}`, `Combustível: ${comb}`, `Avarias marcadas agora: ${itens.filter((i) => i.estado === "avaria").map((i) => `${i.descricao}${i.obs ? ` (${i.obs})` : ""}`).join("; ") || "nenhuma"}`].filter(Boolean).join("\n")} /></div>
          <Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        <DialogFooter><Button disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar checklist</Button></DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}

/** Relatório técnico de avarias: justificativa de cada peça da ordem de compra, com as fotos de antes e depois. */
export function LaudoAvarias({ os, fechada, itens, fotos, laudos }: { os: { id: string; causa?: string | null }; fechada: boolean; itens: CompraItemRow[]; fotos: FotoRow[]; laudos: LaudoRow[] }) {
  const sit = situacaoPecas(itens, laudos, fotos);
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold"><FileText className="h-4 w-4 text-primary" />Relatório técnico de avarias</h3>
        {sit.length > 0 && <Badge variant={sit.every((s) => s.completa) ? "default" : "outline"}>{sit.filter((s) => s.completa).length}/{sit.length} peça(s) justificada(s) com fotos</Badge>}
      </div>
      {!sit.length ? <p className="text-xs text-muted-foreground">As peças da ordem de compra aparecem aqui para justificar cada troca. Aprove os orçamentos ou inclua as peças na ordem de compra.</p>
        : sit.map((s) => <LaudoPeca key={s.id} os={os} fechada={fechada} peca={itens.find((i) => i.id === s.id)!} laudo={s.laudo as LaudoRow | undefined} antes={s.antes} depois={s.depois} />)}
    </section>
  );
}

function LaudoPeca({ os, fechada, peca, laudo, antes, depois }: { os: { id: string; causa?: string | null }; fechada: boolean; peca: CompraItemRow; laudo: LaudoRow | undefined; antes: boolean; depois: boolean }) {
  const qc = useQueryClient();
  const causaPadrao = os.causa ?? "desgaste";
  const [f, setF] = useState({ avaria: "", causa: causaPadrao, decisao: "troca" as "troca" | "reparo", justificativa: "" });
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setF({ avaria: laudo?.avaria ?? "", causa: laudo?.causa ?? causaPadrao, decisao: laudo?.decisao ?? "troca", justificativa: laudo?.justificativa ?? "" }); }, [laudo?.id, laudo?.avaria, laudo?.justificativa, laudo?.causa, laudo?.decisao]);
  const extraLaudo = [`Peça: ${peca.descricao}${peca.codigo ? ` (${peca.codigo})` : ""}`, `Causa: ${CAUSAS_CORRETIVA[f.causa] ?? f.causa}`, `Decisão: ${f.decisao}`, f.avaria && `Avaria constatada: ${f.avaria}`,
    `Fotos: ${antes ? "antes ✓" : "sem foto antes"}, ${depois ? "depois ✓" : "sem foto depois"}`].filter(Boolean).join("\n");
  const mudou = !laudo || f.avaria !== laudo.avaria || f.justificativa !== laudo.justificativa || f.causa !== (laudo.causa ?? causaPadrao) || f.decisao !== laudo.decisao;
  const salvar = async () => {
    if (f.avaria.trim().length < LAUDO_MIN.avaria) return toast.error("Descreva a avaria constatada na peça.");
    if (f.justificativa.trim().length < LAUDO_MIN.justificativa) return toast.error("Justifique tecnicamente a troca (por que não dá para reaproveitar).");
    setSalvando(true);
    const payload = { os_id: os.id, compra_item_id: peca.id, peca: peca.descricao, avaria: f.avaria.trim(), causa: f.causa, decisao: f.decisao, justificativa: f.justificativa.trim(), updated_at: new Date().toISOString() };
    const { error } = laudo ? await supabase.from("manut_os_laudo_itens").update(payload).eq("id", laudo.id) : await supabase.from("manut_os_laudo_itens").insert(payload);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`Justificativa de ${peca.descricao} salva.`);
    qc.invalidateQueries({ queryKey: ["manut-os-laudos", os.id] });
  };
  return (
    <div className="space-y-2 rounded-md border bg-background p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-medium">{peca.descricao}{peca.codigo ? <span className="ml-1 text-xs text-muted-foreground">({peca.codigo})</span> : null}</span>
        <Badge variant={antes ? "secondary" : "outline"} className={cn(!antes && "text-destructive")}>{antes ? "Foto antes ✓" : "Sem foto antes"}</Badge>
        <Badge variant={depois ? "secondary" : "outline"} className={cn(!depois && "text-destructive")}>{depois ? "Foto depois ✓" : "Sem foto depois"}</Badge>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <div className="sm:col-span-2"><div className="flex items-center justify-between gap-2"><Label className="text-xs" htmlFor={`laudo-avaria-${peca.id}`}>Avaria constatada</Label><BotaoIaOs osId={os.id} campo="laudo_avaria" disabled={fechada} atual={f.avaria} extra={extraLaudo} onTexto={(t) => setF((p) => ({ ...p, avaria: t }))} /></div><Input id={`laudo-avaria-${peca.id}`} disabled={fechada} value={f.avaria} placeholder="Ex.: disco com trinca e espessura abaixo do mínimo" onChange={(e) => setF({ ...f, avaria: e.target.value })} /></div>
        <div><Label className="text-xs">Causa</Label><Select disabled={fechada} value={f.causa} onValueChange={(v) => setF({ ...f, causa: v })}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(CAUSAS_CORRETIVA).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
        <div><Label className="text-xs">Decisão</Label><Select disabled={fechada} value={f.decisao} onValueChange={(v) => setF({ ...f, decisao: v as "troca" | "reparo" })}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="troca">Troca da peça</SelectItem><SelectItem value="reparo">Reparo</SelectItem></SelectContent></Select></div>
        <div className="sm:col-span-4"><div className="flex items-center justify-between gap-2"><Label className="text-xs" htmlFor={`laudo-just-${peca.id}`}>Justificativa técnica</Label><BotaoIaOs osId={os.id} campo="laudo_justificativa" disabled={fechada} atual={f.justificativa} extra={extraLaudo} onTexto={(t) => setF((p) => ({ ...p, justificativa: t }))} /></div><Textarea id={`laudo-just-${peca.id}`} disabled={fechada} rows={2} value={f.justificativa} placeholder="Por que a peça precisou ser trocada (medição, norma, risco, sem reparo viável)" onChange={(e) => setF({ ...f, justificativa: e.target.value })} /></div>
      </div>
      {!fechada && mudou && <div className="flex justify-end"><Button size="sm" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar justificativa</Button></div>}
    </div>
  );
}

export function PendenciasCorretiva({ pendencias, corretiva = true }: { pendencias: string[]; corretiva?: boolean }) {
  if (!pendencias.length) return <p className="flex items-center gap-1.5 text-xs text-success print:hidden"><CheckCircle2 className="h-4 w-4" />{corretiva ? "O.S. completa: checklists, documentos, relatório técnico, nota fiscal e aceite em dia." : "O.S. completa: checklist com evidências, nota fiscal, garantia e aceite em dia."}</p>;
  return (
    <div className="rounded-md border border-warning/50 bg-warning/10 p-2 text-xs print:hidden">
      <p className="mb-0.5 flex items-center gap-1 font-semibold"><AlertTriangle className="h-4 w-4 text-warning" />Para concluir esta O.S. falta:</p>
      <ul className="list-disc pl-5">{pendencias.map((p) => <li key={p}>{p}</li>)}</ul>
    </div>
  );
}
