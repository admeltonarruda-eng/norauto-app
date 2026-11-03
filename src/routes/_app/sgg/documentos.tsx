import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { DocumentoDialog, PctBadge, RequisitosLista, useFiliaisVisiveis, useSggDocs } from "@/components/sgg/shared";
import { avaliar, conformidade } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/sgg/documentos")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Documentos da empresa — SGG | Norauto" },
      { name: "description", content: "PGR, PCMSO, LTCAT, ergonomia, CIPA, licenças de fretamento, seguro, alvará e Corpo de Bombeiros por CNPJ, com vencimentos." },
      { property: "og:title", content: "Documentos legais por CNPJ — SGG | Norauto" },
      { property: "og:description", content: "Controle de programas de SST e licenças de cada filial com arquivo e validade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const docs = useSggDocs();
  const { filiais, carregando } = useFiliaisVisiveis();
  const [sel, setSel] = useState<string | null>(null);
  const [tipo, setTipo] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  if (docs.error) return <QueryErrorCard error={docs.error} onRetry={() => docs.refetch()} />;
  if (carregando) return <Card className="p-6 text-sm text-muted-foreground">Carregando…</Card>;
  if (!filiais.length) return <Card className="p-6 text-sm text-muted-foreground">Você ainda não tem filial liberada. Peça ao administrador da matriz.</Card>;

  const hoje = hojeIso();
  const empresa = (docs.data ?? []).filter((d) => d.escopo === "empresa");
  const porFilial = filiais.map((f) => {
    const lista = empresa.filter((d) => d.filial_id === f.id);
    const itens = avaliar("empresa", {}, lista, hoje);
    return { f, lista, itens, c: conformidade(itens) };
  });
  const atual = porFilial.find((x) => x.f.id === sel) ?? porFilial[0];
  const abrir = (t: string | null) => { setTipo(t); setAberto(true); };

  return (
    <div className="space-y-3">
      {porFilial.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {porFilial.map(({ f, c }) => (
            <button key={f.id} onClick={() => setSel(f.id)}
              className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors", atual.f.id === f.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
              {f.nome} <PctBadge pct={c.pct} />
            </button>
          ))}
        </div>
      )}
      <Card className="p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">{atual.f.nome}{atual.f.cnpj && <span className="font-mono text-sm font-normal text-muted-foreground">{atual.f.cnpj}</span>} <PctBadge pct={atual.c.pct} /></h2>
            <p className="text-sm text-muted-foreground">{atual.c.conformes} de {atual.c.total} obrigatórios em dia · {atual.c.aVencer} vencem em 30 dias. Cada CNPJ precisa dos próprios programas e licenças. Prazos são referências legais; confirme com o SESMT quando o laudo indicar outra validade.</p>
          </div>
          <Button onClick={() => abrir(null)}><Plus className="mr-1 h-4 w-4" />Registrar documento</Button>
        </div>
        {docs.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : <RequisitosLista itens={atual.itens} onAdicionar={abrir} historico={atual.lista} />}
        <DocumentoDialog open={aberto} onOpenChange={setAberto} escopo="empresa" tipoInicial={tipo} filialId={atual.f.id} titulo={`Documento — ${atual.f.nome}`} />
      </Card>
    </div>
  );
}
