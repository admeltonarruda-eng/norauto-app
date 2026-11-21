import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { CarregandoInline } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { buscarTodas } from "@/lib/buscar-todas";

export const Route = createFileRoute("/_app/manutencao/avisos-clientes")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Avisos de manutenção a clientes | Norauto" },
      { name: "description", content: "Registro dos avisos de manutenção enviados por e-mail aos clientes, com destinatários, status e falhas." },
      { property: "og:title", content: "Avisos de manutenção a clientes | Norauto" },
      { property: "og:description", content: "Confira destinatários, entregas e falhas dos avisos de manutenção." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Linha = { id: string; enviado_em: string; placa: string; plano: string | null; situacao: string; email_normalizado: string; dono_email: string | null; status: string; erro: string | null; km_previsto: number | null; data_prevista: string | null };
const STATUS: Record<string, { t: string; v: "secondary" | "outline" | "destructive" }> = { enviado: { t: "Enviado", v: "secondary" }, suprimido: { t: "Não enviado (descadastrado)", v: "outline" }, falha: { t: "Falha", v: "destructive" } };
const MOTIVO: Record<string, string> = { proximo: "Próxima do vencimento", vencido: "Vencida" };
const hoje = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const dh = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const csvCel = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

function Page() {
  const [de, setDe] = useState(() => `${hoje().slice(0, 7)}-01`), [ate, setAte] = useState(hoje);
  const [status, setStatus] = useState(""), [busca, setBusca] = useState("");
  const q = useQuery({
    queryKey: ["avisos-clientes", de, ate],
    queryFn: () => buscarTodas<Linha>((a, b) => supabase.from("manut_cliente_avisos_enviados").select("id,enviado_em,placa,plano,situacao,email_normalizado,dono_email,status,erro,km_previsto,data_prevista")
      .gte("enviado_em", `${de}T00:00:00-03:00`).lte("enviado_em", `${ate}T23:59:59-03:00`).order("enviado_em", { ascending: false }).order("id").range(a, b) as never),
  });
  const linhas = useMemo(() => {
    const b = busca.trim().toLowerCase().replace(/-/g, "");
    return (q.data ?? []).filter((l) => (!status || l.status === status) && (!b || l.placa.toLowerCase().includes(b) || l.email_normalizado.includes(b)));
  }, [q.data, status, busca]);
  const pag = usePaginacao(linhas);
  const cont = (s: string) => (q.data ?? []).filter((l) => l.status === s).length;
  const exportar = () => {
    const out = [["Data de envio", "Placa", "Plano", "Motivo", "Destinatário", "Cadastrado por", "Status", "Falha"], ...linhas.map((l) => [dh(l.enviado_em), l.placa, l.plano ?? "", MOTIVO[l.situacao] ?? l.situacao, l.email_normalizado, l.dono_email ?? "", STATUS[l.status]?.t ?? l.status, l.erro ?? ""])];
    const blob = new Blob(["\ufeff" + out.map((r) => r.map(csvCel).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `avisos-clientes_${de}_${ate}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[auto_auto_auto_1fr_auto] lg:items-end">
        <div><Label htmlFor="a-de">De</Label><Input id="a-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><Label htmlFor="a-ate">até</Label><Input id="a-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        <div><Label htmlFor="a-st">Status</Label><NativeSelect id="a-st" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todos</option><option value="enviado">Enviado ({cont("enviado")})</option><option value="suprimido">Descadastrado ({cont("suprimido")})</option><option value="falha">Falha ({cont("falha")})</option></NativeSelect></div>
        <div className="relative"><Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar placa ou e-mail" className="pl-8" placeholder="Placa ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <Button variant="outline" onClick={exportar} disabled={!linhas.length}><Download className="mr-1 h-4 w-4" />Exportar CSV</Button>
      </Card>
      <p className="text-xs text-muted-foreground">Visível para admin e gerente geral. "Enviado" = aceito pelo serviço de e-mail; uma falha é tentada de novo na próxima rodada diária.</p>
      {q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />
        : q.isLoading ? <CarregandoInline />
        : !linhas.length ? <Card className="p-6 text-center text-sm text-muted-foreground">Nenhum aviso no período.</Card>
        : <Card className="overflow-x-auto p-0"><Table>
            <TableHeader><TableRow><TableHead>Envio</TableHead><TableHead>Placa</TableHead><TableHead>Motivo</TableHead><TableHead>Destinatário</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{pag.itens.map((l) => { const s = STATUS[l.status] ?? { t: l.status, v: "outline" as const }; return (
              <TableRow key={l.id}>
                <TableCell className="whitespace-nowrap">{dh(l.enviado_em)}</TableCell><TableCell><b>{l.placa}</b></TableCell>
                <TableCell>{MOTIVO[l.situacao] ?? l.situacao}<div className="text-xs text-muted-foreground">{l.plano ?? "Preventiva"}</div></TableCell>
                <TableCell className="break-all">{l.email_normalizado}{l.dono_email && l.dono_email !== l.email_normalizado && <div className="text-xs text-muted-foreground">cadastrado por {l.dono_email}</div>}</TableCell>
                <TableCell><Badge variant={s.v}>{s.t}</Badge>{l.erro && <div className="text-xs text-destructive">{l.erro}</div>}</TableCell>
              </TableRow>); })}</TableBody></Table>
            <div className="p-3"><Paginacao {...pag} /></div></Card>}
    </div>
  );
}
