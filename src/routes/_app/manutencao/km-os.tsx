import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { CarregandoInline } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { buscarTodas } from "@/lib/buscar-todas";
import { relatorioKm, ROTULO_TIPO_KM, type OsKmIn, type TipoKm } from "@/lib/km-os";

export const Route = createFileRoute("/_app/manutencao/km-os")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Km rodado por O.S. | Norauto" },
      { name: "description", content: "Relatório por veículo com km de abertura, km de fechamento e distância rodada em cada ordem de serviço." },
      { property: "og:title", content: "Km rodado por O.S. | Norauto" },
      { property: "og:description", content: "Km de abertura, fechamento e distância por O.S., filtrado por período e tipo de manutenção." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const TIPOS = Object.keys(ROTULO_TIPO_KM) as TipoKm[];
const fmtKm = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR"));
const fmtData = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const hoje = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const csvCel = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

function Page() {
  const [de, setDe] = useState(() => `${hoje().slice(0, 4)}-01-01`);
  const [ate, setAte] = useState(hoje);
  const [tipos, setTipos] = useState<TipoKm[]>([]);
  const [busca, setBusca] = useState("");

  const q = useQuery({
    queryKey: ["km-os", de, ate],
    queryFn: async () => {
      const rows = await buscarTodas<Record<string, unknown>>((a, b) => {
        let x = supabase.from("manut_os").select("id,numero,tipo,planos,sinistro,status,aberta_em,concluida_em,km_abertura,km_fechamento,veiculo_id,manut_veiculos(placa,modelo)").neq("status", "cancelada");
        if (de) x = x.gte("aberta_em", `${de}T00:00:00-03:00`);
        if (ate) x = x.lte("aberta_em", `${ate}T23:59:59-03:00`);
        return x.order("aberta_em").order("id").range(a, b) as never;
      });
      return rows.map((r) => { const v = r["manut_veiculos"] as { placa: string | null; modelo: string | null } | null; return { ...(r as unknown as OsKmIn), placa: v?.placa ?? null, modelo: v?.modelo ?? null }; });
    },
  });

  const veiculos = useMemo(() => {
    const r = relatorioKm(q.data ?? [], { tipos });
    const b = busca.trim().toUpperCase().replace(/-/g, "");
    return b ? r.filter((v) => v.placa.toUpperCase().includes(b)) : r;
  }, [q.data, tipos, busca]);
  const pag = usePaginacao(veiculos);
  const totalOs = veiculos.reduce((s, v) => s + v.ordens.length, 0), totalKm = veiculos.reduce((s, v) => s + v.totalRodado, 0);

  const exportar = () => {
    const linhas = [["Placa", "Modelo", "O.S.", "Tipo", "Status", "Abertura", "Conclusão", "Km abertura", "Km fechamento", "Km rodado", "Observação"]];
    for (const v of veiculos) for (const o of v.ordens) linhas.push([v.placa, v.modelo ?? "", String(o.numero), ROTULO_TIPO_KM[o.tipoKm], o.status, fmtData(o.aberta_em), fmtData(o.concluida_em), o.km_abertura == null ? "" : String(o.km_abertura), o.km_fechamento == null ? "" : String(o.km_fechamento), o.rodado == null ? "" : String(o.rodado), o.aviso ?? ""]);
    const blob = new Blob(["\ufeff" + linhas.map((l) => l.map(csvCel).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `km-por-os_${de || "inicio"}_${ate || "hoje"}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[auto_auto_1fr_auto] lg:items-end">
        <div><Label htmlFor="km-de">Abertura de</Label><Input id="km-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><Label htmlFor="km-ate">até</Label><Input id="km-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        <div>
          <Label>Tipo de manutenção</Label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de manutenção">
            {TIPOS.map((t) => { const on = tipos.includes(t); return (
              <Button key={t} size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => setTipos(on ? tipos.filter((x) => x !== t) : [...tipos, t])}>{ROTULO_TIPO_KM[t]}</Button>
            ); })}
          </div>
        </div>
        <Button variant="outline" onClick={exportar} disabled={!totalOs}><Download className="mr-1 h-4 w-4" />Exportar CSV</Button>
        <div className="relative sm:col-span-2 lg:col-span-4"><Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar placa" className="pl-8" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      </Card>

      {q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />
        : q.isLoading ? <CarregandoInline />
        : (
          <>
            <p className="text-sm text-muted-foreground">{veiculos.length} veículo(s) · {totalOs} O.S. · {fmtKm(totalKm)} km rodados (só O.S. com km de abertura e fechamento; canceladas não entram).</p>
            {veiculos.length === 0 ? <Card className="p-6 text-center text-sm text-muted-foreground">Nenhuma O.S. no período e tipos escolhidos.</Card>
              : pag.itens.map((v) => (
                <Card key={v.veiculo_id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <b>{v.placa}{v.modelo ? <span className="font-normal text-muted-foreground"> · {v.modelo}</span> : null}</b>
                    <span className="text-sm">{v.ordens.length} O.S. · <b>{fmtKm(v.totalRodado)} km</b>{v.semKm ? <span className="text-muted-foreground"> · {v.semKm} sem distância</span> : null}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Tipo</TableHead><TableHead>Abertura</TableHead><TableHead>Conclusão</TableHead><TableHead className="text-right">Km abertura</TableHead><TableHead className="text-right">Km fechamento</TableHead><TableHead className="text-right">Km rodado</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {v.ordens.map((o) => (
                          <TableRow key={o.id}>
                            <TableCell>{o.numero}</TableCell><TableCell>{ROTULO_TIPO_KM[o.tipoKm]}</TableCell>
                            <TableCell>{fmtData(o.aberta_em)}</TableCell><TableCell>{fmtData(o.concluida_em)}</TableCell>
                            <TableCell className="text-right">{fmtKm(o.km_abertura)}</TableCell><TableCell className="text-right">{fmtKm(o.km_fechamento)}</TableCell>
                            <TableCell className="text-right">{o.rodado != null ? fmtKm(o.rodado) : <span className="text-xs text-muted-foreground">{o.aviso}</span>}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              ))}
            <Paginacao {...pag} />
          </>
        )}
    </div>
  );
}
