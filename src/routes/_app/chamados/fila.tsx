import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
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
    .sort((a, b) => a.prioridade.localeCompare(b.prioridade) || a.prazo_solucao.localeCompare(b.prazo_solucao) || a.id.localeCompare(b.id)), [chamados.data, ver, setor, busca, user?.id]);
  const colunas: Coluna<(typeof lista)[number]>[] = [
    { id: "numero", titulo: "Nº", valor: (c) => c.numero, celula: (c) => <Link to="/chamados/$id" params={{ id: c.id }} className="font-medium text-primary underline-offset-2 hover:underline">{c.numero}</Link> },
    { id: "titulo", titulo: "Título", valor: (c) => c.titulo, className: "max-w-64 truncate", celula: (c) => <>{c.titulo}<p className="text-xs text-muted-foreground">{c.solicitante_nome}</p></> },
    { id: "setor", titulo: "Setor / serviço", valor: (c) => `${nomeSetor.get(c.setor_id) ?? ""} · ${nomeServ.get(c.servico_id) ?? ""}`, className: "text-xs", celula: (c) => <>{nomeSetor.get(c.setor_id)} · {nomeServ.get(c.servico_id)}</> },
    { id: "prioridade", titulo: "Prioridade", valor: (c) => c.prioridade, celula: (c) => <SeloPrioridade p={c.prioridade} /> },
    { id: "status", titulo: "Status", valor: (c) => STATUS_LABEL[c.status], celula: (c) => <SeloStatus s={c.status} /> },
    { id: "resposta", titulo: "Resposta", celula: (c) => <SeloSla c={c} tipo="resposta" /> },
    { id: "solucao", titulo: "Solução até", valor: (c) => c.prazo_solucao, className: "text-xs", celula: (c) => <>{fmtDataHora(c.prazo_solucao)}<div><SeloSla c={c} tipo="solucao" /></div></> },
  ];
  const ativos = (ver !== "abertos" ? 1 : 0) + (setor !== "todos" ? 1 : 0) + (busca ? 1 : 0);
  return (
    <Card className="space-y-3 p-4">
      <FilterBar
        busca={{ value: busca, onChange: setBusca, placeholder: "Buscar nº, título, solicitante" }}
        status={{ value: ver, onChange: (v) => setVer(v as typeof ver), rotulo: "Mostrar", opcoes: [{ value: "abertos", label: "Abertos" }, { value: "meus", label: "Abertos por mim" }, { value: "todos", label: "Todos" }] }}
        responsavel={{ value: setor, onChange: setSetor, rotulo: "Setor", opcoes: [{ value: "todos", label: "Todos os setores" }, ...(setores.data ?? []).map((x) => ({ value: x.id, label: x.nome }))] }}
        ativos={ativos} onLimpar={() => { setVer("abertos"); setSetor("todos"); setBusca(""); }}
      />
      <DataTable linhas={lista} colunas={colunas} chave={(c) => c.id} exportar={{ arquivo: "chamados", titulo: "Fila de chamados" }}
        visoes={{ id: "chamados.fila", estado: { ver, setor, busca }, aplicar: (e) => { setVer((e.ver as typeof ver) ?? "abertos"); setSetor((e.setor as string) ?? "todos"); setBusca((e.busca as string) ?? ""); } }}
        tituloDetalhe={(c) => `Chamado ${c.numero}`}
        carregando={[chamados, setores, servicos].some((q) => q.isPending)} error={[chamados, setores, servicos].find((q) => q.error)?.error} onRetry={() => { [chamados, setores, servicos].forEach((q) => void q.refetch()); }}
        textoVazio={`Nenhum chamado ${ver === "abertos" ? "em aberto" : ""}.`} dicaVazio={`${Object.keys(STATUS_LABEL).length} status possíveis.`} />
    </Card>
  );
}
