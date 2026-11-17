import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { sincronizarFluxoCaixaAgora } from "@/lib/fluxo-caixa.functions";
import { usePermissoes } from "@/hooks/use-permissoes";
import { FIN_KEYS, useFinanceiro } from "./dados";

const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Situação da leitura das planilhas do SharePoint e botão "Ler planilhas agora". */
export function SyncPlanilhas() {
  const qc = useQueryClient();
  const sync = useServerFn(sincronizarFluxoCaixaAgora);
  const { pode } = usePermissoes();
  const { execs, empresas } = useFinanceiro();
  const [rodando, setRodando] = useState(false);
  const rodar = async () => {
    setRodando(true);
    try {
      const rs = await sync({ data: {} });
      for (const r of rs) {
        if (r.status === "erro") toast.error(`${r.empresa}: ${r.erro ?? "falha na leitura"}`);
        else if (r.status === "ignorado") toast.info(r.erro ?? "Leitura já em andamento.");
        else toast.success(`${r.empresa}: ${r.lancamentos} lançamentos (${r.inseridos} novos, ${r.atualizados} alterados, ${r.removidos} removidos).`);
      }
      FIN_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha na leitura."); }
    finally { setRodando(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card px-3 py-2 text-xs">
      {empresas.map((e) => {
        const ult = execs.find((x) => x.empresa === e.codigo);
        return (
          <span key={e.codigo} className="flex items-center gap-1.5" title={e.arquivo}>
            <strong>{e.codigo}</strong> lida em {quando(ult?.concluido_em ?? ult?.iniciado_em ?? null)}
            {ult && <Badge variant={ult.status === "erro" ? "destructive" : "secondary"} className="text-[10px]">{ult.status === "ok" ? `${ult.lancamentos} lançamentos` : ult.status === "erro" ? "erro" : ult.status}</Badge>}
            {ult?.status === "erro" && ult.erro && <span className="text-destructive">{ult.erro}</span>}
          </span>
        );
      })}
      <span className="text-muted-foreground">Planilhas do SharePoint · leitura automática a cada hora · nunca são alteradas</span>
      {pode("financeiro", "editar") && (
        <Button size="sm" variant="outline" className="ml-auto h-7" onClick={rodar} disabled={rodando}>
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${rodando ? "animate-spin" : ""}`} />{rodando ? "Lendo…" : "Ler planilhas agora"}
        </Button>
      )}
    </div>
  );
}
