import { nomeRh } from "@/lib/nome-rh";
// Atestado de sistema de freio, rodas e direção (toda O.S.) e documentos para impressão junto com a O.S.
// (plano de preventiva, atestado e plano de manutenção do veículo) — regras em os-documentos, PDF em os-documentos-pdf.
import { useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, FileDown, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ITENS_ATESTADO_FREIO, OBS_NC_MIN, itensAtestado, marcarTodosConformes, naoConformesAtestado, pendenciasAtestado, veiculoPesado, type Atestado, type EstadoAtestado, type ItemAtestado } from "@/lib/os-documentos";
import { DOCUMENTO_LABEL, type DadosDocumentosOs, type QualDocumento } from "@/lib/os-documentos-pdf";
import { CadastroOsDatalist } from "@/components/manutencao/CadastrosOs";

export type AtestadoRow = Atestado & { id: string; os_id: string; inspecao_em: string; updated_at: string };

export function useAtestadoOs(osId: string | null | undefined) {
  return useQuery({
    queryKey: ["manut-os-atestado", osId],
    enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_atestados").select("*").eq("os_id", osId!).maybeSingle();
      if (error) throw error;
      return data ? ({ ...data, itens: (Array.isArray(data.itens) ? data.itens : []) as unknown as ItemAtestado[] } as AtestadoRow) : null;
    },
  });
}

const ESTADOS: { v: EstadoAtestado; rot: string; cls: string }[] = [
  { v: "ok", rot: "OK", cls: "bg-success text-success-foreground border-transparent" },
  { v: "nc", rot: "NC", cls: "bg-destructive text-destructive-foreground border-transparent" },
  { v: "na", rot: "NA", cls: "bg-muted-foreground text-background border-transparent" },
];
const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** Bloco do atestado na O.S.: resumo + botão para preencher; obrigatório para concluir (exceto preventiva só de lavagem). */
export function AtestadoFreioOs({ os, atestado, exige, fechada, tipoVeiculo, kmSugerido, responsavelSugerido }: {
  os: { id: string; numero: number }; atestado: AtestadoRow | null; exige: boolean; fechada: boolean; tipoVeiculo: string | null;
  kmSugerido: number | null; responsavelSugerido: string;
}) {
  const [aberto, setAberto] = useState(false);
  const pend = pendenciasAtestado(atestado);
  const nc = naoConformesAtestado(atestado);
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Atestado de freio, rodas e direção</h3>
        {!pend.length ? <Badge>Completo{nc.length ? ` · ${nc.length} NC` : ""}</Badge>
          : <Badge variant={exige ? "destructive" : "outline"}>{exige ? "Obrigatório para concluir" : "Opcional (lavagem)"}</Badge>}
      </div>
      {atestado ? (
        <>
          <p className="text-xs text-muted-foreground">Inspeção em {dataHora(atestado.inspecao_em)} por {nomeRh(atestado.responsavel)}{atestado.funcao ? ` (${atestado.funcao})` : ""} · {atestado.km != null ? `${atestado.km.toLocaleString("pt-BR")} km` : "km não informado"}</p>
          <div className="flex flex-wrap gap-1">
            {itensAtestado(atestado.itens).map((i) => (
              <span key={i.codigo} className={cn("rounded border px-1.5 py-0.5 text-2xs", i.estado === "nc" ? "border-destructive/60 bg-destructive/10" : i.estado ? "" : "border-dashed text-muted-foreground")}>
                {i.descricao}: <b>{i.estado ? i.estado.toUpperCase() : "—"}</b>
              </span>
            ))}
          </div>
          {nc.length > 0 && <ul className="text-xs">{nc.map((i) => <li key={i.codigo}><b>{i.descricao}:</b> {i.obs || "sem observação"}</li>)}</ul>}
          {pend.length > 0 && <p className="text-xs text-destructive">Falta: {pend.join("; ")}.</p>}
        </>
      ) : <p className="text-xs text-muted-foreground">Avalie lonas, pastilhas e discos, fluido, cilindros, freio pneumático e estacionário, rodas, parafusos, pneus e direção. Sai impresso junto com a O.S. e usa as mesmas assinaturas.</p>}
      {!fechada && <div className="print:hidden"><Button size="sm" variant={atestado ? "outline" : "default"} onClick={() => setAberto(true)}>{atestado ? "Editar atestado" : "Preencher atestado"}</Button></div>}
      {aberto && <AtestadoDialog os={os} atual={atestado} pesado={veiculoPesado(tipoVeiculo)} kmSugerido={kmSugerido} responsavelSugerido={responsavelSugerido} onClose={() => setAberto(false)} />}
    </section>
  );
}

