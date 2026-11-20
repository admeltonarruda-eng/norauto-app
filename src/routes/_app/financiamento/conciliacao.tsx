import { useMemo, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/use-permissoes";
import { brl, dataBr, useCarteira, useInvalidarFinan, type ContratoVM, type DivergenciaRow } from "@/components/financiamento/dados";
import { ACAO_LABEL, DIVERGENCIA_LABEL, detectarAnomalias, r2, recomendarAcao, type AcaoDivergencia, type TipoDivergencia } from "@/lib/financiamento";

export const Route = createFileRoute("/_app/financiamento/conciliacao")({
  component: MesaConciliacao,
  head: () => ({
    meta: [
      { title: "Mesa de conciliação · Financiamento | Norauto" },
      { name: "description", content: "Fila de divergências entre extrato e cronograma com motivo provável, ação sugerida pelo histórico e resolução em poucos cliques." },
      { property: "og:title", content: "Mesa de conciliação · Financiamento | Norauto" },
      { property: "og:description", content: "Divergências de financiamentos com ação sugerida." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const ehValor = (t: string) => ["valor_pago", "juros_calculo", "saldo_residual", "saldo_banco", "tarifa_nao_prevista"].includes(t);

function MesaConciliacao() {
  const { contratos, divergencias, tol, carregando, erro } = useCarteira();
  const { pode } = usePermissoes();
  const inval = useInvalidarFinan();
  const [sel, setSel] = useState<DivergenciaRow | null>(null);
  const [recalc, setRecalc] = useState(false);
  const porId = useMemo(() => new Map(contratos.map((c) => [c.id, c])), [contratos]);
  const resolvidas = useMemo(() => divergencias.filter((d) => d.status === "resolvida").map((d) => ({ tipo: d.tipo, credor: porId.get(d.contrato_id)?.credor ?? null, acao: d.acao })), [divergencias, porId]);
  const abertas = divergencias.filter((d) => d.status === "aberta").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const historico = divergencias.filter((d) => d.status !== "aberta").sort((a, b) => (b.resolvido_em ?? "").localeCompare(a.resolvido_em ?? "")).slice(0, 15);

  const recalcular = async () => {
    setRecalc(true);
    try {
      let novas = 0, encerradas = 0;
      for (const c of contratos) {
        const atuais = detectarAnomalias({ ...c, ativoCompleto: c.ativoCompleto, tarifasExtrato: c.row.tarifas_extrato == null ? null : Number(c.row.tarifas_extrato), taxaExtrato: c.row.taxa_extrato_aa == null ? null : Number(c.row.taxa_extrato_aa) }, tol);
        const chave = (t: string, p: number) => `${t}|${p}`;
        const abertasC = abertas.filter((d) => d.contrato_id === c.id);
        const ja = new Set(abertasC.map((d) => chave(d.tipo, d.parcela_ref)));
        const agora = new Set(atuais.map((d) => chave(d.tipo, d.parcela ?? 0)));
        const inserir = atuais.filter((d) => !ja.has(chave(d.tipo, d.parcela ?? 0))).map((d) => ({ contrato_id: c.id, parcela_ref: d.parcela ?? 0, tipo: d.tipo, esperado: d.esperado, encontrado: d.encontrado, tolerancia: d.tolerancia, motivo: d.motivo, acao_sugerida: d.acaoSugerida }));
        if (inserir.length) { const { error } = await supabase.from("fin_financ_divergencias").insert(inserir); if (error) throw error; novas += inserir.length; }
        for (const d of abertasC.filter((x) => !agora.has(chave(x.tipo, x.parcela_ref)))) {
          const { error } = await supabase.from("fin_financ_divergencias").update({ status: "resolvida", acao: "recalculo", justificativa: "Não aparece mais no recálculo com os dados atuais." }).eq("id", d.id);
          if (error) throw error; encerradas++;
        }
      }
      toast.success(`Recálculo concluído: ${novas} nova(s), ${encerradas} encerrada(s).`);
      await inval();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha no recálculo."); }
    finally { setRecalc(false); }
  };

  if (erro) return <QueryErrorCard error={erro} />;
  if (carregando) return <Skeleton className="h-64" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{abertas.length} divergência(s) em aberto. Tolerâncias: {brl(tol.valor)} ou {(tol.pctAjuste * 100).toFixed(1)}% para ajuste, {tol.dias} dia(s) de atraso.</p>
        {pode("financiamento", "editar") && <Button size="sm" variant="outline" onClick={recalcular} disabled={recalc}><RefreshCw className={`mr-1 h-4 w-4 ${recalc ? "animate-spin" : ""}`} />Recalcular divergências</Button>}
      </div>
      {abertas.length === 0 && <Card className="p-6 text-sm text-muted-foreground">Nenhuma divergência em aberto.</Card>}
      <div className="space-y-2">
        {abertas.map((d) => {
          const c = porId.get(d.contrato_id);
          const rec = recomendarAcao(d.tipo as TipoDivergencia, c?.credor ?? null, resolvidas);
          return (
            <Card key={d.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="border-warning/40 bg-warning/15 text-warning-foreground">{DIVERGENCIA_LABEL[d.tipo as TipoDivergencia] ?? d.tipo}</Badge>
                  {c && <Link to="/financiamento/contrato/$id" params={{ id: c.id }} className="font-medium text-primary hover:underline">Contrato {c.numero}</Link>}
                  <span className="text-xs text-muted-foreground">{c?.credor}{d.parcela_ref ? ` · parcela ${d.parcela_ref}` : ""} · desde {dataBr(d.created_at)}</span>
                </div>
                <p>{d.motivo}</p>
                {ehValor(d.tipo) && d.esperado != null && <p className="text-xs text-muted-foreground">Esperado {brl(Number(d.esperado))} · encontrado {brl(Number(d.encontrado))}{d.tolerancia != null ? ` · tolerância ${brl(Number(d.tolerancia))}` : ""}</p>}
                <p className="text-xs"><span className="font-medium">Sugestão:</span> {ACAO_LABEL[rec.acao]} <span className="text-muted-foreground">— {rec.base}</span></p>
              </div>
              {pode("financiamento", "editar") && <Button size="sm" onClick={() => setSel(d)}>Resolver</Button>}
            </Card>
          );
        })}
      </div>
      {historico.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold">Resolvidas recentemente (base das sugestões)</h3>
          {historico.map((d) => <p key={d.id} className="border-b py-1 text-sm"><span className="text-muted-foreground">{dataBr(d.resolvido_em)}</span> · {porId.get(d.contrato_id)?.numero} · {DIVERGENCIA_LABEL[d.tipo as TipoDivergencia] ?? d.tipo} → <span className="font-medium">{ACAO_LABEL[d.acao as AcaoDivergencia] ?? d.acao ?? d.status}</span>{d.justificativa ? ` — ${d.justificativa}` : ""}</p>)}
        </Card>
      )}
      {sel && porId.get(sel.contrato_id) && <ResolverDialog d={sel} c={porId.get(sel.contrato_id)!} sugestao={recomendarAcao(sel.tipo as TipoDivergencia, porId.get(sel.contrato_id)?.credor ?? null, resolvidas).acao} onClose={() => setSel(null)} />}
    </div>
  );
}

function ResolverDialog({ d, c, sugestao, onClose }: { d: DivergenciaRow; c: ContratoVM; sugestao: AcaoDivergencia; onClose: () => void }) {
  const [acao, setAcao] = useState<AcaoDivergencia>(sugestao);
  const [just, setJust] = useState("");
  const [resp, setResp] = useState(d.responsavel ?? "");
  const [prazo, setPrazo] = useState(d.prazo ?? "");
  const [salvando, setSalvando] = useState(false);
  const inval = useInvalidarFinan();
  const dif = d.encontrado != null && d.esperado != null ? r2(Number(d.encontrado) - Number(d.esperado)) : 0;
  const salvarTratativa = async () => {
    const { error } = await supabase.from("fin_financ_divergencias").update({ responsavel: resp || null, prazo: prazo || null }).eq("id", d.id);
    if (error) return toast.error(error.message);
    toast.success("Responsável e prazo registrados."); await inval(); onClose();
  };
  const resolver = async () => {
    if (acao === "ignorar" && !just.trim()) return toast.error("Informe a justificativa para ignorar.");
    setSalvando(true);
    try {
      const parc = d.parcela_ref ? (await supabase.from("fin_financ_parcelas").select("id,data_pagamento,vencimento").eq("contrato_id", c.id).eq("numero", d.parcela_ref).maybeSingle()).data : null;
      if ((acao === "amortizacao_extra" || acao === "tarifa") && Math.abs(dif) > 0) {
        const { error } = await supabase.from("fin_financ_pagamentos").insert({ contrato_id: c.id, parcela_id: parc?.id ?? null, tipo: acao, data: parc?.data_pagamento ?? parc?.vencimento ?? new Date().toISOString().slice(0, 10), valor: Math.abs(dif), origem: "manual", observacao: `Diferença classificada na conciliação: ${d.motivo ?? ""}`.slice(0, 500) });
        if (error) throw error;
      }
      if (parc && ["aceitar_ajuste", "amortizacao_extra", "tarifa"].includes(acao)) {
        const { error } = await supabase.from("fin_financ_parcelas").update({ conciliacao: "ajuste", multiplas_amortizacoes: acao === "amortizacao_extra" }).eq("id", parc.id);
        if (error) throw error;
      }
      const { error } = await supabase.from("fin_financ_divergencias").update({ status: acao === "ignorar" ? "ignorada" : "resolvida", acao, justificativa: just || null, responsavel: resp || null, prazo: prazo || null }).eq("id", d.id);
      if (error) throw error;
      toast.success("Divergência tratada."); await inval(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao resolver."); }
    finally { setSalvando(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent>
        <DialogHeader><DialogTitle>Resolver — contrato {c.numero}</DialogTitle></DialogHeader>
        <p className="text-sm">{d.motivo}</p>
        <div><Label>Ação</Label>
          <Select value={acao} onValueChange={(v) => setAcao(v as AcaoDivergencia)}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(ACAO_LABEL) as AcaoDivergencia[]).map((k) => <SelectItem key={k} value={k}>{ACAO_LABEL[k]}{k === sugestao ? " (sugerida)" : ""}</SelectItem>)}</SelectContent></Select>
        </div>
        {(acao === "amortizacao_extra" || acao === "tarifa") && <p className="text-xs text-muted-foreground">Será lançado um pagamento de {brl(Math.abs(dif))} como {ACAO_LABEL[acao].toLowerCase()} vinculado à parcela.</p>}
        {acao === "corrigir_cadastro" && <p className="text-xs text-muted-foreground">Corrija na <Link to="/financiamento/contrato/$id" params={{ id: c.id }} className="text-primary underline">ficha do contrato</Link> e depois marque aqui como resolvida (ou use "Recalcular divergências").</p>}
        <div><Label>Justificativa {acao === "ignorar" ? "(obrigatória)" : "(opcional)"}</Label><Textarea value={just} onChange={(e) => setJust(e.target.value)} rows={2} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>Responsável</Label><Input value={resp} onChange={(e) => setResp(e.target.value)} /></div>
          <div><Label>Prazo</Label><Input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={salvarTratativa}>Só registrar responsável</Button>
          <Button onClick={resolver} disabled={salvando}>Resolver</Button>
        </DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}
