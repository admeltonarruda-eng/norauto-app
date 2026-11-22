// Salários por cargo da folha já importada (somente leitura; sigilo da folha via RLS). Regras em @/lib/cargos-folha.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { brlValor } from "@/lib/format";
import { resumirCargos } from "@/lib/cargos-folha";

async function carregar() {
  const comps = await supabase.from("folha_competencias").select("id,competencia,empresa").order("competencia", { ascending: false }).limit(50);
  if (comps.error) throw comps.error;
  const ultima = new Map<string, { id: string; competencia: string }>();
  for (const c of comps.data ?? []) if (!ultima.has(c.empresa)) ultima.set(c.empresa, c);
  const ids = [...ultima.values()].map((c) => c.id);
  if (!ids.length) return { comps: [], linhas: [], faixas: [] };
  const [f, cg] = await Promise.all([
    supabase.from("folha_funcionarios").select("cargo,salario_contratual,competencia_id").in("competencia_id", ids).limit(10000),
    supabase.from("rh_cargos").select("titulo,dados").limit(2000),
  ]);
  if (f.error) throw f.error;
  if (cg.error) throw cg.error;
  const emp = new Map([...ultima.entries()].map(([e, c]) => [c.id, e]));
  const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
  return {
    comps: [...ultima.entries()].map(([e, c]) => `${e} ${c.competencia.slice(5, 7)}/${c.competencia.slice(0, 4)}`),
    linhas: (f.data ?? []).map((l) => ({ cargo: l.cargo, salario_contratual: l.salario_contratual, empresa: emp.get(l.competencia_id) ?? "—" })),
    faixas: ((cg.data ?? []) as { titulo: string; dados: Record<string, unknown> }[]).map((c) => ({ titulo: c.titulo, min: num(c.dados?.salario_min), max: num(c.dados?.salario_max) })),
  };
}

export function FolhaCargos() {
  const q = useQuery({ queryKey: ["rh-cargos-folha"], queryFn: carregar });
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} title="Não foi possível ler a folha" />;
  if (!q.data) return <p className="text-sm text-muted-foreground">Lendo a folha de pagamento…</p>;
  const r = resumirCargos(q.data.linhas, q.data.faixas);
  if (!r.length) return <p className="text-sm text-muted-foreground">Nenhuma folha importada visível para o seu acesso.</p>;
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Salários por cargo na folha · {q.data.comps.join(" · ")}</CardTitle>
        <p className="text-xs text-muted-foreground">Última competência importada de cada empresa. Somente consulta: a folha não é alterada. {r.filter((x) => !x.cadastrado).length} cargos da folha ainda sem cadastro aqui.</p></CardHeader>
      <CardContent className="overflow-x-auto">
        <Table><TableHeader><TableRow><TableHead>Cargo (folha)</TableHead><TableHead>Empresa</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Menor</TableHead><TableHead className="text-right">Média</TableHead><TableHead className="text-right">Maior</TableHead><TableHead>Faixa cadastrada</TableHead></TableRow></TableHeader>
          <TableBody>{r.map((x) => <TableRow key={x.cargo}>
            <TableCell className="font-medium">{x.cargo}</TableCell><TableCell>{x.empresas.join(", ")}</TableCell><TableCell className="text-right">{x.pessoas}</TableCell>
            <TableCell className="text-right">{brlValor(x.min)}</TableCell><TableCell className="text-right">{brlValor(x.media)}</TableCell><TableCell className="text-right">{brlValor(x.max)}</TableCell>
            <TableCell>{!x.cadastrado ? <span className="text-muted-foreground">Sem cadastro</span> : x.foraFaixa ? <span className="text-attention">{x.foraFaixa} fora da faixa</span> : <span className="text-success">Dentro da faixa</span>}</TableCell>
          </TableRow>)}</TableBody></Table>
      </CardContent>
    </Card>
  );
}
