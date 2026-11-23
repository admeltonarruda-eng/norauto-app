import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CabecalhoModulo } from "@/components/dados";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Plus, Award, Info } from "lucide-react";
import { mergeRules, hydroNotaFromPctNc, faixaParaIP, type MeasurementRules, type SlaIndicador } from "@/lib/measurement-rules";
import { round3 } from "@/lib/round";
import { GlosaParetoCard } from "@/components/GlosaParetoCard";

async function applySlaToMeasurement(measurementId: string, pct: number, incluirDespesas: boolean) {
  const { data: m, error: e1 } = await supabase
    .from("measurements")
    .select("valor_bruto,valor_glosa")
    .eq("id", measurementId)
    .single();
  if (e1) throw e1;
  let despesas = 0;
  if (!incluirDespesas) {
    const { data: exp } = await supabase
      .from("expense_records")
      .select("valor")
      .eq("measurement_id", measurementId);
    despesas = (exp ?? []).reduce((s, r: any) => s + Number(r.valor ?? 0), 0);
  }
  const bruto = Number(m?.valor_bruto ?? 0);
  const glosa = Number(m?.valor_glosa ?? 0);
  const base = round3(bruto - despesas);
  const slaGlosa = round3((base * Number(pct || 0)) / 100);
  const liquido = round3(bruto - glosa - slaGlosa);
  const { error: e2 } = await supabase
    .from("measurements")
    .update({ valor_glosa_sla: slaGlosa, valor_liquido: liquido })
    .eq("id", measurementId);
  if (e2) throw e2;
  return { base, slaGlosa, liquido };
}