function agoraLocal() {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function paraLocal(iso: string) {
  const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function AtestadoDialog({ os, atual, pesado, kmSugerido, responsavelSugerido, onClose }: {
  os: { id: string; numero: number }; atual: AtestadoRow | null; pesado: boolean; kmSugerido: number | null; responsavelSugerido: string; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [itens, setItens] = useState<ItemAtestado[]>(() => itensAtestado(atual?.itens ?? []));
  const [km, setKm] = useState(String(atual?.km ?? kmSugerido ?? ""));
  const [quando, setQuando] = useState(atual ? paraLocal(atual.inspecao_em) : agoraLocal());
  const [resp, setResp] = useState(atual?.responsavel ?? responsavelSugerido);
  const [funcao, setFuncao] = useState(atual?.funcao ?? "Mecânico");
  const [obs, setObs] = useState(atual?.observacoes ?? "");
  const [salvando, setSalvando] = useState(false);
  const set = (codigo: string, p: Partial<ItemAtestado>) => setItens((xs) => xs.map((i) => (i.codigo === codigo ? { ...i, ...p } : i)));
  const pend = pendenciasAtestado({ itens, responsavel: resp });
  const salvar = async () => {
    if (!quando) return toast.error("Informe a data e o horário da inspeção.");
    setSalvando(true);
    const payload = { os_id: os.id, itens: itens as unknown as never, km: Number(km) || null, inspecao_em: new Date(quando).toISOString(), responsavel: resp.trim() || null, funcao: funcao.trim() || null, observacoes: obs.trim() || null };
    const { error } = await supabase.from("manut_os_atestados").upsert(payload, { onConflict: "os_id" });
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(pend.length ? "Atestado salvo — ainda incompleto." : "Atestado de freio, rodas e direção registrado.", pend.length ? { description: pend.join("; ") } : undefined);
    qc.invalidateQueries({ queryKey: ["manut-os-atestado", os.id] });
    onClose();
  };
  const grupos = [...new Set(ITENS_ATESTADO_FREIO.map((i) => i.grupo))];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-3xl overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="pr-6">Atestado de freio, rodas e direção — O.S. {os.numero}</DialogTitle>
          <DialogDescription>Marque cada item como conforme (OK), não conforme (NC) ou não se aplica (NA). Item NC precisa de observação.</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setItens((xs) => marcarTodosConformes(xs, pesado))}>Marcar os demais como conformes{!pesado ? " (pneumático = NA)" : ""}</Button>
        </div>
        <div className="space-y-3">
          {grupos.map((g) => (
            <div key={g}>
              <div className="mb-1 text-xs font-bold uppercase text-primary">{g}</div>
              <div className="divide-y rounded-md border">
                {itens.filter((i) => ITENS_ATESTADO_FREIO.find((m) => m.codigo === i.codigo)?.grupo === g).map((i) => (
                  <div key={i.codigo} className="grid items-center gap-2 px-2 py-1.5 text-sm sm:grid-cols-[1fr_auto_220px]">
                    <span>{i.descricao}</span>
                    <div className="flex gap-1" role="radiogroup" aria-label={i.descricao}>
                      {ESTADOS.map((e) => (
                        <Button key={e.v} type="button" size="sm" variant="outline" role="radio" aria-checked={i.estado === e.v} aria-label={`${i.descricao}: ${e.rot}`}
                          className={cn("h-7 w-10 px-0 text-xs", i.estado === e.v && e.cls)} onClick={() => set(i.codigo, { estado: e.v })}>{e.rot}</Button>
                      ))}
                    </div>
                    <Input className={cn("h-7 text-xs", i.estado === "nc" && (i.obs ?? "").trim().length < OBS_NC_MIN && "border-destructive/60")}
                      placeholder={i.estado === "nc" ? "Descreva a não conformidade" : "Observação (opcional)"} aria-label={`Observação: ${i.descricao}`}
                      value={i.obs ?? ""} onChange={(e) => set(i.codigo, { obs: e.target.value })} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-4">
          <div><Label htmlFor="at-km">Hodômetro</Label><Input id="at-km" type="number" value={km} onChange={(e) => setKm(e.target.value)} /></div>
          <div><Label htmlFor="at-quando">Data e horário da inspeção</Label><Input id="at-quando" type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} /></div>
          <div><Label htmlFor="at-resp">Responsável pela inspeção</Label><Input id="at-resp" list="cad-at-resp" value={resp} onChange={(e) => setResp(e.target.value)} /><CadastroOsDatalist id="cad-at-resp" tipo="mecanico" /></div>
          <div><Label htmlFor="at-funcao">Função</Label><Input id="at-funcao" value={funcao} onChange={(e) => setFuncao(e.target.value)} placeholder="Mecânico, supervisor…" /></div>
        </div>
        <div><Label htmlFor="at-obs">Observações gerais</Label><Textarea id="at-obs" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        {pend.length > 0 && <p className="text-xs text-muted-foreground">Para concluir a O.S. ainda falta: {pend.join("; ")}.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar atestado</Button>
        </div>
        <p className="text-xs text-muted-foreground">As assinaturas do atestado são as mesmas da O.S. (mecânico executor e responsável Norauto pelo link de assinatura).</p>
      </PainelLateralContent>
    </Dialog>
  );
}

/** Botão "Documentos para impressão": gera o PDF de cada documento (ou todos juntos) com as assinaturas da O.S. */
export function DocumentosImpressao({ preventiva, montar, numero, placa }: {
  preventiva: boolean; montar: () => DadosDocumentosOs; numero: number; placa: string | null;
}) {
  const [gerando, setGerando] = useState(false);
  const opcoes: QualDocumento[] = preventiva ? ["preventiva", "atestado", "manutencao"] : ["atestado", "manutencao"];
  const gerar = async (quais: QualDocumento[]) => {
    setGerando(true);
    try {
      const { gerarPdfDocumentosOs } = await import("@/lib/os-documentos-pdf");
      const blob = await gerarPdfDocumentosOs(montar(), quais);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url;
      const nome = quais.length > 1 ? "Documentos" : { preventiva: "Plano-preventiva", atestado: "Atestado-freio-rodas-direcao", manutencao: "Plano-manutencao" }[quais[0]];
      a.download = `${nome}-OS-${numero}-${placa ?? ""}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success(quais.length > 1 ? `${quais.length} documentos da O.S. ${numero} gerados em um PDF.` : `${DOCUMENTO_LABEL[quais[0]]} da O.S. ${numero} gerado.`);
    } catch (e) {
      toast.error(e instanceof Error ? `Falha ao gerar: ${e.message}` : "Falha ao gerar o documento.");
    } finally { setGerando(false); }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={gerando}>{gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}Documentos para impressão<ChevronDown className="ml-1 h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {opcoes.map((q) => <DropdownMenuItem key={q} onSelect={() => gerar([q])}>{DOCUMENTO_LABEL[q]}</DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => gerar(opcoes)}>Todos os documentos ({opcoes.length})</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
