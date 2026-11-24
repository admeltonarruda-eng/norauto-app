import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { diagnosticarPowerFleet, type EtapaDiag } from "@/lib/powerfleet-diagnostico.functions";

export function DiagnosticoPowerFleet() {
  const fn = useServerFn(diagnosticarPowerFleet);
  const [etapas, setEtapas] = useState<EtapaDiag[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [rodando, setRodando] = useState(false);
  const rodar = async () => {
    setRodando(true); setErro(null); setEtapas(null);
    try { setEtapas((await fn()).etapas); } catch (e) { setErro((e as Error).message); } finally { setRodando(false); }
  };
  const falha = etapas?.find((e) => !e.ok);
  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Diagnóstico da conexão Power Fleet</h3>
          <p className="text-sm text-muted-foreground">Testa as credenciais passo a passo e mostra exatamente onde a conexão para. Nenhum dado é gravado.</p>
        </div>
        <Button onClick={rodar} disabled={rodando}>{rodando ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Testando…</> : "Testar conexão"}</Button>
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      {etapas && (
        <ol className="space-y-2">
          {etapas.map((e) => (
            <li key={e.etapa} className="flex gap-2 text-sm">
              {e.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" /> : <XCircle className="h-5 w-5 shrink-0 text-destructive" />}
              <div><div className="font-medium">{e.etapa}</div><div className="text-muted-foreground">{e.detalhe}</div></div>
            </li>
          ))}
        </ol>
      )}
      {etapas && (falha
        ? <p className="text-sm font-medium text-destructive">A conexão falha na etapa “{falha.etapa}”. As credenciais são trocadas em Configurações → Secrets.</p>
        : <p className="text-sm font-medium text-success">Tudo certo: a Power Fleet está conectada.</p>)}
    </Card>
  );
}
