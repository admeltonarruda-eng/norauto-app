import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { analyzeBmWithAi } from "@/lib/bm-ai-review.functions";
import { applyBmToMeasurement } from "@/lib/measurement-automation.functions";
import { Input } from "@/components/ui/input";
import { readBmFile } from "@/lib/bm-file-reader";
import type { BmExtraido, BmIssue } from "@/lib/bm-ai-checks";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertOctagon, AlertTriangle, Bot, CheckCircle2, FileUp, Info, Loader2, ScrollText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/medicoes/conferencia-ia")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Conferência de BM com IA | Norauto" },
      { name: "description", content: "Fiscal envia o boletim de medição e a IA compara valores, corridas e períodos com o contrato e medições anteriores." },
      { property: "og:title", content: "Conferência de BM com IA | Norauto" },
      { property: "og:description", content: "Divergências e pendências acionáveis do boletim de medição, apontadas por IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Review = {
  id: string;
  contract_id: string;
  measurement_id: string | null;
  file_name: string;
  competencia: string | null;
  status: string;
  summary: string;
  extracted: BmExtraido;
  issues: BmIssue[];
  created_at: string;
};

const brl = (n: number | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dataBr = (s: string | null) => (s ? s.split("-").reverse().join("/") : "—");

const SEV = {
  critica: { label: "Crítica", icon: AlertOctagon, cls: "border-destructive/40 bg-destructive/5", badge: "bg-destructive text-destructive-foreground" },
  alerta: { label: "Alerta", icon: AlertTriangle, cls: "border-warning/60 bg-warning/10", badge: "bg-warning text-warning-foreground" },
  info: { label: "Info", icon: Info, cls: "border-border bg-muted/40", badge: "bg-secondary text-secondary-foreground" },
} as const;
const CAT: Record<string, string> = { valor: "Valor", corrida: "Corridas", periodo: "Período", preco: "Preço", quantidade: "Quantidade", duplicidade: "Duplicidade", documento: "Documento", outro: "Outro" };
const RESP: Record<string, string> = { fiscal: "Fiscal", fornecedor: "Fornecedor", analista: "Analista", gestor: "Gestor" };

function ApplyToMeasurement({ review, onDone }: { review: Review; onDone: () => void }) {
  const apply = useServerFn(applyBmToMeasurement);
  const [open, setOpen] = useState(false);
  const [valor, setValor] = useState(review.extracted.valor_total != null ? String(review.extracted.valor_total) : "");
  const [ini, setIni] = useState(review.extracted.periodo_inicio ?? "");
  const [fim, setFim] = useState(review.extracted.periodo_fim ?? "");
  const m = useMutation({
    mutationFn: () => {
      const t = valor.trim();
      const vv = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
      if (!(vv > 0)) throw new Error("Informe o valor bruto do boletim.");
      if (!ini || !fim) throw new Error("Informe o período do boletim.");
      return apply({ data: { reviewId: review.id, valorBruto: vv, periodoInicio: ini, periodoFim: fim } });
    },
    onSuccess: (r) => { toast.success(r.criada ? "Medição criada com o valor do boletim." : "Valor do boletim lançado na medição."); setOpen(false); onDone(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível lançar"),
  });
  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4">
        <Button size="sm" onClick={() => setOpen(true)}><FileUp className="mr-1.5 h-4 w-4" />{review.measurement_id ? "Atualizar valor na medição" : "Lançar na medição"}</Button>
        <span className="text-xs text-muted-foreground">Você confere os números antes; a medição segue o fluxo normal de aprovação.</span>
      </div>
    );
  }
  return (
    <form className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-4 sm:items-end" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <div><Label htmlFor="ap-valor" className="text-xs">Valor bruto (R$)</Label><Input id="ap-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
      <div><Label htmlFor="ap-ini" className="text-xs">Início do período</Label><Input id="ap-ini" type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></div>
      <div><Label htmlFor="ap-fim" className="text-xs">Fim do período</Label><Input id="ap-fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={m.isPending}>{m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirmar"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
    </form>
  );
}

function Page() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const canSend = isAnyRole(["fiscal", "admin", "gestor"]);
  const canApply = isAnyRole(["fiscal", "admin", "gestor", "analista"]);
  const analyze = useServerFn(analyzeBmWithAi);
  const fileRef = useRef<HTMLInputElement>(null);
  const [contractId, setContractId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stage, setStage] = useState<"" | "lendo" | "analisando">("");
  const [filtro, setFiltro] = useState<"pendentes" | "todas">("pendentes");

  const { data: contracts = [] } = useQuery({
    queryKey: ["bmia-contracts"],
    queryFn: async () => (await supabase.from("contracts").select("id,numero_contrato,contratada").order("contratada")).data ?? [],
  });

  const { data: reviews = [] } = useQuery({
    queryKey: ["bmia-reviews", contractId],
    enabled: !!contractId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bm_ai_reviews")
        .select("id,contract_id,measurement_id,file_name,competencia,status,summary,extracted,issues,created_at")
        .eq("contract_id", contractId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as Review[];
    },
  });

  const current = useMemo(() => reviews.find((r) => r.id === selectedId) ?? reviews[0] ?? null, [reviews, selectedId]);

  const run = useMutation({
    mutationFn: async () => {
      if (!file || !contractId) throw new Error("Escolha o contrato e o arquivo do boletim.");
      setStage("lendo");
      const content = await readBmFile(file);
      setStage("analisando");
      return analyze({ data: { contractId, fileName: file.name, text: content.text, images: content.images } });
    },
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["bmia-reviews", contractId] });
      setSelectedId(res.id);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      toast.success("Boletim conferido.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha na conferência"),
    onSettled: () => setStage(""),
  });

  const toggle = useMutation({
    mutationFn: async ({ review, issueId }: { review: Review; issueId: string }) => {
      const issues = review.issues.map((i) => (i.id === issueId ? { ...i, resolvido: !i.resolvido } : i));
      const pend = issues.some((i) => !i.resolvido && i.severidade !== "info");
      const { error } = await supabase.from("bm_ai_reviews").update({ issues: issues as never, status: pend ? "pendente" : "resolvido" }).eq("id", review.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bmia-reviews", contractId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível atualizar"),
  });

  const issues = current?.issues ?? [];
  const order = { critica: 0, alerta: 1, info: 2 } as const;
  const visible = issues.filter((i) => filtro === "todas" || !i.resolvido).sort((a, b) => order[a.severidade] - order[b.severidade]);
  const count = (s: keyof typeof SEV) => issues.filter((i) => i.severidade === s && !i.resolvido).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-fluid-h1 flex items-center gap-2"><Sparkles className="h-6 w-6 text-primary" /> Conferência de BM com IA</h1>
        <p className="mt-1 text-sm text-muted-foreground">Envie o boletim de medição. A IA lê o documento e o sistema compara valores, corridas e períodos com o contrato e as medições anteriores.</p>
      </div>

      <Card className="p-5">
        <div className="grid gap-4 md:grid-cols-[1fr,1fr,auto] md:items-end">
          <div>
            <Label>Contrato</Label>
            <Select value={contractId} onValueChange={(v) => { setContractId(v); setSelectedId(null); }}>
              <SelectTrigger><SelectValue placeholder="Selecione o contrato" /></SelectTrigger>
              <SelectContent>
                {contracts.map((c) => <SelectItem key={c.id} value={c.id}>{c.numero_contrato} — {c.contratada}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Boletim (PDF, Excel, CSV ou foto)</Label>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.xlsx,.xlsm,.csv,.txt,image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium file:text-secondary-foreground"
            />
          </div>
          <Button onClick={() => run.mutate()} disabled={!canSend || !file || !contractId || run.isPending} className="gap-2">
            {run.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            {stage === "lendo" ? "Lendo arquivo…" : stage === "analisando" ? "Analisando com IA…" : "Enviar e conferir"}
          </Button>
        </div>
        {!canSend && <p className="mt-3 text-xs text-muted-foreground">Somente fiscais, gestores ou administradores podem enviar boletins. Você pode consultar as conferências já feitas.</p>}
        {run.isPending && <p className="mt-3 text-xs text-muted-foreground">A análise costuma levar de 20 a 60 segundos.</p>}
      </Card>

      {contractId && !current && !run.isPending && (
        <Card className="p-8 text-center text-sm text-muted-foreground">Nenhuma conferência para este contrato ainda. Envie o primeiro boletim acima.</Card>
      )}

      {current && (
        <div className="grid gap-6 xl:grid-cols-[1fr,300px]">
          <div className="space-y-6">
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">{current.file_name}</div>
                  <h2 className="text-fluid-h2">BM {current.extracted.bm_numero ?? "—"} · {current.competencia ?? "competência não identificada"}</h2>
                </div>
                <Badge className={current.status === "pendente" ? "bg-warning text-warning-foreground" : "bg-success text-success-foreground"}>
                  {current.status === "pendente" ? "Com pendências" : "Sem pendências"}
                </Badge>
              </div>
              <div className="mt-4 flex gap-3 rounded-lg bg-secondary p-4 text-sm">
                <Bot className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <p>{current.summary}</p>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                <Info2 label="Período" value={`${dataBr(current.extracted.periodo_inicio)} a ${dataBr(current.extracted.periodo_fim)}`} />
                <Info2 label="Valor do BM" value={brl(current.extracted.valor_total)} />
                <Info2 label="BMs anteriores (informado)" value={brl(current.extracted.bms_anteriores_informado)} />
                <Info2 label="Corridas" value={current.extracted.corridas_quantidade == null ? "—" : String(current.extracted.corridas_quantidade)} />
              </div>
              {current.measurement_id && (
                <Link to="/medicoes/$id" params={{ id: current.measurement_id }} className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
                  Abrir a medição {current.competencia} →
                </Link>
              )}
              {canApply && <ApplyToMeasurement key={current.id} review={current} onDone={() => qc.invalidateQueries({ queryKey: ["bmia-reviews", contractId] })} />}
            </Card>

            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg">Divergências e pendências</h3>
                <div className="flex items-center gap-2 text-xs">
                  {(["critica", "alerta", "info"] as const).map((s) => (
                    <span key={s} className={cn("rounded-full px-2.5 py-1 font-semibold", SEV[s].badge)}>{count(s)} {SEV[s].label}</span>
                  ))}
                  <Select value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
                    <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pendentes">Só pendentes</SelectItem>
                      <SelectItem value="todas">Todas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {visible.length === 0 && (
                  <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-success" /> Nada pendente.</div>
                )}
                {visible.map((i) => {
                  const S = SEV[i.severidade] ?? SEV.info;
                  return (
                    <div key={i.id} className={cn("rounded-lg border p-4", S.cls, i.resolvido && "opacity-60")}>
                      <div className="flex items-start gap-3">
                        <S.icon className="mt-0.5 h-5 w-5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={cn("font-semibold", i.resolvido && "line-through")}>{i.titulo}</span>
                            <Badge variant="outline">{CAT[i.categoria] ?? i.categoria}</Badge>
                            <Badge variant="outline">{i.origem === "ia" ? "IA" : "Regra do sistema"}</Badge>
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground">{i.detalhe}</p>
                          {(i.esperado || i.encontrado) && (
                            <div className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                              <div><span className="text-muted-foreground">Esperado: </span><b>{i.esperado ?? "—"}</b></div>
                              <div><span className="text-muted-foreground">No BM: </span><b>{i.encontrado ?? "—"}</b></div>
                            </div>
                          )}
                          <div className="mt-2 text-sm"><span className="font-semibold">Ação ({RESP[i.responsavel] ?? i.responsavel}): </span>{i.acao}</div>
                        </div>
                        <label className="flex shrink-0 items-center gap-2 text-xs">
                          <Checkbox checked={i.resolvido} disabled={!canSend || toggle.isPending} onCheckedChange={() => toggle.mutate({ review: current, issueId: i.id })} />
                          Resolvido
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="flex items-center gap-2 text-lg"><ScrollText className="h-5 w-5" /> Itens lidos do boletim</h3>
              <div className="table-scroll mt-3">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase text-muted-foreground">
                    <tr><th className="py-2 pr-3">Descrição</th><th className="pr-3">Linha</th><th className="pr-3 text-right">Qtd</th><th className="pr-3 text-right">Unitário</th><th className="text-right">Total</th></tr>
                  </thead>
                  <tbody>
                    {current.extracted.linhas.map((l, idx) => (
                      <tr key={idx} className="border-t align-top">
                        <td className="max-w-md py-2 pr-3">{l.descricao}</td>
                        <td className="pr-3">{l.linha_qqp ?? "—"}</td>
                        <td className="pr-3 text-right tabular-nums">{l.quantidade ?? "—"}</td>
                        <td className="pr-3 text-right tabular-nums">{brl(l.valor_unitario)}</td>
                        <td className="text-right tabular-nums">{brl(l.valor_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card className="h-fit p-4">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Histórico</h3>
            <div className="space-y-2">
              {reviews.map((r) => {
                const pend = r.issues.filter((i) => !i.resolvido && i.severidade !== "info").length;
                return (
                  <button key={r.id} onClick={() => setSelectedId(r.id)} className={cn("w-full rounded-md border p-3 text-left text-sm transition-colors hover:bg-secondary", current.id === r.id && "border-primary bg-secondary")}>
                    <div className="font-medium">{r.competencia ?? "Sem competência"}</div>
                    <div className="truncate text-xs text-muted-foreground">{r.file_name}</div>
                    <div className="mt-1 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-BR")}</span>
                      <span className={pend ? "font-semibold text-destructive" : "text-success"}>{pend ? `${pend} pendente(s)` : "ok"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function Info2({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}
