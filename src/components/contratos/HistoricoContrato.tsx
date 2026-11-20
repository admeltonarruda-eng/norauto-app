import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { QueryErrorCard } from "@/components/QueryErrorCard";

const TABELA: Record<string, string> = { contracts: "Contrato", contract_amendments: "Aditivo", contract_readjustments: "Reajuste", billing_fronts: "Frente de faturamento" };
const ACAO: Record<string, string> = { insert: "Criou", update: "Alterou", delete: "Excluiu" };
const fmtV = (v: unknown) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

type Linha = { id: string; tabela: string; acao: string; campos: Record<string, unknown>; user_nome: string | null; user_email: string | null; created_at: string };

/** Histórico de auditoria do contrato (gravado por gatilho no banco; somente leitura). */
export function HistoricoContrato({ contractId }: { contractId: string }) {
  const [f, setF] = useState({ busca: "", de: "", ate: "", status: "", responsavel: "" });
  const q = useQuery({
    queryKey: ["contract-audit", contractId],
    queryFn: async () => {
      const { data, error } = await supabase.from("contract_audit_log").select("id,tabela,acao,campos,user_nome,user_email,created_at").eq("contract_id", contractId).order("created_at", { ascending: false }).limit(2000);
      if (error) throw new Error(error.message);
      return (data ?? []) as Linha[];
    },
  });
  const linhas = q.data ?? [];
  const resumo = (l: Linha) => (l.acao === "update" ? Object.keys(l.campos).join(", ") : TABELA[l.tabela] ?? l.tabela);
  const vis = linhas.filter((l) => (!f.status || l.acao === f.status) && (!f.responsavel || l.user_email === f.responsavel)
    && (!f.de || l.created_at.slice(0, 10) >= f.de) && (!f.ate || l.created_at.slice(0, 10) <= f.ate)
    && (!f.busca || `${resumo(l)} ${TABELA[l.tabela] ?? ""} ${l.user_nome ?? ""}`.toLowerCase().includes(f.busca.toLowerCase())));
  const colunas: Coluna<Linha>[] = [
    { id: "data", titulo: "Data e hora", valor: (l) => l.created_at, celula: (l) => new Date(l.created_at).toLocaleString("pt-BR") },
    { id: "acao", titulo: "Ação", valor: (l) => l.acao, celula: (l) => `${ACAO[l.acao] ?? l.acao} · ${TABELA[l.tabela] ?? l.tabela}` },
    { id: "campos", titulo: "O que mudou", valor: resumo, celula: (l) => <span className="line-clamp-2 text-xs">{resumo(l)}</span> },
    { id: "resp", titulo: "Responsável", valor: (l) => l.user_nome ?? l.user_email ?? "", celula: (l) => <div><div>{l.user_nome ?? (l.user_email ? l.user_email : "Sistema")}</div>{l.user_nome && l.user_email && <div className="text-xs text-muted-foreground">{l.user_email}</div>}</div> },
    { id: "detalhe", titulo: "Antes → depois", detalhe: true, valor: () => "", celula: (l) => (
      <ul className="space-y-1 text-xs">{Object.entries(l.campos).map(([k, v]) => {
        const d = v as { antes?: unknown; depois?: unknown } | null;
        return <li key={k}><strong>{k}</strong>: {l.acao === "update" && d && typeof d === "object" && "antes" in d ? <>{fmtV(d.antes)} → {fmtV(d.depois)}</> : fmtV(v)}</li>;
      })}</ul>) },
  ];
  const resp = [...new Map(linhas.filter((l) => l.user_email).map((l) => [l.user_email!, { value: l.user_email!, label: l.user_nome ?? l.user_email! }])).values()];
  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2"><History className="h-5 w-5 text-primary" /><h3 className="font-semibold">Histórico de alterações</h3></div>
      <p className="text-xs text-muted-foreground">Registrado automaticamente pelo sistema a cada criação, alteração ou exclusão do contrato, aditivos, reajustes e frentes de faturamento. Não pode ser editado.</p>
      {q.error && <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />}
      <FilterBar busca={{ value: f.busca, onChange: (busca) => setF({ ...f, busca }), placeholder: "Buscar campo ou pessoa" }}
        periodo={{ de: f.de, ate: f.ate, onChange: (de, ate) => setF({ ...f, de, ate }) }}
        status={{ value: f.status, onChange: (status) => setF({ ...f, status }), rotulo: "Ação", opcoes: [{ value: "insert", label: "Criou" }, { value: "update", label: "Alterou" }, { value: "delete", label: "Excluiu" }] }}
        responsavel={{ value: f.responsavel, onChange: (responsavel) => setF({ ...f, responsavel }), opcoes: resp }}
        ativos={[f.busca, f.de || f.ate, f.status, f.responsavel].filter(Boolean).length} onLimpar={() => setF({ busca: "", de: "", ate: "", status: "", responsavel: "" })} />
      <DataTable linhas={vis} colunas={colunas} chave={(l) => l.id} carregando={q.isLoading}
        exportar={{ arquivo: "contratos_historico", titulo: "Histórico de alterações do contrato" }}
        visoes={{ id: "contratos.historico", estado: f, aplicar: (e) => setF({ ...f, ...(e as typeof f) }) }}
        tituloDetalhe={(l) => `${ACAO[l.acao] ?? l.acao} · ${new Date(l.created_at).toLocaleString("pt-BR")}`}
        textoVazio="Nenhuma alteração registrada ainda (o histórico começa a partir de hoje)." />
    </Card>
  );
}
