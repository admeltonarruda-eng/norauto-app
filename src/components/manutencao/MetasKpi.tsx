// Metas dos indicadores de manutenção: leitura (todos que veem a manutenção) e edição (gerente geral, admin ou quem aprova na manutenção).
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RotateCcw, Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { usePermissoes } from "@/hooks/use-permissoes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { METAS_PADRAO, metasDoBanco, metasParaBanco, validarMetas, type Metas, type MetasRow } from "@/lib/kpi-manutencao";

export function useMetasManutencao() {
  const q = useQuery({
    queryKey: ["manut-kpi-metas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_kpi_metas").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return { metas: metasDoBanco(data as MetasRow | null), atualizadoEm: (data?.updated_at as string | undefined) ?? null };
    },
  });
  return { metas: q.data?.metas ?? METAS_PADRAO, atualizadoEm: q.data?.atualizadoEm ?? null, isLoading: q.isLoading, error: q.error };
}

export function useHistoricoMetas(enabled: boolean) {
  return useQuery({
    queryKey: ["manut-kpi-metas", "historico"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_kpi_metas_historico").select("id,antes,depois,alterado_em").order("alterado_em", { ascending: false }).limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });
}

type CampoPct = "disponibilidade" | "preventiva" | "planoPreventivo" | "pontualidade" | "reincidenciaMax";
type CampoInt = "backlogDias" | "backlogMax" | "reincidenciaDias";
const CAMPOS_PCT: { k: CampoPct; label: string; ajuda: string }[] = [
  { k: "disponibilidade", label: "Disponibilidade da frota (mínimo)", ajuda: "% do tempo com os veículos rodando" },
  { k: "preventiva", label: "Preventivas no total (mínimo)", ajuda: "% de preventivas entre todas as manutenções" },
  { k: "planoPreventivo", label: "Cumprimento do plano preventivo (mínimo)", ajuda: "% dos planos em dia" },
  { k: "pontualidade", label: "Pontualidade do agendamento (mínimo)", ajuda: "% que entrou na oficina até a data marcada" },
  { k: "reincidenciaMax", label: "Reincidência de corretiva (máximo)", ajuda: "% de corretivas repetidas no mesmo veículo" },
];
const CAMPOS_INT: { k: CampoInt; label: string; ajuda: string; sufixo: string }[] = [
  { k: "backlogDias", label: "Pendência antiga a partir de", ajuda: "dias em aberto para contar como pendência antiga", sufixo: "dias" },
  { k: "backlogMax", label: "Pendências antigas toleradas (máximo)", ajuda: "quantas podem passar do prazo acima", sufixo: "pend." },
  { k: "reincidenciaDias", label: "Janela da reincidência", ajuda: "corretiva repetida dentro desse prazo conta como reincidência", sufixo: "dias" },
];

const paraTexto = (m: Metas) => Object.fromEntries([
  ...CAMPOS_PCT.map((c) => [c.k, String(Math.round(m[c.k] * 1000) / 10).replace(".", ",")]),
  ...CAMPOS_INT.map((c) => [c.k, String(m[c.k])]),
]) as Record<CampoPct | CampoInt, string>;
const deTexto = (t: Record<CampoPct | CampoInt, string>): Metas => {
  const n = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
  const m = { ...METAS_PADRAO };
  for (const c of CAMPOS_PCT) m[c.k] = Math.round(n(t[c.k]) * 10) / 1000;
  for (const c of CAMPOS_INT) m[c.k] = n(t[c.k]);
  return m;
};

export function BotaoMetas({ metas, atualizadoEm }: { metas: Metas; atualizadoEm: string | null }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setAberto(true)}><Target className="mr-1.5 h-4 w-4" />Metas</Button>
      {aberto && <MetasDialog metas={metas} atualizadoEm={atualizadoEm} onClose={() => setAberto(false)} />}
    </>
  );
}

function MetasDialog({ metas, atualizadoEm, onClose }: { metas: Metas; atualizadoEm: string | null; onClose: () => void }) {
  const { roles } = useAuth();
  const { pode, ready } = usePermissoes();
  const podeEditar = roles.includes("gerente_geral") || (ready && pode("manutencao", "aprovar"));
  const [txt, setTxt] = useState(() => paraTexto(metas));
  useEffect(() => setTxt(paraTexto(metas)), [metas]);
  const novas = deTexto(txt);
  const erros = validarMetas(novas);
  const qc = useQueryClient();
  const hist = useHistoricoMetas(true);
  const salvar = useMutation({
    mutationFn: async (m: Metas) => {
      const { data, error } = await supabase.from("manut_kpi_metas").update(metasParaBanco(m)).eq("id", 1).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Você não tem permissão para alterar as metas.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["manut-kpi-metas"] }); toast.success("Metas atualizadas"); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Metas dos indicadores de manutenção</DialogTitle>
          <DialogDescription>
            Valem para todo o painel e para o Excel.{atualizadoEm ? ` Última alteração: ${new Date(atualizadoEm).toLocaleString("pt-BR")}.` : ""}
            {!podeEditar && " Somente gerente geral, administrador ou quem aprova na manutenção pode alterar."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {CAMPOS_PCT.map((c) => (
            <Campo key={c.k} id={c.k} label={c.label} ajuda={c.ajuda} sufixo="%" valor={txt[c.k]} disabled={!podeEditar}
              padrao={`${METAS_PADRAO[c.k] * 100}%`} onChange={(v) => setTxt((t) => ({ ...t, [c.k]: v }))} />
          ))}
          {CAMPOS_INT.map((c) => (
            <Campo key={c.k} id={c.k} label={c.label} ajuda={c.ajuda} sufixo={c.sufixo} valor={txt[c.k]} disabled={!podeEditar}
              padrao={`${METAS_PADRAO[c.k]} ${c.sufixo}`} onChange={(v) => setTxt((t) => ({ ...t, [c.k]: v }))} />
          ))}
        </div>
        {podeEditar && erros.length > 0 && <ul className="list-disc pl-5 text-xs text-destructive">{erros.map((e) => <li key={e}>{e}</li>)}</ul>}
        {!!hist.data?.length && (
          <div className="rounded-md border p-2 text-xs">
            <div className="mb-1 font-medium">Alterações recentes</div>
            <ul className="space-y-0.5 text-muted-foreground">
              {hist.data.map((h) => <li key={h.id}>{new Date(h.alterado_em).toLocaleString("pt-BR")} — {resumoMudanca(h.antes as Partial<MetasRow> | null, h.depois as Partial<MetasRow>)}</li>)}
            </ul>
          </div>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          {podeEditar ? <Button variant="ghost" size="sm" onClick={() => setTxt(paraTexto(METAS_PADRAO))}><RotateCcw className="mr-1.5 h-4 w-4" />Restaurar padrão</Button> : <span />}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>{podeEditar ? "Cancelar" : "Fechar"}</Button>
            {podeEditar && <Button disabled={erros.length > 0 || salvar.isPending} onClick={() => salvar.mutate(novas)}>{salvar.isPending ? "Salvando…" : "Salvar metas"}</Button>}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Campo({ id, label, ajuda, sufixo, valor, disabled, padrao, onChange }: { id: string; label: string; ajuda: string; sufixo: string; valor: string; disabled: boolean; padrao: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`meta-${id}`} className="text-xs">{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={`meta-${id}`} inputMode="decimal" value={valor} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="h-9" />
        <span className="w-10 text-xs text-muted-foreground">{sufixo}</span>
      </div>
      <p className="text-[11px] text-muted-foreground">{ajuda} · padrão {padrao}</p>
    </div>
  );
}

const ROTULO: Record<string, [string, boolean]> = {
  disponibilidade: ["Disponibilidade", true], preventiva: ["Preventivas", true], plano_preventivo: ["Plano preventivo", true], pontualidade: ["Pontualidade", true],
  reincidencia_max: ["Reincidência máx.", true], backlog_dias: ["Pendência antiga (dias)", false], backlog_max: ["Pendências toleradas", false], reincidencia_dias: ["Janela reincidência (dias)", false],
};
function resumoMudanca(antes: Partial<MetasRow> | null, depois: Partial<MetasRow>) {
  const f = (v: unknown, p: boolean) => (p ? `${(Number(v) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : String(v));
  const mud = Object.entries(ROTULO).filter(([k]) => String((antes as Record<string, unknown> | null)?.[k]) !== String((depois as Record<string, unknown>)[k]))
    .map(([k, [r, p]]) => `${r}: ${f((antes as Record<string, unknown> | null)?.[k], p)} → ${f((depois as Record<string, unknown>)[k], p)}`);
  return mud.length ? mud.join("; ") : "sem mudança de valores";
}
