import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { exportarDados } from "@/lib/exportar-dados";

export const Route = createFileRoute("/_app/financeiro/confirmacoes")({
  component: Confirmacoes,
  head: () => ({
    meta: [
      { title: "Confirmações de exportação com notas sem valor | Norauto" },
      { name: "description", content: "Quem confirmou a exportação de PDFs com notas sem valor faturado, quando, empresa e notas afetadas." },
      { property: "og:title", content: "Confirmações de exportação com notas sem valor | Norauto" },
      { property: "og:description", content: "Registro de confirmações de exportação de PDFs com notas sem valor faturado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Nota = { nota: string; cliente: string; contrato: string; vencimento: string | null; afeta: string[] };
const dh = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const dBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const notasTxt = (ns: Nota[]) => ns.map((n) => `${n.nota} (${n.cliente} · ${n.contrato}; venc. ${dBr(n.vencimento)}; afeta: ${n.afeta.join(", ") || "nenhum em reais"})`).join(" | ");

function Confirmacoes() {
  const [de, setDe] = useState(""); const [ate, setAte] = useState(""); const [busca, setBusca] = useState("");
  const [empresa, setEmpresa] = useState(""); const [usuario, setUsuario] = useState("");
  const q = useQuery({
    queryKey: ["fin-export-confirmacoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("fin_export_confirmacoes").select("*").order("confirmado_em", { ascending: false }).limit(5000);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((r) => r.user_id))];
      const p = ids.length ? await supabase.from("profiles").select("id,full_name,email").in("id", ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
      const nomes = new Map((p.data ?? []).map((x) => [x.id, x.full_name || x.email || x.id]));
      return (data ?? []).map((r) => ({ ...r, usuario: r.usuario_nome || nomes.get(r.user_id) || r.usuario_email || "Conta removida (sem nome guardado)", email: r.usuario_email ?? "—", lista: (r.notas as unknown as Nota[]) ?? [] }));
    },
  });
  const linhas = useMemo(() => (q.data ?? []).filter((r) => {
    const d = r.confirmado_em.slice(0, 10);
    if (de && d < de) return false; if (ate && d > ate) return false;
    const t = busca.trim().toLowerCase();
    if (empresa && r.empresa !== empresa) return false; if (usuario && r.usuario !== usuario) return false;
    return !t || `${r.usuario} ${r.empresa ?? ""} ${notasTxt(r.lista)}`.toLowerCase().includes(t);
  }), [q.data, de, ate, busca, empresa, usuario]);
  const empresas = [...new Set((q.data ?? []).map((r) => r.empresa).filter((x): x is string => !!x))].sort();
  const usuarios = [...new Set((q.data ?? []).map((r) => r.usuario))].sort();
  type R = (typeof linhas)[number];
  const colunas: Coluna<R>[] = [
    { id: "data", titulo: "Data e hora", valor: (r) => r.confirmado_em, celula: (r) => dh(r.confirmado_em) },
    { id: "usuario", titulo: "Usuário", valor: (r) => r.usuario, celula: (r) => <>{r.usuario}<div className="text-xs text-muted-foreground">{r.email}</div></> },
    { id: "empresa", titulo: "Empresa", valor: (r) => (r.empresa === "TODAS" ? "Consolidado" : r.empresa ?? ""), celula: (r) => (r.empresa === "TODAS" ? "Consolidado" : r.empresa ?? "—") },
    { id: "relatorio", titulo: "Relatório", valor: (r) => r.relatorio, celula: (r) => r.relatorio },
    { id: "notas", titulo: "Notas sem valor", numero: true, valor: (r) => r.notas_sem_valor, celula: (r) => r.notas_sem_valor },
    { id: "indicadores", titulo: "Indicadores afetados", valor: (r) => r.indicadores.join("; "), className: "text-xs", celula: (r) => r.indicadores.join("; ") || "—" },
    { id: "lista", titulo: "Notas afetadas", detalhe: true, valor: (r) => notasTxt(r.lista), celula: (r) => <ul className="space-y-1 text-xs">{r.lista.map((n, i) => <li key={i}><strong>{n.nota}</strong> · {n.cliente} · {n.contrato} · venc. {dBr(n.vencimento)} — {n.afeta.join("; ") || "nenhum indicador em reais"}</li>)}</ul> },
  ];

  const exportarCsv = () => void exportarDados({
    assunto: "Confirmações exportação notas sem valor", modulo: "Financeiro", formato: "csv",
    periodo: de || ate ? `${dBr(de || null)} a ${dBr(ate || null)}` : null, filtros: busca ? [`Busca: ${busca}`] : [],
    linhas, colunas: [
      { titulo: "Usuário", chave: "usuario" }, { titulo: "E-mail", chave: "email" }, { titulo: "Data e hora", chave: "confirmado_em", tipo: "datahora" },
      { titulo: "Empresa", valor: (r) => (r.empresa === "TODAS" ? "Consolidado" : r.empresa ?? "—") }, { titulo: "Relatório", chave: "relatorio" },
      { titulo: "Notas sem valor", chave: "notas_sem_valor", tipo: "numero" }, { titulo: "Indicadores afetados", valor: (r) => r.indicadores.join("; ") },
      { titulo: "Notas afetadas", valor: (r) => notasTxt(r.lista) },
    ],
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1"><FilterBar busca={{ value: busca, onChange: setBusca, placeholder: "Usuário, empresa, nota ou cliente" }} periodo={{ de, ate, onChange: (d, a) => { setDe(d); setAte(a); } }}
          status={{ value: empresa, onChange: setEmpresa, rotulo: "Empresa", opcoes: [{ value: "", label: "Todas as empresas" }, ...empresas.map((e) => ({ value: e, label: e === "TODAS" ? "Consolidado" : e }))] }}
          responsavel={{ value: usuario, onChange: setUsuario, rotulo: "Usuário", opcoes: [{ value: "", label: "Todos os usuários" }, ...usuarios.map((u) => ({ value: u, label: u }))] }}
          ativos={[busca, de || ate, empresa, usuario].filter(Boolean).length} onLimpar={() => { setBusca(""); setDe(""); setAte(""); setEmpresa(""); setUsuario(""); }} /></div>
        <Button variant="outline" onClick={exportarCsv} disabled={!linhas.length}><FileDown className="mr-1 h-4 w-4" />Exportar CSV (com notas)</Button>
      </div>
      <p className="text-xs text-muted-foreground">Cada linha é uma exportação de PDF confirmada mesmo com notas sem valor faturado. Você vê as suas; administrador e gerente geral veem todas.</p>
      {q.error && <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />}
      <DataTable linhas={linhas} colunas={colunas} chave={(r) => r.id} carregando={q.isLoading}
        exportar={{ arquivo: "financeiro_confirmacoes_exportacao", titulo: "Confirmações de exportação" }}
        visoes={{ id: "financeiro.confirmacoes", estado: { de, ate, busca, empresa, usuario }, aplicar: (e) => { setDe((e.de as string) ?? ""); setAte((e.ate as string) ?? ""); setBusca((e.busca as string) ?? ""); setEmpresa((e.empresa as string) ?? ""); setUsuario((e.usuario as string) ?? ""); } }}
        tituloDetalhe={(r) => `Confirmação de ${dh(r.confirmado_em)}`} textoVazio="Nenhuma confirmação registrada no período." />
    </div>
  );
}
