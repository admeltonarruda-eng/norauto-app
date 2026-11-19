import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useInvalidarFolha, type Tomador } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";

export const Route = createFileRoute("/_app/folha/tomadores")({
  component: Tomadores,
  head: () => ({ meta: [
    { title: "Tomadores da folha | Norauto" },
    { name: "description", content: "Lotações da folha ligadas ao contrato do cliente, centro de custo e responsável." },
    { property: "og:title", content: "Tomadores da folha | Norauto" },
    { property: "og:description", content: "Cada lotação da folha ligada ao contrato do cliente." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

function Tomadores() {
  const f = useFolhaMes();
  const inv = useInvalidarFolha();
  const contratos = useQuery({ queryKey: ["folha-contratos"], queryFn: async () => {
    const { data, error } = await supabase.from("contracts").select("id,numero_contrato,contratada").order("contratada");
    if (error) throw error; return data;
  } });
  async function salvar(t: Tomador, patch: Partial<Tomador>) {
    const { error } = await supabase.from("folha_tomadores").update(patch).eq("id", t.id);
    if (error) return toast.error(error.message);
    inv();
  }
  if (f.tom.error) return <QueryErrorCard error={f.tom.error} onRetry={() => f.tom.refetch()} />;
  const lista = (f.tom.data ?? []).filter((t) => f.empresas.includes(t.empresa)).sort((a, b) => a.empresa.localeCompare(b.empresa) || a.lotacao_codigo.localeCompare(b.lotacao_codigo));
  return (
    <Card className="p-0">
      <div className="border-b px-4 py-2"><p className="text-sm font-semibold">Tomadores (lotações da folha)</p><p className="text-xs text-muted-foreground">Ligue cada cliente ao contrato para o custo da folha entrar na margem. Interno = custo da própria Norauto.</p></div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Lotação</TableHead><TableHead>Contrato</TableHead><TableHead>Centro de custo</TableHead><TableHead>Responsável</TableHead><TableHead>Interno</TableHead></TableRow></TableHeader>
        <TableBody>{lista.map((t) => (
          <TableRow key={t.id}>
            <TableCell>{t.empresa}</TableCell>
            <TableCell><p className="font-medium">{t.nome}</p><p className="text-xs text-muted-foreground">{t.lotacao_codigo}</p></TableCell>
            <TableCell className="min-w-64">{t.interno ? "—" : (
              <Select disabled={!f.podeEditar} value={t.contract_id ?? ""} onValueChange={(v) => salvar(t, { contract_id: v })}><SelectTrigger className={`h-8 ${!t.contract_id ? "border-destructive" : ""}`}><SelectValue placeholder="Vincular contrato" /></SelectTrigger><SelectContent>
                {(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}
              </SelectContent></Select>)}</TableCell>
            <TableCell><Input disabled={!f.podeEditar} className="h-8 w-32" defaultValue={t.centro_custo ?? ""} onBlur={(e) => e.target.value !== (t.centro_custo ?? "") && salvar(t, { centro_custo: e.target.value || null })} /></TableCell>
            <TableCell><Input disabled={!f.podeEditar} className="h-8 w-40" defaultValue={t.responsavel ?? ""} onBlur={(e) => e.target.value !== (t.responsavel ?? "") && salvar(t, { responsavel: e.target.value || null })} /></TableCell>
            <TableCell><Switch disabled={!f.podeEditar} checked={t.interno} onCheckedChange={(v) => salvar(t, { interno: v })} /></TableCell>
          </TableRow>
        ))}</TableBody>
      </Table></div>
    </Card>
  );
}