export const Route = createFileRoute("/_app/sla")({ head: () => ({ meta: [{ title: "SLA · Norauto" }, { name: "description", content: "Indicadores de nível de serviço por medição." }, { property: "og:title", content: "SLA · Norauto" }, { property: "og:description", content: "Indicadores de nível de serviço por medição." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: Page });

type MeasOpt = { id: string; competencia: string; contract_id: string; contracts: { contratada: string; numero_contrato: string; cod_sap: string } | null };

function Page() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: measurements = [] } = useQuery({
    queryKey: ["meas-for-sla"],
    queryFn: async () => (await supabase.from("measurements").select("id, competencia, contract_id, contracts(contratada, numero_contrato, cod_sap)").order("periodo_inicio", { ascending: false })).data as MeasOpt[] ?? [],
  });
  const { data: evals = [] } = useQuery({
    queryKey: ["sla-evals"],
    queryFn: async () => (await supabase.from("sla_evaluations").select("*, sla_indicators(*), measurements(competencia, contracts(contratada))").order("created_at", { ascending: false })).data ?? [],
  });

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <CabecalhoModulo titulo="SLA · Avaliação de Desempenho" descricao={<>Cada contrato usa seu próprio modelo de avaliação (definido em Regras de Medição).</>} />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Nova Avaliação</Button></DialogTrigger>
          <DialogContent className="max-w-4xl max-h-dialog overflow-y-auto">
            <DialogHeader><DialogTitle>Avaliar Desempenho</DialogTitle></DialogHeader>
            <NewEvaluationForm measurements={measurements} onSaved={() => { qc.invalidateQueries({ queryKey: ["sla-evals"] }); setOpen(false); }} />
          </DialogContent>
        </Dialog>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlosaParetoCard dim="linha" />
        <GlosaParetoCard dim="contrato" />
      </div>
      <Card className="p-4">
        <Table>
          <TableHeader><TableRow><TableHead>Contrato</TableHead><TableHead>Competência</TableHead><TableHead>IP / Score</TableHead><TableHead>Classificação</TableHead><TableHead className="text-right">% Glosa</TableHead></TableRow></TableHeader>
          <TableBody>
            {evals.map((e: any) => (
              <TableRow key={e.id}>
                <TableCell className="text-xs">{e.measurements?.contracts?.contratada ?? "—"}</TableCell>
                <TableCell className="font-medium">{e.competencia}</TableCell>
                <TableCell><div className="flex items-center gap-2"><Award className="h-4 w-4 text-gold" />{Number(e.score_total).toFixed(2)}</div></TableCell>
                <TableCell>{e.classificacao}</TableCell>
                <TableCell className="text-right text-destructive">{Number(e.percentual_glosa).toFixed(2)}%</TableCell>
              </TableRow>
            ))}
            {evals.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Nenhuma avaliação</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function NewEvaluationForm({ measurements, onSaved }: { measurements: MeasOpt[]; onSaved: () => void }) {
  const [measurementId, setMeasurementId] = useState<string>("");
  const selected = measurements.find(m => m.id === measurementId);

  const { data: rules } = useQuery({
    queryKey: ["contract-rules", selected?.contract_id],
    enabled: !!selected,
    queryFn: async (): Promise<MeasurementRules> => {
      const { data } = await supabase.rpc("get_contract_rules", { _contract: selected!.contract_id });
      return mergeRules(data as any);
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <Label>Medição</Label>
        <Select value={measurementId} onValueChange={setMeasurementId}>
          <SelectTrigger><SelectValue placeholder="Selecionar medição" /></SelectTrigger>
          <SelectContent>
            {measurements.map(m => (
              <SelectItem key={m.id} value={m.id}>
                {m.competencia} · {m.contracts?.contratada} · {m.contracts?.numero_contrato}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!selected && (
        <Card className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Info className="h-4 w-4" /> Selecione uma medição para carregar o modelo de SLA do contrato.
        </Card>
      )}

      {selected && rules && !rules.sla.habilitado && (
        <Card className="p-4 text-sm">SLA está <b>desabilitado</b> nas regras deste contrato. Habilite em <i>Regras de Medição</i>.</Card>
      )}

      {selected && rules?.sla.habilitado && rules.sla.modelo === "hydro_ip" && (
        <HydroIPForm measurement={selected} rules={rules} onSaved={onSaved} />
      )}

      {selected && rules?.sla.habilitado && rules.sla.modelo === "score_simples" && (
        <ScoreSimplesForm measurement={selected} rules={rules} onSaved={onSaved} />
      )}
    </div>
  );
}

// ====================== Modelo Score Simples ======================
function ScoreSimplesForm({ measurement, rules, onSaved }: { measurement: MeasOpt; rules: MeasurementRules; onSaved: () => void }) {
  const [notas, setNotas] = useState<Record<string, number>>(() => Object.fromEntries(rules.sla.indicadores.map(i => [i.codigo, 100])));
  const [obs, setObs] = useState("");
  const [incluirDespesas, setIncluirDespesas] = useState(false);

  const total = useMemo(() => rules.sla.indicadores.reduce((s, i) => s + ((notas[i.codigo] ?? 0) * i.peso) / 100, 0), [notas, rules]);
  const faixa = faixaParaIP(total, rules.sla.faixas);

  const save = useMutation({
    mutationFn: async () => {
      const pct = faixa?.glosa_pct ?? 0;
      const { data: ev, error } = await supabase.from("sla_evaluations").insert({
        measurement_id: measurement.id, contract_id: measurement.contract_id, competencia: measurement.competencia,
        score_total: total, percentual_glosa: pct, classificacao: faixa?.label ?? "N/A",
        observacoes: [obs, `Base SLA: ${incluirDespesas ? "bruto" : "bruto - despesas"}`].filter(Boolean).join(" | "),
      }).select().single();
      if (error) throw error;
      await supabase.from("sla_indicators").insert(rules.sla.indicadores.map(i => ({
        evaluation_id: ev.id, codigo: i.codigo, descricao: i.descricao, peso: i.peso, nota: notas[i.codigo] ?? 0,
      })));
      const r = await applySlaToMeasurement(measurement.id, pct, incluirDespesas);
      return r;
    },
    onSuccess: (r) => { toast.success(`Glosa SLA aplicada: R$ ${r.slaGlosa.toLocaleString("pt-BR",{minimumFractionDigits:2})}`); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      {rules.sla.indicadores.map(i => (
        <div key={i.codigo} className="grid grid-cols-[1fr,80px,60px] items-center gap-2 rounded border p-3">
          <div>
            <div className="text-sm font-medium">{i.codigo} · {i.descricao}</div>
            <div className="text-xs text-muted-foreground">peso {i.peso}%</div>
          </div>
          <Input type="number" min="0" max="100" value={notas[i.codigo] ?? 0}
            onChange={(e) => setNotas(n => ({ ...n, [i.codigo]: Number(e.target.value) }))} />
          <span className="text-xs text-muted-foreground">/ 100</span>
        </div>
      ))}
      <div><Label>Observações</Label><Textarea value={obs} onChange={(e) => setObs(e.target.value)} /></div>
      <SlaBaseToggle incluirDespesas={incluirDespesas} setIncluirDespesas={setIncluirDespesas} />
      <ResumoCard score={total} faixa={faixa} unidade="score" />
      <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>Calcular &amp; Aplicar Glosa SLA</Button>
    </div>
  );
}


// ====================== Modelo Hydro / MPSA — IP 0–10 ======================
type HydroState = Record<string, Record<string, number>>; // [indCodigo][itemCodigo] = ocorrencias

function HydroIPForm({ measurement, rules, onSaved }: { measurement: MeasOpt; rules: MeasurementRules; onSaved: () => void }) {
  const [state, setState] = useState<HydroState>(() => {
    const init: HydroState = {};
    for (const ind of rules.sla.indicadores) {
      init[ind.codigo] = Object.fromEntries((ind.items ?? []).map(it => [it.codigo, 0]));
    }
    return init;
  });
  const [obs, setObs] = useState("");
  const [itemObs, setItemObs] = useState<Record<string, Record<string, string>>>({});
  const [incluirDespesas, setIncluirDespesas] = useState(false);

  const setItemObservacao = (indCod: string, itemCod: string, v: string) =>
    setItemObs(s => ({ ...s, [indCod]: { ...(s[indCod] ?? {}), [itemCod]: v } }));


  const tabela = rules.sla.pontuacao_nc ?? [{ max_pct: 0, nota: 10 }, { max_pct: 100, nota: 0 }];

  // calcula nota e contribuição por indicador
  const resultados = useMemo(() => rules.sla.indicadores.map(ind => {
    const items = ind.items ?? [];
    const total = items.length;
    let nc = 0;
    for (const it of items) {
      const v = state[ind.codigo]?.[it.codigo] ?? 0;
      const dir = it.direcao ?? "max";
      const isNc = dir === "min" ? v < it.tolerancia : v > it.tolerancia;
      if (isNc) nc += 1;
    }
    const pctNc = total > 0 ? (nc / total) * 100 : 0;
    const nota = total > 0 ? hydroNotaFromPctNc(pctNc, tabela) : 10;
    const contrib = (nota * ind.peso) / 100; // peso em %
    return { ind, total, nc, pctNc, nota, contrib };
  }), [state, rules.sla.indicadores, tabela]);

  const ip = resultados.reduce((s, r) => s + r.contrib, 0);
  const faixa = faixaParaIP(ip, rules.sla.faixas);

  const save = useMutation({
    mutationFn: async () => {
      const pct = faixa?.glosa_pct ?? 0;
      const { data: ev, error } = await supabase.from("sla_evaluations").insert({
        measurement_id: measurement.id, contract_id: measurement.contract_id, competencia: measurement.competencia,
        score_total: ip, percentual_glosa: pct, classificacao: faixa?.label ?? "N/A",
        observacoes: [obs, `Base SLA: ${incluirDespesas ? "bruto" : "bruto - despesas"}`].filter(Boolean).join(" | "),
      }).select().single();
      if (error) throw error;
      const indRows = resultados.map(r => {
        const obsItens = (r.ind.items ?? [])
          .map(it => {
            const txt = (itemObs[r.ind.codigo]?.[it.codigo] ?? "").trim();
            return txt ? `${it.codigo}: ${txt}` : null;
          })
          .filter(Boolean)
          .join(" | ");
        const base = `Itens verificados: ${r.total} · NC: ${r.nc} (${r.pctNc.toFixed(1)}%)`;
        return {
          evaluation_id: ev.id, codigo: r.ind.codigo, descricao: r.ind.descricao, peso: r.ind.peso,
          nota: r.nota, meta: r.total, realizado: r.nc,
          observacao: obsItens ? `${base} — ${obsItens}` : base,
        };
      });
      if (indRows.length) await supabase.from("sla_indicators").insert(indRows);
      const r = await applySlaToMeasurement(measurement.id, pct, incluirDespesas);
      return r;
    },
    onSuccess: (r) => { toast.success(`Glosa SLA aplicada: R$ ${r.slaGlosa.toLocaleString("pt-BR",{minimumFractionDigits:2})}`); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });


  const setOc = (indCod: string, itemCod: string, v: number) =>
    setState(s => ({ ...s, [indCod]: { ...(s[indCod] ?? {}), [itemCod]: v } }));

  return (
    <div className="space-y-4">
      <Card className="p-3 text-xs">
        <div className="font-semibold">Modelo Norauto — REF_12.03.013</div>
        <div className="text-muted-foreground">Informe o número de ocorrências observadas no período por item. Itens acima da tolerância contam como Não Conformidade (NC).</div>
      </Card>

      {rules.sla.indicadores.map((ind, idx) => {
        const r = resultados[idx];
        return (
          <Card key={ind.codigo} className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <div className="font-display text-base font-semibold">{ind.codigo} · {ind.descricao}</div>
                <div className="text-2xs text-muted-foreground">peso {ind.peso}%</div>
              </div>
              <div className="text-right text-xs">
                <div>Verificados: <b>{r.total}</b> · NC: <b className={r.nc > 0 ? "text-destructive" : ""}>{r.nc}</b> ({r.pctNc.toFixed(1)}%)</div>
                <div>Nota: <b className="text-base">{r.nota}</b> · Contribuição: <b>{r.contrib.toFixed(2)}</b></div>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="w-16 py-1">Item</th>
                  <th className="py-1">Descrição</th>
                  <th className="w-20 py-1 text-right">Meta / Tol.</th>
                  <th className="w-28 py-1 text-right">Valor apurado</th>
                  <th className="w-14 py-1 text-center">Aval.</th>
                  <th className="w-28 py-1 text-center">Acima da tolerância?</th>
                  <th className="w-64 py-1">Observações do mês</th>
                </tr>
              </thead>
              <tbody>
                {(ind.items ?? []).map(it => {
                  const v = state[ind.codigo]?.[it.codigo] ?? 0;
                  const dir = it.direcao ?? "max";
                  const isPct = it.unidade === "percentual";
                  const isNc = dir === "min" ? v < it.tolerancia : v > it.tolerancia;
                  const fmt = (x: number) => isPct ? `${(x * 100).toFixed(0)}%` : String(x);
                  return (
                    <tr key={it.codigo} className="border-b align-top">
                      <td className="py-1 font-mono">{it.codigo}</td>
                      <td className="py-1">{it.descricao}</td>
                      <td className="py-1 text-right">{fmt(it.tolerancia)}</td>
                      <td className="py-1 text-right">
                        <Input
                          type="number"
                          min="0"
                          step={isPct ? "0.01" : "1"}
                          max={isPct ? "1" : undefined}
                          value={v}
                          className="h-8 w-24 ml-auto"
                          onChange={(e) => setOc(ind.codigo, it.codigo, Number(e.target.value))}
                        />
                      </td>
                      <td className="py-1 text-center">
                        <span className={`rounded px-2 py-0.5 text-3xs font-semibold ${isNc ? "bg-destructive/15 text-destructive" : "bg-success/15 text-success"}`}>{isNc ? "NC" : "C"}</span>
                      </td>
                      <td className="py-1 text-center font-semibold">
                        <span className={isNc ? "text-destructive" : "text-success"}>{isNc ? "SIM" : "NÃO"}</span>
                      </td>
                      <td className="py-1">
                        <Textarea
                          value={itemObs[ind.codigo]?.[it.codigo] ?? ""}
                          onChange={(e) => setItemObservacao(ind.codigo, it.codigo, e.target.value)}
                          placeholder={isNc ? "Descreva a ocorrência…" : "Opcional"}
                          className="min-h-[32px] text-xs"
                          rows={1}
                        />
                      </td>
                    </tr>
                  );
                })}
                {(ind.items ?? []).length === 0 && (
                  <tr><td colSpan={7} className="py-2 text-center text-muted-foreground">Indicador sem itens — não contabiliza NC.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        );
      })}

      <div><Label>Observações</Label><Textarea value={obs} onChange={(e) => setObs(e.target.value)} /></div>

      <SlaBaseToggle incluirDespesas={incluirDespesas} setIncluirDespesas={setIncluirDespesas} />

      <ResumoCard score={ip} faixa={faixa} unidade="IP" />

      <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>Calcular &amp; Aplicar Glosa SLA</Button>
    </div>
  );
}

function SlaBaseToggle({ incluirDespesas, setIncluirDespesas }: { incluirDespesas: boolean; setIncluirDespesas: (v: boolean) => void }) {
  return (
    <Card className="flex items-start gap-3 p-3">
      <Checkbox id="sla-incl-desp" checked={incluirDespesas} onCheckedChange={(v) => setIncluirDespesas(!!v)} className="mt-0.5" />
      <div className="text-xs">
        <Label htmlFor="sla-incl-desp" className="text-sm font-medium">Incluir despesas (notinhas) na base de cálculo da glosa SLA</Label>
        <p className="mt-1 text-muted-foreground">
          Por padrão a glosa SLA é aplicada sobre <b>todas as linhas exceto despesas</b> (base = bruto − despesas). Marque para aplicar sobre o bruto total.
        </p>
      </div>
    </Card>
  );
}


function ResumoCard({ score, faixa, unidade }: { score: number; faixa: ReturnType<typeof faixaParaIP>; unidade: "IP" | "score" }) {
  return (
    <Card className="border-l-4 border-l-primary p-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="text-3xs uppercase text-muted-foreground">{unidade === "IP" ? "Índice de Performance" : "Score Total"}</div>
          <div className="font-display text-2xl font-semibold">{score.toFixed(2)}{unidade === "IP" ? " / 10" : " / 100"}</div>
        </div>
        <div>
          <div className="text-3xs uppercase text-muted-foreground">Classificação</div>
          <div className="font-display text-base font-semibold">{faixa?.label ?? "—"}</div>
        </div>
        <div>
          <div className="text-3xs uppercase text-muted-foreground">% Glosa</div>
          <div className="font-display text-2xl font-semibold text-destructive">{(faixa?.glosa_pct ?? 0).toFixed(1)}%</div>
        </div>
        {faixa?.fator !== undefined && (
          <div>
            <div className="text-3xs uppercase text-muted-foreground">Fator de correção</div>
            <div className="font-display text-2xl font-semibold">{faixa.fator.toFixed(2)}</div>
          </div>
        )}
      </div>
    </Card>
  );
}

// re-export helper to silence unused import warning (SlaIndicador exported intentionally)
export type _Ind = SlaIndicador;
