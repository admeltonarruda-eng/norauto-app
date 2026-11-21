import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { basePrecoNaData, divergenciasPreco, precoEsperado, type Decisao } from "@/lib/contrato-documentos";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** Só avisa: compara o preço lançado com o QQP e mostra a versão aprovada vigente no fim do período. Não altera valores. */
export function PrecoBaseAviso({ measurementId, contractId, competencia, dataRef }: { measurementId: string; contractId: string; competencia: string; dataRef: string }) {
  const { data } = useQuery({
    queryKey: ["preco-base-aviso", measurementId],
    queryFn: async () => {
      const [docs, decs, itens] = await Promise.all([
        supabase.from("contrato_documentos").select("id,tipo,aditivo_numero,versao,titulo").eq("contract_id", contractId),
        supabase.from("contrato_documento_decisoes").select("documento_id,status,vigencia_inicio,decidido_em").eq("contract_id", contractId),
        supabase.from("measurement_items").select("quantidade,valor,qqp_items(linha,descricao,preco_unitario,preco_unitario_aditivo,vigencia_competencia)").eq("measurement_id", measurementId),
      ]);
      const base = basePrecoNaData(docs.data ?? [], (decs.data ?? []) as Decisao[], dataRef);
      const lista = (itens.data ?? []).filter((i: any) => i.qqp_items).map((i: any) => ({
        quantidade: i.quantidade, valor: i.valor, linha: i.qqp_items.linha, descricao: i.qqp_items.descricao, esperado: precoEsperado(i.qqp_items, competencia),
      }));
      return { base, div: divergenciasPreco(lista) };
    },
  });
  if (!data) return null;
  return (
    <div className={`rounded-md border p-3 text-sm ${data.div.length ? "border-destructive/50 bg-destructive/5" : "border-border"}`}>
      <div className="flex items-center gap-2 font-medium">
        {data.div.length ? <AlertTriangle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4 text-primary" />}
        Conferência de preço
      </div>
      <p className="mt-1 text-muted-foreground">
        {data.base ? <>Base de preço aprovada no período: <strong>{data.base.titulo}</strong> (v{data.base.versao}, desde {data.base.vigencia_inicio.split("-").reverse().join("/")}).</>
          : <>Nenhuma versão de QQP/contrato/aditivo aprovada para este período — conferido contra o QQP cadastrado.</>}
      </p>
      {data.div.length ? (
        <ul className="mt-2 space-y-1">
          {data.div.map((d) => <li key={d.linha}>Item <strong>{d.linha}</strong> {d.descricao}: lançado {brl(d.lancado)} · esperado {brl(d.esperado)}</li>)}
        </ul>
      ) : <p className="mt-1">Preços lançados conferem com o QQP.</p>}
    </div>
  );
}
