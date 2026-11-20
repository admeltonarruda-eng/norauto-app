import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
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
import { Paginacao, usePaginacao } from "@/components/Paginacao";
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
  const [aberto, setAberto] = useState<string | null>(null);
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
    return !t || `${r.usuario} ${r.empresa ?? ""} ${notasTxt(r.lista)}`.toLowerCase().includes(t);
  }), [q.data, de, ate, busca]);
  const pg = usePaginacao(linhas);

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
      <Card className="grid gap-3 p-3 sm:grid-cols-4">
        <div><Label htmlFor="c-de">De</Label><Input id="c-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><Label htmlFor="c-ate">Até</Label><Input id="c-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        <div><Label htmlFor="c-busca">Buscar</Label><Input id="c-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Usuário, empresa, nota ou cliente" /></div>
        <div className="flex items-end"><Button variant="outline" onClick={exportarCsv} disabled={!linhas.length}><FileDown className="mr-1 h-4 w-4" />Exportar CSV</Button></div>
      </Card>
      <p className="text-xs text-muted-foreground">Cada linha é uma exportação de PDF confirmada mesmo com notas sem valor faturado. Você vê as suas; administrador e gerente geral veem todas.</p>
      {q.error && <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />}
      {q.isLoading ? <Carregando /> : !linhas.length ? <EstadoVazio texto="Nenhuma confirmação registrada no período." /> : (
        <Card className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Data e hora</TableHead><TableHead>Usuário</TableHead><TableHead>Empresa</TableHead><TableHead>Relatório</TableHead><TableHead className="text-right">Notas sem valor</TableHead><TableHead>Indicadores afetados</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {pg.itens.map((r) => (<Fragment key={r.id}>
                <TableRow key={r.id}>
                  <TableCell>{dh(r.confirmado_em)}</TableCell><TableCell>{r.usuario}<div className="text-xs text-muted-foreground">{r.email}</div></TableCell><TableCell>{r.empresa === "TODAS" ? "Consolidado" : r.empresa ?? "—"}</TableCell>
                  <TableCell>{r.relatorio}</TableCell><TableCell className="text-right tabular-nums">{r.notas_sem_valor}</TableCell><TableCell className="text-xs">{r.indicadores.join("; ") || "—"}</TableCell>
                  <TableCell><Button size="sm" variant="ghost" aria-expanded={aberto === r.id} onClick={() => setAberto(aberto === r.id ? null : r.id)}>{aberto === r.id ? "Ocultar notas" : "Ver notas"}</Button></TableCell>
                </TableRow>
                {aberto === r.id && (
                  <TableRow key={`${r.id}-n`}><TableCell colSpan={7} className="bg-muted/40">
                    <ul className="space-y-0.5 text-xs">{r.lista.map((n, i) => <li key={i}><strong>{n.nota}</strong> · {n.cliente} · {n.contrato} · venc. {dBr(n.vencimento)} — {n.afeta.join("; ") || "nenhum indicador em reais"}</li>)}</ul>
                  </TableCell></TableRow>
                )}
              </Fragment>))}
            </TableBody>
          </Table>
          <Paginacao {...pg} />
        </Card>
      )}
    </div>
  );
}
