import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { fmtBRL, useInvalidarFolha } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";
import type { Classe } from "@/lib/folha-tomador";

export const Route = createFileRoute("/_app/folha/rubricas")({
  component: Rubricas,
  head: () => ({ meta: [
    { title: "Rubricas da folha | Norauto" },
    { name: "description", content: "Classificação das rubricas da folha (provento, benefício, desconto, encargo, informativo) que define o custo por tomador." },
    { property: "og:title", content: "Rubricas da folha | Norauto" },
    { property: "og:description", content: "Como cada rubrica entra no custo do tomador." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const CLASSES: [Classe, string][] = [["provento", "Provento"], ["beneficio", "Benefício"], ["desconto", "Desconto"], ["encargo", "Encargo"], ["informativo", "Informativo (fora do custo)"]];

function Rubricas() {
  const f = useFolhaMes();
  const inv = useInvalidarFolha();
  if (f.rub.error) return <QueryErrorCard error={f.rub.error} onRetry={() => f.rub.refetch()} />;
  const tot = new Map<string, number>();
  for (const l of f.dados.data?.lancamentos ?? []) tot.set(l.rubrica, (tot.get(l.rubrica) ?? 0) + l.valor);
  const lista = (f.rub.data ?? []).filter((r) => f.empresas.includes(r.empresa)).sort((a, b) => (tot.get(b.descricao) ?? 0) - (tot.get(a.descricao) ?? 0));
  async function salvar(id: string, classe: Classe) {
    const { error } = await supabase.from("folha_rubricas").update({ classe }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Classificação salva — custos recalculados."); inv();
  }
  return (
    <Card className="p-0">
      <div className="border-b px-4 py-2"><p className="text-sm font-semibold">{lista.length} rubrica(s)</p><p className="text-xs text-muted-foreground">Ordenadas pelo valor no mês. A classe decide se a rubrica entra no custo do tomador.</p></div>
      <Table>
        <TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Rubrica</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Valor no mês</TableHead><TableHead>Classe</TableHead></TableRow></TableHeader>
        <TableBody>{lista.map((r) => (
          <TableRow key={r.id}>
            <TableCell>{r.empresa}</TableCell><TableCell>{r.codigo ? `${r.codigo} · ` : ""}{r.descricao}</TableCell><TableCell className="text-xs">{r.tipo}</TableCell>
            <TableCell className="text-right">{tot.has(r.descricao) ? fmtBRL(tot.get(r.descricao)) : "—"}</TableCell>
            <TableCell><Select disabled={!f.podeEditar} value={r.classe ?? ""} onValueChange={(v) => salvar(r.id, v as Classe)}><SelectTrigger className="h-8 w-56"><SelectValue placeholder="Classificar" /></SelectTrigger><SelectContent>
              {CLASSES.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></TableCell>
          </TableRow>
        ))}</TableBody>
      </Table>
    </Card>
  );
}
