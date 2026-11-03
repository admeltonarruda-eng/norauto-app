import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { DocumentoDialog, PctBadge, RequisitosLista, useSggDocs } from "@/components/sgg/shared";
import { avaliar, conformidade } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/sgg/documentos")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Documentos da empresa — SGG | Norauto" },
      { name: "description", content: "PGR, PCMSO, LTCAT, ergonomia, CIPA, licenças de fretamento, seguro, alvará e Corpo de Bombeiros com vencimentos." },
      { property: "og:title", content: "Documentos legais da empresa — SGG | Norauto" },
      { property: "og:description", content: "Controle de programas de SST e licenças com arquivo e validade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const docs = useSggDocs();
  const [tipo, setTipo] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  if (docs.error) return <QueryErrorCard error={docs.error} onRetry={() => docs.refetch()} />;
  const lista = (docs.data ?? []).filter((d) => d.escopo === "empresa");
  const itens = avaliar("empresa", {}, lista, hojeIso());
  const c = conformidade(itens);
  const abrir = (t: string | null) => { setTipo(t); setAberto(true); };

  return (
    <Card className="p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">Programas de SST e licenças <PctBadge pct={c.pct} /></h2>
          <p className="text-sm text-muted-foreground">{c.conformes} de {c.total} obrigatórios em dia · {c.aVencer} vencem em 30 dias. Prazos são referências legais; confirme com o SESMT quando o laudo indicar outra validade.</p>
        </div>
        <Button onClick={() => abrir(null)}><Plus className="mr-1 h-4 w-4" />Registrar documento</Button>
      </div>
      {docs.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : <RequisitosLista itens={itens} onAdicionar={abrir} historico={lista} />}
      <DocumentoDialog open={aberto} onOpenChange={setAberto} escopo="empresa" tipoInicial={tipo} />
    </Card>
  );
}
