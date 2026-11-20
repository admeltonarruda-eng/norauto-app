import { useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { NativeSelect } from "@/components/ui/native-select";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CONTA_POR_CODIGO, PLANO_CONTAS } from "@/lib/fluxo-caixa-plano";
import { FONTE_LABEL, type Classificacao, type Lanc } from "@/lib/fluxo-caixa";
import { brl, dataBr } from "./dados";

const grupos = PLANO_CONTAS.filter((c) => c.nivel === 2);
// Conta analítica = não tem subcontas (algumas param no 3º nível).
const folhas = PLANO_CONTAS.filter((c) => c.nivel >= 3 && !PLANO_CONTAS.some((o) => o.codigo.startsWith(`${c.codigo}.`)));
/** Lista de contas analíticas (último nível) agrupadas por grupo — o navegador permite buscar digitando. */
export function ContaSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
      <option value="">Escolha a conta…</option>
      {grupos.map((g) => (
        <optgroup key={g.codigo} label={`${g.codigo} ${g.nome}`}>
          {folhas.filter((c) => c.codigo.startsWith(`${g.codigo}.`)).map((c) => (
            <option key={c.codigo} value={c.codigo}>{c.codigo} — {c.nome}</option>
          ))}
        </optgroup>
      ))}
    </NativeSelect>
  );
}
export const nomeConta = (c: string | null) => (c ? `${c} — ${CONTA_POR_CODIGO.get(c)?.nome ?? "?"}` : "Sem conta");

const invalidar = (qc: ReturnType<typeof useQueryClient>) => { qc.invalidateQueries({ queryKey: ["fin-mapa"] }); qc.invalidateQueries({ queryKey: ["fin-overrides"] }); };

export async function confirmarFinalidade(finalidade_norm: string, tipo: "entrada" | "saida", conta: string) {
  const { error } = await supabase.from("fin_finalidade_mapa").upsert({ finalidade_norm, tipo, conta_codigo: conta, situacao: "confirmada" }, { onConflict: "finalidade_norm,tipo" });
  if (error) throw error;
}

type DialogProps = { lanc: Lanc | null; atual: Classificacao | null; onClose: () => void; podeEditar: boolean };
/** Remonta a cada lançamento para a conta escolhida antes não vazar para o próximo. */
export function ReclassificarDialog(props: DialogProps) {
  if (!props.lanc || !props.atual) return null;
  return <ReclassificarConteudo key={`${props.lanc.empresa}|${props.lanc.origem_id}`} {...props} />;
}

function ReclassificarConteudo({ lanc, atual, onClose, podeEditar }: DialogProps) {
  const qc = useQueryClient();
  const [conta, setConta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  if (!lanc || !atual) return null;
  const escolhida = conta || atual.conta || "";
  const salvar = async (escopo: "finalidade" | "lancamento") => {
    if (!escolhida) { toast.error("Escolha a conta."); return; }
    setSalvando(true);
    try {
      if (escopo === "finalidade") await confirmarFinalidade(lanc.finalidade_norm, lanc.tipo, escolhida);
      else {
        const { error } = await supabase.from("fin_lancamento_classificacao").upsert({ empresa: lanc.empresa, origem_id: lanc.origem_id, conta_codigo: escolhida, motivo: motivo || null }, { onConflict: "empresa,origem_id" });
        if (error) throw error;
      }
      toast.success(escopo === "finalidade" ? `Todos os lançamentos "${lanc.finalidade_norm}" seguem esta conta.` : "Lançamento reclassificado.");
      invalidar(qc); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const desfazer = async () => {
    setSalvando(true);
    const { error } = await supabase.from("fin_lancamento_classificacao").delete().eq("empresa", lanc.empresa).eq("origem_id", lanc.origem_id);
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Ajuste desfeito; o lançamento volta a seguir a finalidade.");
    invalidar(qc); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-w-lg">
        <DialogHeader><DialogTitle>Classificar lançamento</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="rounded-md border bg-muted/40 p-2">
            <p className="font-medium">{lanc.descricao ?? "(sem descrição)"}</p>
            <p className="text-xs text-muted-foreground">{lanc.empresa} · {dataBr(lanc.data)} · {lanc.tipo === "entrada" ? "Entrada" : "Saída"} {brl(lanc.valor)} · finalidade na planilha: {lanc.finalidade ?? "—"}</p>
          </div>
          <div><p className="text-xs text-muted-foreground">Hoje</p><p>{nomeConta(atual.conta)} <Badge variant="secondary" className="ml-1">{FONTE_LABEL[atual.fonte]}</Badge></p><p className="text-xs text-muted-foreground">{atual.motivo}</p></div>
          {podeEditar && (
            <>
              <div className="space-y-1"><Label htmlFor="conta">Conta</Label><ContaSelect id="conta" value={escolhida} onChange={setConta} /></div>
              <div className="space-y-1"><Label htmlFor="motivo">Motivo (só para este lançamento)</Label><Input id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: na verdade é distribuição de lucro" /></div>
            </>
          )}
        </div>
        {podeEditar && (
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            {atual.fonte === "lancamento" ? <Button variant="ghost" onClick={desfazer} disabled={salvando}>Desfazer ajuste</Button> : <span />}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => salvar("lancamento")} disabled={salvando}>Só este lançamento</Button>
              {lanc.finalidade_norm && <Button onClick={() => salvar("finalidade")} disabled={salvando}>Toda a finalidade "{lanc.finalidade_norm.slice(0, 24)}"</Button>}
            </div>
          </DialogFooter>
        )}
      </PainelLateralContent>
    </Dialog>
  );
}
