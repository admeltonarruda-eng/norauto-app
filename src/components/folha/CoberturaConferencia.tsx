import { ClipboardCheck, Info } from "lucide-react";
import { DataTable } from "@/components/dados";
import type { resumirCoberturaFolha } from "@/lib/folha-cobertura";

export function CoberturaConferencia({ resumo, empresa, competencia, recorte, mesAnterior }: {
  resumo: ReturnType<typeof resumirCoberturaFolha>; empresa: string; competencia: string;
  recorte: string; mesAnterior: string;
}) {
  return (
    <section aria-label={`Cobertura da conferência ${empresa}`} className="min-w-0 space-y-4 border-y py-4">
      <div>
        <h3 className="flex items-center gap-2 text-base"><ClipboardCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden />Cobertura e evidências da conferência</h3>
        <p className="mt-1 break-words text-sm text-muted-foreground">{empresa} · {competencia} · {recorte}</p>
      </div>
      <dl className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Linhas autorizadas recebidas", resumo.linhas],
          ["Comprovantes recebidos", resumo.comprovantes],
          ["Regras com base no recorte", resumo.executadas],
          ["Regras sem base", resumo.semBase],
        ].map(([titulo, valor]) => <div key={titulo} className="min-w-0"><dt className="text-xs text-muted-foreground">{titulo}</dt><dd className="text-xl font-semibold tabular-nums">{typeof valor === "number" ? valor.toLocaleString("pt-BR") : valor}</dd></div>)}
      </dl>
      <p className="text-sm">{resumo.criticas} apontamento(s) crítico(s) · {resumo.avisos} aviso(s) calculados no recorte; tratamento e justificativas permanecem na lista existente.</p>
      <p className="text-sm text-muted-foreground">Comparação com {mesAnterior}: {resumo.comparaveis} linha(s) com correspondência e líquido anterior positivo; {resumo.semComparacao} sem base comparável. Linhas não representam necessariamente pessoas únicas.</p>
      {!resumo.linhas && <p role="status" className="text-sm text-attention">Nenhuma linha autorizada recebida nesta competência; não é possível concluir que a folha está conferida.</p>}
      <DataTable linhas={resumo.regras} chave={(r) => r.id} colunas={[
        { id: "titulo", titulo: "Regra", celula: (r) => r.titulo, valor: (r) => r.titulo },
        { id: "estado", titulo: "Disponibilidade", celula: (r) => <span className={r.elegiveis ? "text-foreground" : "text-attention"}>{r.estado}</span>, valor: (r) => r.estado },
        { id: "elegiveis", titulo: "Registros elegíveis", celula: (r) => `${r.elegiveis.toLocaleString("pt-BR")} ${r.unidade}`, valor: (r) => r.elegiveis, numero: true },
        { id: "apontamentos", titulo: "Apontamentos", celula: (r) => r.apontamentos, valor: (r) => r.apontamentos, numero: true },
        { id: "criterio", titulo: "Critério e limites", celula: (r) => r.criterio, detalhe: true },
      ]} tituloDetalhe={(r) => r.titulo} />
      <div role="note" className="flex min-w-0 gap-2 border-l-2 border-warning py-2 pl-3 text-xs text-muted-foreground">
        <Info className="h-4 w-4 shrink-0" aria-hidden />
        <div className="space-y-1">
          <p>Fonte: linhas, rubricas, rateios, tomadores e comprovantes autorizados da competência; regras existentes da conferência. Executada não significa aprovada nem livre de erros.</p>
          <p>Este recorte não comprova cobertura da empresa inteira, completude da importação ou conformidade legal. Ocorrências persistidas, importações consolidadas e PDFs originais podem estar indisponíveis pelo sigilo; ausência na consulta não significa ausência de pendências.</p>
        </div>
      </div>
    </section>
  );
}