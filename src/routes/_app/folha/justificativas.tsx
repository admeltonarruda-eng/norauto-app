import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, FileDown, Plus, Undo2, X } from "lucide-react";
import { gerarPdfJustificativa } from "@/lib/rh-ponto/justificativa-pdf";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { PaginaInterna } from "@/components/PaginaInterna";
import { PadAssinatura } from "@/components/rh-ponto/PadAssinatura";
import { VerAtestado } from "@/components/rh-ponto/VerAtestado";
import { IndicadoresJustificativas } from "@/components/rh-ponto/IndicadoresJustificativas";
import { JustificarPonto } from "@/components/colaborador/JustificarPonto";
import { decidirJustificativa } from "@/lib/rh-ponto/justificativa.functions";
import { STATUS_JUSTIFICATIVA_LABEL, TIPO_JUSTIFICATIVA_LABEL, type Seg, type StatusJustificativa, type TipoJustificativa } from "@/lib/rh-ponto/justificativa";

export const Route = createFileRoute("/_app/folha/justificativas")({
  component: Justificativas,
  head: () => ({ meta: [
    { title: "Justificativas de ponto | RH Norauto" },
    { name: "description", content: "Justificativas de ponto assinadas pelo colaborador, para o gestor da filial assinar e o RH validar." },
    { property: "og:title", content: "Justificativas de ponto | RH Norauto" },
    { property: "og:description", content: "Colaborador assina, gestor aprova, RH valida." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

type J = { id: string; colaborador_id: string; colab_nome: string; data: string; tipo: TipoJustificativa; horarios: Seg[]; motivo: string; status: StatusJustificativa; colab_assinatura: string; colab_assinado_em: string; gestor_nome: string | null; gestor_assinatura: string | null; gestor_assinado_em: string | null; gestor_motivo: string | null; rh_nome: string | null; rh_em: string | null; rh_motivo: string | null; conteudo_hash: string; anexo_path: string | null; anexo_sha256: string | null; atestado_data: string | null; atestado_dias: number | null; cid_codigo: string | null; cid_descricao: string | null };
const br = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
const dh = (d: string) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

function Justificativas() {
  const qc = useQueryClient(), decidir = useServerFn(decidirJustificativa);
  const [filtro, setFiltro] = useState<StatusJustificativa | "todos">("aguardando_gestor");
  const q = useQuery({ queryKey: ["rh-justificativas"], queryFn: async () => {
    const { data, error } = await supabase.from("rh_ponto_justificativas").select("id,colaborador_id,colab_nome,data,tipo,horarios,motivo,status,colab_assinatura,colab_assinado_em,gestor_nome,gestor_assinatura,gestor_assinado_em,gestor_motivo,rh_nome,rh_em,rh_motivo,conteudo_hash,anexo_path,anexo_sha256,atestado_data,atestado_dias,cid_codigo,cid_descricao").order("created_at", { ascending: false }).limit(1000);
    if (error) throw error; return (data ?? []) as unknown as J[];
  } });
  const [acao, setAcao] = useState<{ j: J; etapa: "gestor" | "rh"; aprovar: boolean } | null>(null), [motivo, setMotivo] = useState(""), [png, setPng] = useState(""), [busy, setBusy] = useState(false);
  const lista = (q.data ?? []).filter((j) => filtro === "todos" || j.status === filtro);
  const pag = usePaginacao(lista, 50);
  const cont = (s: StatusJustificativa) => (q.data ?? []).filter((j) => j.status === s).length;
  async function confirmar() {
    if (!acao) return; setBusy(true);
    try { await decidir({ data: { id: acao.j.id, etapa: acao.etapa, aprovar: acao.aprovar, motivo, assinatura: png || undefined } }); toast.success("Registrado."); setAcao(null); setMotivo(""); setPng(""); await qc.invalidateQueries({ queryKey: ["rh-justificativas"] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha."); }
    setBusy(false);
  }
  const [incluir, setIncluir] = useState(false);
  const precisaAssinar = acao?.etapa === "gestor" && acao.aprovar, precisaMotivo = !!acao && !acao.aprovar;
  return (
    <PaginaInterna titulo="Justificativas de ponto" descricao="O colaborador assina no portal, o gestor da filial assina e aprova, e o RH valida. Nada altera o ponto importado nem a folha." extra={<Button onClick={() => setIncluir(true)}><Plus className="h-4 w-4" />Incluir justificativa</Button>}>
      <Dialog open={incluir} onOpenChange={setIncluir}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Incluir justificativa de ponto</DialogTitle><DialogDescription>Fica no nome do colaborador ligado ao seu login, com a sua assinatura, e segue para o gestor da filial e o RH.</DialogDescription></DialogHeader>
          <JustificarPonto abertoInicial />
        </DialogContent>
      </Dialog>
      <div className="space-y-3">
        {q.data && <IndicadoresJustificativas linhas={q.data} />}
        <NativeSelect aria-label="Situação" className="w-64" value={filtro} onChange={(e) => setFiltro(e.target.value as StatusJustificativa | "todos")}>
          {(Object.keys(STATUS_JUSTIFICATIVA_LABEL) as StatusJustificativa[]).map((s) => <option key={s} value={s}>{STATUS_JUSTIFICATIVA_LABEL[s]} ({cont(s)})</option>)}<option value="todos">Todas</option>
        </NativeSelect>
        {q.error ? <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} /> : q.isLoading ? <Carregando cartao /> : !lista.length ? <EstadoVazio texto="Nenhuma justificativa nesta situação." /> : pag.itens.map((j) => (
          <Card key={j.id} className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{j.colab_nome} · {br(j.data)}</p><Badge variant="outline">{STATUS_JUSTIFICATIVA_LABEL[j.status]}</Badge></div>
            <p>{TIPO_JUSTIFICATIVA_LABEL[j.tipo]}{j.horarios.length ? ` · horário correto ${j.horarios.map((h) => `${h.inicio}–${h.fim}`).join(" / ")}` : ""}</p>
            <p className="text-muted-foreground">“{j.motivo}”</p>
            {j.tipo === "atestado" && <div className="flex flex-wrap items-center gap-2 text-xs"><span>Atestado de {j.atestado_data ? br(j.atestado_data) : "—"} · {j.atestado_dias ?? "—"} dia(s)</span><span>CID: {j.cid_codigo ? `${j.cid_codigo} · ${j.cid_descricao ?? ""} (autorizado)` : "não informado"}</span>{j.anexo_path ? <VerAtestado id={j.id} /> : <Badge variant="destructive">Sem arquivo</Badge>}</div>}
            <div className="flex flex-wrap gap-4 text-xs">
              <div><img src={j.colab_assinatura} alt="Assinatura do colaborador" className="h-10 rounded border bg-background" /><p>Colaborador · {dh(j.colab_assinado_em)}</p></div>
              {j.gestor_assinatura && <div><img src={j.gestor_assinatura} alt="Assinatura do gestor" className="h-10 rounded border bg-background" /><p>Gestor {j.gestor_nome} · {j.gestor_assinado_em && dh(j.gestor_assinado_em)}</p></div>}
              {j.rh_em && <div className="self-end"><p>RH {j.rh_nome} · {dh(j.rh_em)}</p></div>}
            </div>
            {(j.gestor_motivo || j.rh_motivo) && <p className="text-xs">Observação: {j.rh_motivo ?? j.gestor_motivo}</p>}
            <p className="break-all text-[10px] text-muted-foreground">Código de integridade: {j.conteudo_hash}</p>
            <Button size="sm" variant="ghost" onClick={() => void gerarPdfJustificativa(j)}><FileDown className="h-4 w-4" />PDF do formulário</Button>
            {j.status === "aguardando_gestor" && <div className="flex gap-2"><Button size="sm" onClick={() => setAcao({ j, etapa: "gestor", aprovar: true })}><Check className="h-4 w-4" />Assinar e aprovar</Button><Button size="sm" variant="outline" onClick={() => setAcao({ j, etapa: "gestor", aprovar: false })}><Undo2 className="h-4 w-4" />Devolver</Button></div>}
            {j.status === "aguardando_rh" && <div className="flex gap-2"><Button size="sm" onClick={() => setAcao({ j, etapa: "rh", aprovar: true })}><Check className="h-4 w-4" />Validar (RH)</Button><Button size="sm" variant="outline" onClick={() => setAcao({ j, etapa: "rh", aprovar: false })}><X className="h-4 w-4" />Recusar</Button></div>}
          </Card>))}
        <Paginacao {...pag} />
      </div>
      <Dialog open={!!acao} onOpenChange={(o) => !o && setAcao(null)}>
        <DialogContent><DialogHeader><DialogTitle>{acao?.etapa === "gestor" ? (acao.aprovar ? "Assinar e aprovar" : "Devolver ao colaborador") : acao?.aprovar ? "Validar justificativa" : "Recusar justificativa"}</DialogTitle><DialogDescription>{acao?.j.colab_nome} · {acao && br(acao.j.data)}</DialogDescription></DialogHeader>
          {precisaAssinar && <PadAssinatura onChange={setPng} />}
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={precisaMotivo ? "Motivo (obrigatório)" : "Observação (opcional)"} />
          <DialogFooter><Button disabled={busy || (precisaAssinar && !png) || (precisaMotivo && motivo.trim().length < 5)} onClick={() => void confirmar()}>Confirmar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </PaginaInterna>
  );
}
