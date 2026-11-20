import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useTreinamentos } from "@/components/sgg/treinamentos/dados";
import { Painel } from "@/components/sgg/treinamentos/Painel";
import { PorColaborador } from "@/components/sgg/treinamentos/PorColaborador";
import { Turmas } from "@/components/sgg/treinamentos/Turmas";
import { Catalogo } from "@/components/sgg/treinamentos/Catalogo";
import { ImportarTreinamentos } from "@/components/sgg/treinamentos/Importar";

export const Route = createFileRoute("/_app/sgg/treinamentos")({
  component: TreinamentosPage,
  head: () => ({
    meta: [
      { title: "Treinamentos — SGG | Norauto" },
      { name: "description", content: "Plano anual, turmas, presença, certificados e vencimentos de treinamentos (NR-10, NR-12, NR-35, NR-34) por colaborador e função." },
      { property: "og:title", content: "Treinamentos — SGG | Norauto" },
      { property: "og:description", content: "Controle de treinamentos com validade automática, cobrança aos gestores e indicadores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function TreinamentosPage() {
  const d = useTreinamentos();
  const [aba, setAba] = useState("painel");
  const [sel, setSel] = useState<string | null>(null);
  const [importar, setImportar] = useState(false);
  if (d.erro) return <QueryErrorCard error={d.erro} onRetry={d.refetch} />;
  const abrir = (id: string) => { setSel(id); setAba("colaboradores"); };
  return (
    <Tabs value={aba} onValueChange={setAba} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="painel">Painel</TabsTrigger>
          <TabsTrigger value="colaboradores">Por colaborador</TabsTrigger>
          <TabsTrigger value="turmas">Plano e turmas</TabsTrigger>
          <TabsTrigger value="catalogo">Catálogo e funções</TabsTrigger>
        </TabsList>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => setImportar(true)}><FileSpreadsheet className="mr-1 h-4 w-4" />Importar controle</Button>
      </div>
      {d.carregando ? <Carregando /> : (
        <>
          <TabsContent value="painel"><Painel d={d} onAbrir={abrir} /></TabsContent>
          <TabsContent value="colaboradores"><PorColaborador d={d} sel={sel} setSel={setSel} /></TabsContent>
          <TabsContent value="turmas"><Turmas d={d} /></TabsContent>
          <TabsContent value="catalogo"><Catalogo d={d} /></TabsContent>
        </>
      )}
      {importar && <ImportarTreinamentos d={d} onClose={() => setImportar(false)} />}
    </Tabs>
  );
}
