import { useState } from "react";
import { Status } from "@/components/dados/StatusPill";
import { CalendarClock, ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SITUACAO_LABEL, agendamentoLabel, fmtData, fmtKm, textoNorauto, type LinhaPlanoVeiculo, type ProximaDaOs, type SituacaoPlano } from "@/lib/manutencao";

const CLS: Record<SituacaoPlano, string> = {
  vencido: "bg-destructive text-destructive-foreground",
  proximo: "bg-warning text-warning-foreground",
  em_dia: "bg-success text-success-foreground",
  concluido: "bg-muted text-muted-foreground",
};

/**
 * Bloco da O.S. logo acima das assinaturas: plano de manutenção do veículo (contando esta O.S.)
 * e a próxima preventiva com os mesmos itens desta O.S. Só exibe — usado na tela, na impressão e no link de assinatura.
 */
export function ProximaPreventivaOs({ linhas, proxima, numeroOs }: { linhas: LinhaPlanoVeiculo[]; proxima: ProximaDaOs | null; numeroOs: number }) {
  const [completo, setCompleto] = useState(false);
  if (!proxima) return null;
  const desta = linhas.filter((l) => l.nestaOs);
  const outros = linhas.filter((l) => !l.nestaOs);
  const alerta = outros.filter((l) => l.situacao === "vencido" || l.situacao === "proximo").length;
  const vis = completo ? linhas : desta;
  const grupos = new Map<string, ProximaDaOs["itens"]>();
  for (const i of proxima.itens) { const k = i.plano_codigo ?? ""; grupos.set(k, [...(grupos.get(k) ?? []), i]); }
  return (
    <section className="space-y-3 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold"><CalendarClock className="h-4 w-4 text-primary" />Plano de manutenção do veículo e próxima preventiva</h3>
        <Badge variant={proxima.situacao === "agendada" ? "default" : "outline"}>
          {proxima.situacao === "agendada" ? "Agendada no sistema" : "Previsão — agenda ao concluir a O.S."}
        </Badge>
      </div>

      {vis.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-muted-foreground">
              <th className="py-1 pr-2">Plano</th><th className="pr-2">Intervalo</th><th className="pr-2">Próxima por km</th><th className="pr-2">Próxima por data</th><th>Situação</th>
            </tr></thead>
            <tbody>{vis.map((l) => (
              <tr key={l.codigo} className={cn("border-b last:border-0", l.nestaOs && "font-medium")}>
                <td className="py-1 pr-2"><b>{l.codigo}</b> {l.nome}{l.nestaOs && <span className="ml-1 text-primary">(nesta O.S.)</span>}</td>
                <td className="pr-2">{l.intervalo}</td>
                <td className="pr-2">{fmtKm(l.proximoKm)}</td>
                <td className="pr-2">{fmtData(l.proximaData)}</td>
                <td><Status dominio="plano_manutencao" valor={l.situacao} /></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      {outros.length > 0 && (
        <button type="button" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline print:hidden" onClick={() => setCompleto(!completo)}>
          {completo ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {completo ? "Mostrar só os planos desta O.S." : `Ver plano completo do veículo (+${outros.length} planos${alerta ? `, ${alerta} vencido(s) ou próximo(s)` : ""})`}
        </button>
      )}

      <div>
        <p className="font-semibold">Próxima preventiva</p>
        {proxima.agendamentos.length ? (
          <ul className="space-y-0.5">{proxima.agendamentos.map((a) => <li key={a.codigo}><b>{a.codigo}</b> {textoNorauto(a.nome)} — {agendamentoLabel(a)}</li>)}</ul>
        ) : <p className="text-muted-foreground">Os planos desta O.S. não se repetem (execução única).</p>}
        <p className="text-xs text-muted-foreground">Vale o que ocorrer primeiro: quilometragem ou data.</p>
      </div>

      {proxima.itens.length > 0 && (
        <div>
          <p className="font-semibold">Itens da próxima preventiva — os mesmos da O.S. nº {numeroOs} ({proxima.itens.length})</p>
          <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
            {[...grupos.entries()].map(([k, its]) => (
              <div key={k || "extra"} className="mb-1">
                <div className="text-xs font-bold uppercase text-primary">{k || "Itens adicionais"}</div>
                <ul>{its.map((i, idx) => <li key={idx} className="flex gap-2 text-xs"><span className="w-8 shrink-0 text-muted-foreground">{i.codigo}</span><span>{textoNorauto(i.descricao)}</span></li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      )}
      {proxima.situacao === "prevista" && proxima.agendamentos.length > 0 && (
        <p className="text-xs text-muted-foreground">Ao concluir a O.S., a próxima preventiva fica agendada no sistema com o hodômetro final e estes mesmos itens.</p>
      )}
    </section>
  );
}
