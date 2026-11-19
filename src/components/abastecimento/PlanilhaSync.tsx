import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { sincronizarPlanilhaAgora } from "@/lib/abastecimento-sharepoint.functions";
import { SemVeiculoDialog } from "@/components/abastecimento/SemVeiculo";

const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const ROTULO: Record<string, string> = { ok: "Concluída", erro: "Erro", rodando: "Em andamento", ignorado: "Ignorada" };

/** Vínculo automático com a aba BASE_ABASTECIMENTO da planilha do SharePoint (somente leitura). */
export function PlanilhaSync() {
  const qc = useQueryClient();
  const sync = useServerFn(sincronizarPlanilhaAgora);
  const [rodando, setRodando] = useState(false);
  const [verDetalhe, setVerDetalhe] = useState(false);
  const [semVeiculo, setSemVeiculo] = useState(false);
  const execs = useQuery({
    queryKey: ["abast-sync-execucoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("abastecimento_sync_execucoes").select("*").order("iniciado_em", { ascending: false }).limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });
  const ult = execs.data?.[0];
  const ultOk = execs.data?.find((e) => e.status === "ok" || e.status === "parcial");
  const rodar = async () => {
    setRodando(true);
    try {
      const r = await sync();
      if (r.status === "erro") toast.error(r.erro ?? "Falha na sincronização.");
      else if (r.status === "ignorado") toast.info(r.erro ?? "Sincronização já em andamento.");
      else toast.success(`Planilha sincronizada: ${r.inseridos} novo(s), ${r.atualizados} atualizado(s).`);
      qc.invalidateQueries({ queryKey: ["abast-sync-execucoes"] });
      qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha na sincronização."); }
    finally { setRodando(false); }
  };
  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold">Planilha do SharePoint — abas BASE_ABASTECIMENTO e BASE_ABASTECIMENTO EXPORTAÇÃO</div>
          <p className="text-xs text-muted-foreground">controle_combustivel_periodo_revisado.xlsx · atualização automática a cada hora · a planilha só é lida, nunca alterada. Da aba EXPORTAÇÃO só entra o que ainda não existe no sistema (mesma placa, dia, litros e valor = mesmo abastecimento).</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setVerDetalhe((v) => !v)}>{verDetalhe ? "Ocultar histórico" : "Histórico"}</Button>
          <Button size="sm" onClick={rodar} disabled={rodando}><RefreshCw className={`mr-1 h-4 w-4 ${rodando ? "animate-spin" : ""}`} />{rodando ? "Sincronizando…" : "Sincronizar agora"}</Button>
        </div>
      </div>
      {!ult ? <p className="text-sm text-muted-foreground">Ainda não sincronizada.</p> : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span>Última: {quando(ult.concluido_em ?? ult.iniciado_em)} <Badge variant={ult.status === "erro" ? "destructive" : "secondary"}>{ROTULO[ult.status] ?? ult.status}</Badge></span>
          {ultOk && <span className="text-muted-foreground">{ultOk.linhas_lidas} linhas lidas · {ultOk.inseridos} novos · {ultOk.atualizados} atualizados · {ultOk.ignorados} ignorados · </span>}
          {ultOk && ultOk.aba_extra_lidas > 0 && <span className="text-muted-foreground">Aba EXPORTAÇÃO: {ultOk.aba_extra_lidas} linhas lidas, {ultOk.aba_extra_ignoradas} já lançadas (não duplicadas) · </span>}
          {ultOk && <button className="text-primary underline" onClick={() => setSemVeiculo(true)}>{ultOk.sem_veiculo} sem veículo cadastrado — ver e corrigir</button>}
          {ult.status === "erro" && ult.erro && <span className="text-destructive">{ult.erro}</span>}
        </div>
      )}
      {verDetalhe && (execs.data?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Como</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Lidas</TableHead><TableHead className="text-right">Novos</TableHead><TableHead className="text-right">Atualizados</TableHead><TableHead className="text-right">Ignorados</TableHead><TableHead className="text-right">Fora da planilha</TableHead><TableHead className="text-right">Aba EXPORTAÇÃO (lidas / já lançadas)</TableHead></TableRow></TableHeader>
            <TableBody>{execs.data!.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="text-xs">{quando(e.iniciado_em)}</TableCell>
                <TableCell className="text-xs">{e.gatilho === "manual" ? "Manual" : "Automática"}</TableCell>
                <TableCell className="text-xs">{ROTULO[e.status] ?? e.status}{e.erro ? ` — ${e.erro}` : ""}</TableCell>
                <TableCell className="text-right text-xs">{e.linhas_lidas}</TableCell>
                <TableCell className="text-right text-xs">{e.inseridos}</TableCell>
                <TableCell className="text-right text-xs">{e.atualizados}</TableCell>
                <TableCell className="text-right text-xs">{e.ignorados}</TableCell>
                <TableCell className="text-right text-xs">{e.fora_da_planilha}</TableCell>
                <TableCell className="text-right text-xs">{e.aba_extra_lidas} / {e.aba_extra_ignoradas}</TableCell>
              </TableRow>))}</TableBody>
          </Table>
          {Array.isArray(ultOk?.amostra_ignorados) && (ultOk!.amostra_ignorados as { linha: number; motivo: string }[]).length > 0 && (
            <p className="text-xs text-muted-foreground">Linhas ignoradas na última sincronização: {(ultOk!.amostra_ignorados as { linha: number; motivo: string }[]).slice(0, 15).map((x) => `linha ${x.linha} (${x.motivo})`).join("; ")}.</p>
          )}
          <p className="text-xs text-muted-foreground">"Fora da planilha" = lançamentos importados antes que não estão mais na aba; eles não são apagados automaticamente.</p>
        </div>
      )}
      <SemVeiculoDialog aberto={semVeiculo} onClose={() => setSemVeiculo(false)} />
    </Card>
  );
}
