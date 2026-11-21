import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { resolverConfig, validarPerguntas, type ConfigSatisfacao as Cfg } from "@/lib/satisfacao-cliente";

type Row = { id: string; contract_id: string | null; perguntas: unknown; intervalo_dias: number; nota_critica: number; nps_critico: number; lembrete_ativo: boolean; lembrete_intervalo_dias: number; lembrete_max: number };
export const CHAVE_CFG_SAT = ["satisfacao-config"];

/** Perguntas, frequência, critério crítico e lembretes — padrão ou por contrato (admin e gerente geral). */
export function ConfigSatisfacao({ contratos }: { contratos: [string, string][] }) {
  const { user, isAnyRole } = useAuth();
  const pode = isAnyRole(["admin", "gerente_geral"]);
  const qc = useQueryClient();
  const [alvo, setAlvo] = useState(""), [f, setF] = useState<Cfg | null>(null);
  const q = useQuery({ queryKey: CHAVE_CFG_SAT, queryFn: async () => { const { data, error } = await supabase.from("manut_satisfacao_config").select("*"); if (error) throw error; return data as Row[]; } });
  const padrao = q.data?.find((r) => !r.contract_id), atual = q.data?.find((r) => (alvo ? r.contract_id === alvo : !r.contract_id));
  useEffect(() => { if (q.data) setF(resolverConfig(padrao, alvo ? atual : undefined)); }, [q.data, alvo]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = useMutation({
    mutationFn: async () => {
      if (!f) return;
      const e = validarPerguntas(f.perguntas); if (e) throw new Error(e);
      const row = { contract_id: alvo || null, perguntas: f.perguntas, intervalo_dias: f.intervaloDias, nota_critica: f.notaCritica, nps_critico: f.npsCritico,
        lembrete_ativo: f.lembreteAtivo, lembrete_intervalo_dias: f.lembreteIntervaloDias, lembrete_max: f.lembreteMax, updated_by: user?.id, updated_at: new Date().toISOString() };
      const { error } = atual ? await supabase.from("manut_satisfacao_config").update(row as never).eq("id", atual.id) : await supabase.from("manut_satisfacao_config").insert(row as never);
      if (error) throw new Error("Não foi possível salvar. Confira os limites dos campos.");
    },
    onSuccess: () => { toast.success("Configuração salva."); void qc.invalidateQueries({ queryKey: CHAVE_CFG_SAT }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const voltarPadrao = useMutation({
    mutationFn: async () => { if (!atual || !alvo) return; const { error } = await supabase.from("manut_satisfacao_config").delete().eq("id", atual.id); if (error) throw error; },
    onSuccess: () => { toast.success("O contrato voltou a usar a configuração padrão."); void qc.invalidateQueries({ queryKey: CHAVE_CFG_SAT }); },
  });
  if (!f) return null;
  const num = (k: keyof Cfg, min: number, max: number, label: string, ajuda?: string) => (
    <div><Label htmlFor={`cfg-${k}`}>{label}</Label><Input id={`cfg-${k}`} type="number" min={min} max={max} disabled={!pode} value={f[k] as number}
      onChange={(e) => setF({ ...f, [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })} />{ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}</div>);
  const setP = (i: number, p: Partial<Cfg["perguntas"][number]>) => setF({ ...f, perguntas: f.perguntas.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end gap-3"><b className="text-sm">Configurações da avaliação</b>
        <div className="min-w-48"><Label htmlFor="cfg-alvo">Aplicar a</Label><NativeSelect id="cfg-alvo" value={alvo} onChange={(e) => setAlvo(e.target.value)}>
          <option value="">Padrão (todos os contratos)</option>{contratos.map(([id, n]) => <option key={id} value={id}>{n}{q.data?.some((r) => r.contract_id === id) ? " · personalizado" : ""}</option>)}</NativeSelect></div>
        {!pode && <span className="text-xs text-muted-foreground">Somente admin e gerente geral alteram.</span>}</div>
      {alvo && !atual && <p className="text-xs text-muted-foreground">Este contrato usa o padrão. Ao salvar, passa a ter configuração própria.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {num("intervaloDias", 7, 365, "Frequência da avaliação (dias)", "Cada e-mail avalia no máximo uma vez neste intervalo.")}
        {num("notaCritica", 1, 4, "Nota crítica (1 a 5)", "Nota igual ou menor marca a avaliação como crítica.")}
        {num("npsCritico", 0, 9, "Recomendação crítica (0 a 10)", "Recomendação igual ou menor é crítica.")}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <label className="flex items-center gap-2 text-sm"><Checkbox disabled={!pode} checked={f.lembreteAtivo} onCheckedChange={(v) => setF({ ...f, lembreteAtivo: !!v })} />Enviar lembretes a quem não respondeu</label>
        {num("lembreteIntervaloDias", 3, 60, "Intervalo entre lembretes (dias)")}
        {num("lembreteMax", 0, 5, "Máximo de lembretes por ciclo", "Conta desde a última resposta do e-mail.")}
      </div>
      <div className="space-y-2"><b className="text-sm">Perguntas ({f.perguntas.filter((p) => p.ativa !== false).length} ativas, mínimo 10)</b>
        {f.perguntas.map((p, i) => (
          <div key={p.id} className="grid gap-2 border-t pt-2 sm:grid-cols-[auto_10rem_1fr] sm:items-center">
            <Checkbox aria-label="Pergunta ativa" disabled={!pode} checked={p.ativa !== false} onCheckedChange={(v) => setP(i, { ativa: !!v })} />
            <Input aria-label="Grupo" disabled={!pode} value={p.dimensao} maxLength={40} onChange={(e) => setP(i, { dimensao: e.target.value })} />
            <Input aria-label="Pergunta" disabled={!pode} value={p.texto} maxLength={200} onChange={(e) => setP(i, { texto: e.target.value })} />
          </div>))}
        {pode && <Button size="sm" variant="outline" onClick={() => setF({ ...f, perguntas: [...f.perguntas, { id: `p_${crypto.randomUUID().slice(0, 8)}`, dimensao: "Geral", texto: "", ativa: true }] })}><Plus className="mr-1 h-4 w-4" />Incluir pergunta</Button>}
        <p className="text-xs text-muted-foreground">Para retirar uma pergunta, desmarque-a: as respostas antigas continuam valendo nos indicadores.</p>
      </div>
      {pode && <div className="flex flex-wrap gap-2"><Button disabled={salvar.isPending} onClick={() => salvar.mutate()}>Salvar configuração</Button>
        {alvo && atual && <Button variant="ghost" disabled={voltarPadrao.isPending} onClick={() => voltarPadrao.mutate()}>Voltar ao padrão</Button>}</div>}
    </Card>
  );
}
