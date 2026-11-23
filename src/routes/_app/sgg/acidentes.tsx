import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { hojeIso } from "@/lib/billing-status";
import { STATUS_OCORRENCIA_LABEL, TIPO_OCORRENCIA_LABEL, diasSemAcidente, taxasSst, type TipoOcorrencia } from "@/lib/sst-ocorrencias";
import { fmtData, useFiliaisVisiveis } from "@/components/sgg/shared";
import { useColabsEpi } from "@/components/epi/dados";

export const Route = createFileRoute("/_app/sgg/acidentes")({
  component: Acidentes,
  head: () => ({
    meta: [
      { title: "Acidentes e incidentes | Norauto" },
      { name: "description", content: "Registro de acidentes, quase acidentes e incidentes com afastamento, causa, CAT, plano de ação e taxas de frequência e gravidade." },
      { property: "og:title", content: "Acidentes e incidentes | Norauto" },
      { property: "og:description", content: "Acidentes, causas, ações e taxas de frequência e gravidade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Status = keyof typeof STATUS_OCORRENCIA_LABEL;
type Oc = { id: string; tipo: TipoOcorrencia; ocorrido_em: string; hora: string | null; filial_id: string; colaborador_id: string | null; local: string; descricao: string; parte_corpo: string | null; agente_causador: string | null; causa: string; dias_afastado: number; dias_debitados: number; cat_numero: string | null; status: Status; acao_id: string | null };
const VAZIO = { tipo: "" as TipoOcorrencia | "", ocorrido_em: hojeIso(), hora: "", filial_id: "", colaborador_id: "", local: "", descricao: "", parte_corpo: "", agente_causador: "", causa: "", dias_afastado: 0, dias_debitados: 0, cat_numero: "", status: "aberta" as Status };
const erroMsg = (e: unknown) => (e as { message?: string })?.message ?? "Falha.";

function Acidentes() {
  const qc = useQueryClient(), colabs = useColabsEpi(), { filiais } = useFiliaisVisiveis();
  const q = useQuery({ queryKey: ["sst-ocorrencias"], queryFn: async () => {
    const { data, error } = await supabase.from("sst_ocorrencias").select("*").order("ocorrido_em", { ascending: false }).limit(2000);
    if (error) throw error; return (data ?? []) as unknown as Oc[];
  } });
  const ano = hojeIso().slice(0, 4);
  const [periodo, setPeriodo] = useState(ano), [hht, setHht] = useState(""), [form, setForm] = useState<(typeof VAZIO & { id?: string }) | null>(null), [busy, setBusy] = useState(false);
  const doPeriodo = useMemo(() => (q.data ?? []).filter((o) => o.ocorrido_em.startsWith(periodo)), [q.data, periodo]);
  const t = taxasSst(doPeriodo, Number(hht.replace(/\./g, "").replace(",", ".")) || null);
  const dsa = diasSemAcidente(q.data ?? [], hojeIso());
  const pag = usePaginacao(doPeriodo, 50);
  const nome = (id: string | null) => (id ? colabs.data?.find((c) => c.id === id)?.nome : null) ?? "—";
  const anos = [...new Set([ano, ...(q.data ?? []).map((o) => o.ocorrido_em.slice(0, 4))])].sort().reverse();

  async function salvar() {
    if (!form?.tipo || !form.filial_id || form.descricao.trim().length < 5) return;
    setBusy(true);
    const { id, ...f } = form;
    const linha = { ...f, tipo: f.tipo as TipoOcorrencia, colaborador_id: f.colaborador_id || null, hora: f.hora || null, parte_corpo: f.parte_corpo || null, agente_causador: f.agente_causador || null, cat_numero: f.cat_numero || null, dias_afastado: f.tipo === "com_afastamento" ? Number(f.dias_afastado) || 0 : 0, dias_debitados: Number(f.dias_debitados) || 0 };
    const { error } = id ? await supabase.from("sst_ocorrencias").update(linha).eq("id", id) : await supabase.from("sst_ocorrencias").insert(linha);
    setBusy(false);
    if (error) { toast.error(erroMsg(error)); return; }
    toast.success("Ocorrência salva."); setForm(null);
    await qc.invalidateQueries({ queryKey: ["sst-ocorrencias"] });
  }
  async function criarAcao(o: Oc) {
    const { data, error } = await supabase.from("sgg_acoes").insert({ descricao: `Ação corretiva · ${TIPO_OCORRENCIA_LABEL[o.tipo]} em ${fmtData(o.ocorrido_em)}: ${o.descricao.slice(0, 200)}`, filial_id: o.filial_id, origem: "acidente", categoria: "Acidente", referencia: o.cat_numero ?? null, prioridade: o.tipo === "com_afastamento" ? "Alta" : "Média" }).select("id").single();
    if (error) { toast.error(erroMsg(error)); return; }
    const up = await supabase.from("sst_ocorrencias").update({ acao_id: data.id }).eq("id", o.id);
    if (up.error) { toast.error(erroMsg(up.error)); return; }
    toast.success("Ação criada no Plano de ação."); await qc.invalidateQueries({ queryKey: ["sst-ocorrencias"] });
  }
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isLoading) return <Carregando cartao />;
  const f = form;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi t="Dias sem acidente" v={dsa === null ? "—" : String(dsa)} />
        <Kpi t="Acidentes com afastamento" v={String(t.comAfastamento)} />
        <Kpi t="Dias perdidos + debitados" v={String(t.dias)} />
        <Kpi t="Quase acidentes / incidentes" v={String(t.quaseAcidentes)} />
        <Kpi t="TF · TG" v={t.tf === null ? "Informe HHT" : `${t.tf.toLocaleString("pt-BR")} · ${t.tg?.toLocaleString("pt-BR")}`} />
      </div>
      <Card className="flex flex-wrap items-end gap-3 p-3">
        <div className="space-y-1"><Label>Ano</Label><NativeSelect value={periodo} onChange={(e) => setPeriodo(e.target.value)}>{anos.map((a) => <option key={a}>{a}</option>)}</NativeSelect></div>
        <div className="space-y-1"><Label>Horas-homem trabalhadas no ano (HHT)</Label><Input inputMode="numeric" value={hht} onChange={(e) => setHht(e.target.value)} placeholder="Ex.: 480.000" className="w-48" /></div>
        <p className="text-xs text-muted-foreground">TF = acidentes com afastamento × 1.000.000 ÷ HHT · TG = dias × 1.000.000 ÷ HHT (NBR 14280; trajeto fora). O HHT não é gravado.</p>
        <Button className="ml-auto" onClick={() => setForm({ ...VAZIO, filial_id: filiais.length === 1 ? filiais[0]!.id : "" })}><Plus className="h-4 w-4" />Registrar ocorrência</Button>
      </Card>
      {!doPeriodo.length && <EstadoVazio texto="Nenhuma ocorrência neste ano." dica="Registre também quase acidentes: eles mostram onde agir antes do acidente." />}
      {pag.itens.map((o) => (
        <Card key={o.id} className="space-y-1 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{TIPO_OCORRENCIA_LABEL[o.tipo]} · {fmtData(o.ocorrido_em)}{o.hora ? ` ${o.hora}` : ""}</p>
            <Badge variant={o.status === "encerrada" ? "outline" : "secondary"}>{STATUS_OCORRENCIA_LABEL[o.status]}</Badge>
          </div>
          <p className="text-muted-foreground">{nome(o.colaborador_id)}{o.local ? ` · ${o.local}` : ""}{o.parte_corpo ? ` · ${o.parte_corpo}` : ""}{o.dias_afastado ? ` · ${o.dias_afastado} dia(s) afastado` : ""}{o.cat_numero ? ` · CAT ${o.cat_numero}` : ""}</p>
          <p>{o.descricao}</p>
          {o.causa && <p className="text-xs"><span className="text-muted-foreground">Causa: </span>{o.causa}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={() => setForm({ ...VAZIO, ...o, hora: o.hora ?? "", colaborador_id: o.colaborador_id ?? "", parte_corpo: o.parte_corpo ?? "", agente_causador: o.agente_causador ?? "", cat_numero: o.cat_numero ?? "" })}>Editar / investigar</Button>
            {o.acao_id ? <Badge variant="outline">Ação no plano</Badge> : <Button size="sm" variant="outline" onClick={() => void criarAcao(o)}><ClipboardList className="h-4 w-4" />Criar ação</Button>}
          </div>
        </Card>))}
      <Paginacao {...pag} />
      <Dialog open={!!f} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{f?.id ? "Ocorrência" : "Registrar ocorrência"}</DialogTitle><DialogDescription>Toda alteração fica no histórico. Para encerrar, registre a causa.</DialogDescription></DialogHeader>
          {f && <div className="grid gap-3 sm:grid-cols-2">
            <Campo l="Tipo"><NativeSelect className="w-full" value={f.tipo} onChange={(e) => setForm({ ...f, tipo: e.target.value as TipoOcorrencia })}><option value="">Escolha…</option>{(Object.keys(TIPO_OCORRENCIA_LABEL) as TipoOcorrencia[]).map((k) => <option key={k} value={k}>{TIPO_OCORRENCIA_LABEL[k]}</option>)}</NativeSelect></Campo>
            <Campo l="Filial"><NativeSelect className="w-full" value={f.filial_id} onChange={(e) => setForm({ ...f, filial_id: e.target.value })}><option value="">Escolha…</option>{filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></Campo>
            <Campo l="Data"><Input type="date" max={hojeIso()} value={f.ocorrido_em} onChange={(e) => setForm({ ...f, ocorrido_em: e.target.value })} /></Campo>
            <Campo l="Hora"><Input type="time" value={f.hora} onChange={(e) => setForm({ ...f, hora: e.target.value })} /></Campo>
            <Campo l="Colaborador envolvido"><NativeSelect className="w-full" value={f.colaborador_id} onChange={(e) => setForm({ ...f, colaborador_id: e.target.value })}><option value="">Nenhum / terceiro</option>{(colabs.data ?? []).filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect></Campo>
            <Campo l="Local"><Input value={f.local} onChange={(e) => setForm({ ...f, local: e.target.value })} /></Campo>
            <div className="sm:col-span-2"><Campo l="O que aconteceu"><Textarea value={f.descricao} onChange={(e) => setForm({ ...f, descricao: e.target.value })} /></Campo></div>
            <Campo l="Parte do corpo"><Input value={f.parte_corpo} onChange={(e) => setForm({ ...f, parte_corpo: e.target.value })} /></Campo>
            <Campo l="Agente causador"><Input value={f.agente_causador} onChange={(e) => setForm({ ...f, agente_causador: e.target.value })} /></Campo>
            {f.tipo === "com_afastamento" && <Campo l="Dias afastado"><Input type="number" min={0} value={f.dias_afastado} onChange={(e) => setForm({ ...f, dias_afastado: Number(e.target.value) })} /></Campo>}
            <Campo l="Dias debitados (NBR 14280)"><Input type="number" min={0} value={f.dias_debitados} onChange={(e) => setForm({ ...f, dias_debitados: Number(e.target.value) })} /></Campo>
            <Campo l="Nº da CAT"><Input value={f.cat_numero} onChange={(e) => setForm({ ...f, cat_numero: e.target.value })} /></Campo>
            <Campo l="Situação"><NativeSelect className="w-full" value={f.status} onChange={(e) => setForm({ ...f, status: e.target.value as Status })}>{(Object.keys(STATUS_OCORRENCIA_LABEL) as Status[]).map((k) => <option key={k} value={k}>{STATUS_OCORRENCIA_LABEL[k]}</option>)}</NativeSelect></Campo>
            <div className="sm:col-span-2"><Campo l="Causa apurada"><Textarea value={f.causa} onChange={(e) => setForm({ ...f, causa: e.target.value })} placeholder="Ex.: piso molhado sem sinalização" /></Campo></div>
          </div>}
          <DialogFooter><Button disabled={busy || !f?.tipo || !f?.filial_id || (f?.descricao.trim().length ?? 0) < 5} onClick={() => void salvar()}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
const Kpi = ({ t, v }: { t: string; v: string }) => <Card className="p-3"><p className="text-xs text-muted-foreground">{t}</p><p className="text-2xl font-semibold">{v}</p></Card>;
const Campo = ({ l, children }: { l: string; children: React.ReactNode }) => <div className="space-y-1"><Label>{l}</Label>{children}</div>;
