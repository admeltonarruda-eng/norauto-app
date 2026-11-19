import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { STATUS_FINAIS, STATUS_LABEL } from "@/lib/chamados";
import { useChamados, useServicos, useSetores } from "@/components/chamados/dados";
import { SeloPrioridade, SeloSla, SeloStatus, fmtDataHora } from "@/components/chamados/Selos";

export const Route = createFileRoute("/_app/chamados/fila")({
  component: Fila,
  head: () => ({ meta: [
    { title: "Chamados | Norauto" }, { name: "description", content: "Fila de chamados por setor com status, prioridade e situação do SLA." },
    { property: "og:title", content: "Chamados | Norauto" }, { property: "og:description", content: "Fila de chamados com SLA." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

function Fila() {
  const { user } = useAuth();
  const chamados = useChamados(), setores = useSetores(), servicos = useServicos();
  const [ver, setVer] = useState<"abertos" | "meus" | "todos">("abertos");
  const [setor, setSetor] = useState("todos");
  const [busca, setBusca] = useState("");
  const nomeSetor = new Map((setores.data ?? []).map((s) => [s.id, s.nome]));
  const nomeServ = new Map((servicos.data ?? []).map((s) => [s.id, s.nome]));
  const lista = useMemo(() => (chamados.data ?? [])
    .filter((c) => ver === "meus" ? c.solicitante_id === user?.id : ver === "abertos" ? !STATUS_FINAIS.includes(c.status) : true)
    .filter((c) => setor === "todos" || c.setor_id === setor)
    .filter((c) => !busca || `${c.numero} ${c.titulo} ${c.solicitante_nome ?? ""}`.toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => a.prioridade.localeCompare(b.prioridade) || a.prazo_solucao.localeCompare(b.prazo_solucao)), [chamados.data, ver, setor, busca, user?.id]);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap gap-2">
        <Select value={ver} onValueChange={(v) => setVer(v as typeof ver)}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="abertos">Em aberto</SelectItem><SelectItem value="meus">Abertos por mim</SelectItem><SelectItem value="todos">Todos</SelectItem></SelectContent></Select>
        <Select value={setor} onValueChange={setSetor}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="todos">Todos os setores</SelectItem>{(setores.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>)}</SelectContent></Select>
        <Input className="w-56" placeholder="Buscar nº, título, solicitante" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Nº</TableHead><TableHead>Título</TableHead><TableHead>Setor / serviço</TableHead><TableHead>Prioridade</TableHead><TableHead>Status</TableHead><TableHead>Resposta</TableHead><TableHead>Solução até</TableHead></TableRow></TableHeader>
          <TableBody>
            {lista.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Link to="/chamados/$id" params={{ id: c.id }} className="font-medium text-primary underline-offset-2 hover:underline">{c.numero}</Link></TableCell>
                <TableCell className="max-w-64 truncate">{c.titulo}<p className="text-xs text-muted-foreground">{c.solicitante_nome}</p></TableCell>
                <TableCell className="text-xs">{nomeSetor.get(c.setor_id)} · {nomeServ.get(c.servico_id)}</TableCell>
                <TableCell><SeloPrioridade p={c.prioridade} /></TableCell>
                <TableCell><SeloStatus s={c.status} /></TableCell>
                <TableCell><SeloSla c={c} tipo="resposta" /></TableCell>
                <TableCell className="text-xs">{fmtDataHora(c.prazo_solucao)}<div><SeloSla c={c} tipo="solucao" /></div></TableCell>
              </TableRow>
            ))}
            {!lista.length && <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Nenhum chamado {ver === "abertos" ? "em aberto" : ""}. {Object.keys(STATUS_LABEL).length} status possíveis.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
