import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { vencimentoDe } from "@/lib/treinamentos";
import { enviarCertificado, fmtData, useInvalidarTreinamentos, type Treino } from "./dados";

/** Lança uma conclusão (ou falta) de um colaborador, com certificado opcional. */
export function ParticipacaoDialog({ colaboradorId, colaboradorNome, treinos, treinoInicial, onClose }: {
  colaboradorId: string; colaboradorNome: string; treinos: Treino[]; treinoInicial?: string | null; onClose: () => void;
}) {
  const invalidar = useInvalidarTreinamentos();
  const [treino, setTreino] = useState(treinoInicial ?? "");
  const [data, setData] = useState("");
  const [presenca, setPresenca] = useState<"presente" | "ausente">("presente");
  const [justificativa, setJustificativa] = useState("");
  const [validadeManual, setValidadeManual] = useState("");
  const [ch, setCh] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);
  const t = treinos.find((x) => x.id === treino);
  const previsto = t && data ? vencimentoDe({ data_conclusao: data, validade_manual: validadeManual || null }, t) : null;

  async function salvar() {
    if (!treino || !data) { toast.error("Escolha o treinamento e a data."); return; }
    if (presenca === "ausente" && justificativa.trim().length < 3) { toast.error("Informe a justificativa da falta."); return; }
    setSalvando(true);
    try {
      const cert = arquivo ? await enviarCertificado(colaboradorId, arquivo) : null;
      const { error } = await supabase.from("sgg_treinamento_participacoes").insert({
        colaborador_id: colaboradorId, treinamento_id: treino, data_conclusao: data, presenca,
        justificativa: presenca === "ausente" ? justificativa.trim() : null,
        validade_manual: validadeManual || null, carga_horaria_h: ch ? Number(ch.replace(",", ".")) : null,
        certificado_path: cert?.path ?? null, certificado_nome: cert?.nome ?? null, observacoes: obs || null,
      });
      if (error) throw new Error(error.code === "23505" ? "Esse treinamento já está lançado para este colaborador nesta data." : error.message);
      toast.success(presenca === "presente" ? "Conclusão lançada." : "Falta registrada.");
      invalidar();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Lançar treinamento — {colaboradorNome}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Treinamento</Label>
            <Select value={treino} onValueChange={setTreino}>
              <SelectTrigger><SelectValue placeholder="Escolha…" /></SelectTrigger>
              <SelectContent>{treinos.filter((x) => x.ativo).map((x) => <SelectItem key={x.id} value={x.id}>{x.nome}{x.norma ? ` · ${x.norma}` : ""}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Data de conclusão</Label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
            <div className="grid gap-1.5">
              <Label>Presença</Label>
              <Select value={presenca} onValueChange={(v) => setPresenca(v as "presente" | "ausente")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="presente">Presente</SelectItem><SelectItem value="ausente">Ausente</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          {presenca === "ausente" ? (
            <div className="grid gap-1.5"><Label>Justificativa da falta</Label><Textarea rows={2} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Ex.: férias, atestado, escala…" /></div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5"><Label>Validade do certificado (se diferente)</Label><Input type="date" value={validadeManual} onChange={(e) => setValidadeManual(e.target.value)} /></div>
                <div className="grid gap-1.5"><Label>Carga horária (h)</Label><Input inputMode="decimal" value={ch} onChange={(e) => setCh(e.target.value)} placeholder={t?.carga_horaria_h ? String(t.carga_horaria_h) : ""} /></div>
              </div>
              {t && data && <p className="-mt-1 text-xs text-muted-foreground">{previsto ? `Vence em ${fmtData(previsto)}.` : "Este treinamento não vence."}</p>}
              <div className="grid gap-1.5"><Label>Certificado (PDF ou foto)</Label><Input type="file" accept=".pdf,image/*" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} /></div>
            </>
          )}
          <div className="grid gap-1.5"><Label>Observações</Label><Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dispensa — só gerente geral ou admin (a regra também está no banco). */
export function DispensaDialog({ colaboradorId, colaboradorNome, treino, onClose }: { colaboradorId: string; colaboradorNome: string; treino: Treino; onClose: () => void }) {
  const invalidar = useInvalidarTreinamentos();
  const [motivo, setMotivo] = useState("");
  const [ate, setAte] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (motivo.trim().length < 5) { toast.error("Descreva o motivo da dispensa."); return; }
    setSalvando(true);
    const { error } = await supabase.rpc("sgg_treinamento_dispensar", { _colaborador: colaboradorId, _treinamento: treino.id, _motivo: motivo.trim(), _valida_ate: (ate || null) as string });
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Dispensa aprovada e registrada.");
    invalidar();
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Dispensar {treino.nome}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{colaboradorNome}. A dispensa fica registrada com seu nome e pode ser revogada depois.</p>
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label>Motivo</Label><Textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: não executa a atividade; certificado equivalente de outra empresa…" /></div>
          <div className="grid gap-1.5"><Label>Válida até (opcional)</Label><Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Aprovar dispensa</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
