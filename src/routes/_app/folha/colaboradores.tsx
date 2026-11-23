import { Status } from "@/components/dados/StatusPill";
import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { funcsDoComprovante, normNomeFolha, pagoPorFuncionario } from "@/lib/folha-tomador";
import { fmtBRL, fmtMes, useInvalidarFolha } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";
import { LigarCadastro } from "@/components/folha/LigarCadastro";

export const Route = createFileRoute("/_app/folha/colaboradores")({
  component: Colaboradores,
  head: () => ({ meta: [
    { title: "Colaboradores e rateio da folha | Norauto" },
    { name: "description", content: "Colaboradores da competência com tomador, valores, comprovantes e rateio entre clientes." },
    { property: "og:title", content: "Colaboradores e rateio da folha | Norauto" },
    { property: "og:description", content: "Quem está em cada tomador e se o pagamento foi comprovado." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const ST: Record<string, string> = { validado: "Validado", divergente: "Divergente", recebido: "Recebido", pendente: "Pendente" };

function Colaboradores() {
  const f = useFolhaMes();
  const inv = useInvalidarFolha();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const d = f.dados.data;
  if (f.erro) return <QueryErrorCard error={f.erro} onRetry={() => f.comp.refetch()} />;
  if (f.carregando) return <Carregando cartao />;
  if (!d || !f.atuais.length) return <Card className="p-6 text-sm">Nenhuma folha de {fmtMes(f.mes)} importada.</Card>;
  const empDe = (cid: string) => f.atuais.find((c) => c.id === cid)?.empresa;
  const pagoTodos = pagoPorFuncionario(d.funcionarios, d.comprovantes);
  const linhas = d.funcionarios.map((x) => {
    const comps = d.comprovantes.filter((c) => funcsDoComprovante(c).includes(x.id));
    const pago = pagoTodos.get(x.id) ?? 0;
    const st = !comps.length ? (x.liquido > 0 ? "sem" : "—") : comps.some((c) => c.status === "divergente") || Math.abs(pago - x.liquido) >= 0.01 ? "divergente" : comps.every((c) => c.status === "validado") ? "validado" : "recebido";
    return { x, pago, st, rateios: d.rateios.filter((r) => r.funcionario_id === x.id) };
  }).filter(({ x, st }) => (!busca || normNomeFolha(x.nome).includes(normNomeFolha(busca)) || x.matricula.includes(busca))
    && (filtro === "todos" || (filtro === "sem_tomador" ? !x.tomador_id : st === filtro))).sort((a, b) => a.x.nome.localeCompare(b.x.nome));

  async function trocarTomador(id: string, tomador: string) {
    const { error } = await supabase.from("folha_funcionarios").update({ tomador_id: tomador }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Tomador atualizado."); inv();
  }
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <p className="mr-auto text-sm font-semibold">{linhas.length} colaborador(es)</p>
        {f.podeEditar && <LigarCadastro semVinculo={d.funcionarios.filter((x) => !x.colaborador_id)} empresaDe={(cid) => empDe(cid)} onFeito={inv} />}
        <Input className="h-8 w-56" placeholder="Buscar nome ou matrícula" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Select value={filtro} onValueChange={setFiltro}><SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="todos">Todos</SelectItem><SelectItem value="sem_tomador">Sem tomador</SelectItem><SelectItem value="sem">Sem comprovante</SelectItem>
          <SelectItem value="divergente">Divergente</SelectItem><SelectItem value="recebido">A conferir</SelectItem><SelectItem value="validado">Validado</SelectItem>
        </SelectContent></Select>
      </div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Colaborador</TableHead><TableHead>Situação</TableHead><TableHead>Tomador</TableHead><TableHead className="text-right">Líquido</TableHead><TableHead className="text-right">Pago</TableHead><TableHead>Comprovante</TableHead></TableRow></TableHeader>
        <TableBody>{linhas.map(({ x, pago, st, rateios }) => (
          <TableRow key={x.id}>
            <TableCell>{empDe(x.competencia_id)}</TableCell>
            <TableCell><p className="font-medium">{x.nome}</p><p className="text-xs text-muted-foreground">{x.matricula} · {x.cargo ?? "—"}{!x.colaborador_id ? " · fora do cadastro SGG" : ""}</p></TableCell>
            <TableCell className="text-xs">{x.situacao ?? "—"}</TableCell>
            <TableCell className="min-w-56">{rateios.length > 1 ? <Badge variant="outline">Rateado em {rateios.length}</Badge> : f.podeEditar ? (
              <Select value={x.tomador_id ?? ""} onValueChange={(v) => trocarTomador(x.id, v)}><SelectTrigger className={`h-8 ${!x.tomador_id ? "border-destructive" : ""}`}><SelectValue placeholder="Escolher tomador" /></SelectTrigger><SelectContent>
                {(f.tom.data ?? []).filter((t) => t.empresa === empDe(x.competencia_id) && t.ativo).map((t) => <SelectItem key={t.id} value={t.id}>{t.nome}</SelectItem>)}
              </SelectContent></Select>) : f.tomPor.get(x.tomador_id ?? "")?.nome ?? "Sem tomador"}</TableCell>
            <TableCell className="text-right">{fmtBRL(x.liquido)}</TableCell><TableCell className="text-right">{pago ? fmtBRL(pago) : "—"}</TableCell>
            <TableCell><Status dominio="comprovante" valor={st} rotulo={st === "sem" ? "Sem comprovante" : undefined} /></TableCell>
          </TableRow>
        ))}</TableBody>
      </Table></div>
    </Card>
  );
}
