import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Database, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState, ErrorState, EmptyState } from "@/components/dados";
import { brl, dataBr, useFinanceiro } from "./dados";
import { contraparte, entreEmpresas, projecao, saldoDiario } from "@/lib/fluxo-caixa";
import {
  AVISO_FICTICIO,
  criarDemoFuracao,
  type BaseFuracao,
  type FonteFuracao,
} from "@/lib/financeiro-furacao";

const Contexto = createContext<{ fonte: FonteFuracao; escolher: (fonte: FonteFuracao) => void }>({
  fonte: "real",
  escolher: () => {},
});
export const useFonteFuracao = () => useContext(Contexto);
export function FuracaoProvider({ children }: { children: ReactNode }) {
  const [fonte, escolher] = useState<FonteFuracao>("real");
  return <Contexto.Provider value={{ fonte, escolher }}>{children}</Contexto.Provider>;
}

export function useBaseFuracao() {
  const { fonte } = useContext(Contexto);
  const f = useFinanceiro();
  const base = useMemo<BaseFuracao>(() => {
    if (fonte === "demo") return criarDemoFuracao();
    const saldo = projecao(
      saldoDiario(f.lancs, f.saldoInicial),
      f.saldoInicial,
      f.hoje,
      0,
    ).saldoHoje;
    return {
      fonte,
      referencia: f.hoje,
      saldo,
      movimentos: f.lancs
        .filter((l) => l.tipo === "entrada" || l.tipo === "saida")
        .map((l) => ({
          id: `${l.empresa}|${l.origem_id}`,
          data: l.data,
          tipo: l.tipo === "entrada" ? "entrada" : "saida",
          valor: l.valor,
          contraparte: contraparte(l.descricao) || "Não informado",
          estressavel: f.empresa !== "TODAS" || !entreEmpresas(l),
        })),
    };
  }, [fonte, f.lancs, f.saldoInicial, f.hoje, f.empresa]);
  return {
    base,
    empresa: f.empresa,
    carregando: fonte === "real" && f.carregando,
    erro: fonte === "real" ? f.erro : null,
    repetir: f.refetch,
  };
}

export function FonteFuracaoBarra() {
  const { fonte, escolher } = useContext(Contexto);
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-y py-3">
      <div role="group" aria-label="Fonte dos dados" className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={fonte === "real" ? "default" : "outline"}
          aria-pressed={fonte === "real"}
          onClick={() => escolher("real")}
        >
          <Database className="mr-2 h-4 w-4" />
          Dados reais
        </Button>
        <Button
          size="sm"
          variant={fonte === "demo" ? "default" : "outline"}
          aria-pressed={fonte === "demo"}
          onClick={() => escolher("demo")}
        >
          <FlaskConical className="mr-2 h-4 w-4" />
          Demonstração
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {fonte === "real"
          ? "Planilhas autorizadas · somente leitura"
          : "Exemplo fictício · sem vínculo com NRT ou LOG"}
      </p>
    </div>
  );
}

export function EstadoFuracao({
  dados,
  children,
}: {
  dados: ReturnType<typeof useBaseFuracao>;
  children: ReactNode;
}) {
  if (dados.carregando) return <LoadingState />;
  if (dados.erro) return <ErrorState error={dados.erro} onRetry={dados.repetir} />;
  if (dados.base.fonte === "real" && !dados.base.movimentos.length)
    return (
      <EmptyState
        texto="Sem lançamentos autorizados"
        dica="Nenhum lançamento disponível para a empresa e filial selecionadas."
      />
    );
  return (
    <>
      {children}
      <footer className="border-t py-3 text-xs text-muted-foreground">
        {dados.base.fonte === "demo"
          ? AVISO_FICTICIO
          : `Fonte: fluxo de caixa autorizado · referência ${dataBr(dados.base.referencia)} · saldo calculado ${brl(dados.base.saldo)}`}
      </footer>
    </>
  );
}

export function RessalvasFuracao({ base }: { base: BaseFuracao }) {
  return (
    <div role="note" className="flex gap-2 border-l-2 border-warning bg-warning-subtle p-3 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-attention" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">
          Projeção dos compromissos cadastrados, não uma garantia de caixa.
        </p>
        <p className="text-xs">
          {base.fonte === "demo"
            ? "Valores do anexo, distribuídos em datas fictícias para simulação. As datas não representam prazos reais de convênios."
            : "Datas passadas do fluxo indicam realizado segundo a regra existente; não comprovam inadimplência. Emissão, vencimento original e liquidação não estão separados nesta fonte."}{" "}
          Não há extrapolação de despesas ou receitas ausentes.
        </p>
      </div>
    </div>
  );
}
