import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { brl, dataBr } from "./dados";
import { fluxoFicticio } from "./fluxo-ficticio";

export function FluxoFicticio() {
  const etapas = useMemo(fluxoFicticio, []);
  const [indice, setIndice] = useState(0);
  const [historico, setHistorico] = useState<{ indice: number; hora: string }[]>([]);
  const etapa = etapas[indice];
  if (!etapa) return null;
  const encerrado = historico.length === etapas.length;
  function avancar() {
    if (encerrado) return;
    setHistorico((lista) => [...lista, { indice, hora: new Date().toISOString() }]);
    setIndice((atual) => Math.min(atual + 1, etapas.length - 1));
  }
  return (
    <section aria-label="Fluxo fictício do Modo Furacão" className="min-w-0 space-y-4 border-y py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base">Exercício de crise · carteira fictícia independente</h3>
          <p className="text-sm text-muted-foreground">Referência 01/11/2026 · 13 semanas · não representa NRT, LOG ou a carteira da planilha.</p>
        </div>
        <Button variant="ghost" onClick={() => { setIndice(0); setHistorico([]); }} aria-label="Reiniciar fluxo fictício">
          <RotateCcw className="mr-2 h-4 w-4" />Reiniciar
        </Button>
      </div>
      <ol className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
        {etapas.map((item, i) => <li key={item.titulo} aria-current={!encerrado && i === indice ? "step" : undefined} className={`min-w-0 border-b-2 py-2 text-sm ${i === indice ? "border-primary font-semibold text-primary" : "border-border text-muted-foreground"}`}>
          <span className="flex items-center gap-1.5">{historico.some((h) => h.indice === i) ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> : <span>{i + 1}.</span>}{item.titulo}</span>
        </li>)}
      </ol>
      <div aria-live="polite" className="space-y-3">
        <h4 className="font-semibold">{encerrado ? "Exercício concluído" : `Etapa ${indice + 1}: ${etapa.titulo}`}</h4>
        <p className="text-sm">{etapa.premissas}</p>
        <dl className="grid min-w-0 gap-3 sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">Menor saldo projetado</dt><dd className={`break-words text-lg font-semibold ${etapa.resultado.menorSaldo < 0 ? "text-destructive" : "text-success"}`}>{brl(etapa.resultado.menorSaldo)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Saldo ao final das 13 semanas</dt><dd className="break-words text-lg font-semibold">{brl(etapa.resultado.saldoFinal)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Primeira ruptura</dt><dd className="text-lg font-semibold">{etapa.resultado.ruptura ? dataBr(etapa.resultado.ruptura) : "Sem ruptura"}</dd></div>
        </dl>
        <p className="text-sm text-muted-foreground">{etapa.conclusao}</p>
        {indice >= 2 && <p className="text-sm">Melhora no menor saldo frente ao choque: <strong>{brl(etapa.resultado.menorSaldo - (etapas[1]?.resultado.menorSaldo ?? 0))}</strong>.</p>}
      </div>
      {!encerrado && <Button onClick={avancar} className="max-w-full whitespace-normal"><ArrowRight className="mr-2 h-4 w-4 shrink-0" />{["Confirmar diagnóstico fictício", "Aplicar mitigação fictícia", "Conferir resultado fictício", "Encerrar exercício"][indice]}</Button>}
      {historico.length > 0 && <div className="space-y-2 border-t pt-3">
        <h4 className="text-sm font-semibold">Histórico demonstrativo · temporário</h4>
        <ol className="space-y-2 text-sm">{historico.map((registro) => {
          const item = etapas[registro.indice];
          return item ? <li key={registro.indice} className="break-words"><strong>{item.titulo}</strong> · {item.responsavel} · {new Date(registro.hora).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília) · menor saldo {brl(item.resultado.menorSaldo)}</li> : null;
        })}</ol>
      </div>}
      <p className="text-xs text-muted-foreground">Simulação fictícia, sem gravação ou envio. Etapas e histórico são descartados ao sair, trocar para dados reais ou recarregar.</p>
    </section>
  );
}