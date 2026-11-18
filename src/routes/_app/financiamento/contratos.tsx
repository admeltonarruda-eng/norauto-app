import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, FilterX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Skeleton } from "@/components/ui/skeleton";
import { brl, dataBr, Pendencia, pct, STATUS_CONTRATO_LABEL, StatusBadge, TIPO_ATIVO_LABEL, useCarteira } from "@/components/financiamento/dados";
import { exportarContratos } from "@/components/financiamento/exportar";
import { diasEntre } from "@/lib/financiamento";

export const Route = createFileRoute("/_app/financiamento/contratos")({
  component: ListaContratos,
  head: () => ({
    meta: [
      { title: "Contratos · Financiamento | Norauto" },
      { name: "description", content: "Lista de contratos de financiamento da frota com saldo calculado × banco, taxa, CET, próximo vencimento e pendências." },
      { property: "og:title", content: "Contratos · Financiamento | Norauto" },
      { property: "og:description", content: "Contratos de financiamento com filtros e exportação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Filtros = { busca: string; banco: string; programa: string; tipo: string; status: string; indexador: string; empresa: string; gravame: string; adimplencia: string; divergencia: string; taxaMin: string; taxaMax: string; prazoMax: string; vencAte: string };
const VAZIO: Filtros = { busca: "", banco: "", programa: "", tipo: "", status: "", indexador: "", empresa: "", gravame: "", adimplencia: "", divergencia: "", taxaMin: "", taxaMax: "", prazoMax: "", vencAte: "" };
const CHAVE = "finan-filtros";

function Filtro({ label, value, onChange, opcoes }: { label: string; value: string; onChange: (v: string) => void; opcoes: [string, string][] }) {
  return (
    <Select value={value || "_"} onValueChange={(v) => onChange(v === "_" ? "" : v)}>
      <SelectTrigger className="h-9 w-full sm:w-40" aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="_">{label}: todos</SelectItem>
        {opcoes.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function ListaContratos() {
  const { contratos, hoje, carregando, erro, empresa, importacoes } = useCarteira();
  const pendentes = importacoes.filter((i) => i.status === "lido").length;
  const [f, setF] = useState<Filtros>(VAZIO);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [abrirFiltros, setAbrirFiltros] = useState(false);
  useEffect(() => { try { const v = localStorage.getItem(CHAVE); if (v) setF({ ...VAZIO, ...JSON.parse(v) }); } catch { /* filtros inválidos */ } }, []);
  const set = (k: keyof Filtros, v: string) => setF((o) => { const n = { ...o, [k]: v }; localStorage.setItem(CHAVE, JSON.stringify(n)); return n; });
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].sort().map((x) => [x, x] as [string, string]);

  const lista = useMemo(() => contratos.filter((c) => {
    const t = f.busca.trim().toLowerCase();
    if (t && ![c.numero, c.credor, ...c.ativos.flatMap((a) => [a.placa, a.chassi, a.modelo, a.descricao])].some((x) => x?.toLowerCase().includes(t))) return false;
    if (f.banco && c.credor !== f.banco) return false;
    if (f.programa && (c.row.programa ?? "") !== f.programa) return false;
    if (f.tipo && !c.ativos.some((a) => a.tipo === f.tipo)) return false;
    if (f.status && c.status !== f.status) return false;
    if (f.indexador && (c.indexador ?? "") !== f.indexador) return false;
    if (f.empresa && c.empresa !== f.empresa) return false;
    if (f.gravame === "sim" && !c.ativos.some((a) => a.gravame)) return false;
    if (f.gravame === "nao" && c.ativos.some((a) => a.gravame)) return false;
    if (f.adimplencia === "atraso" && !c.resumo.emAtraso.parcelas) return false;
    if (f.adimplencia === "em_dia" && c.resumo.emAtraso.parcelas) return false;
    if (f.divergencia === "sim" && !c.divergenciasAbertas) return false;
    if (f.divergencia === "nao" && c.divergenciasAbertas) return false;
    const taxa = (c.resumo.cet ?? c.resumo.taxaTotal) * 100;
    if (f.taxaMin && taxa < Number(f.taxaMin)) return false;
    if (f.taxaMax && taxa > Number(f.taxaMax)) return false;
    if (f.prazoMax && c.resumo.vencimentoFinal && diasEntre(hoje, c.resumo.vencimentoFinal) / 30.4375 > Number(f.prazoMax)) return false;
    if (f.vencAte && !(c.resumo.proximo && c.resumo.proximo.vencimento <= f.vencAte)) return false;
    return true;
  }).sort((a, b) => b.resumo.saldo.total - a.resumo.saldo.total), [contratos, f, hoje]);

  if (erro) return <QueryErrorCard error={erro} />;
  if (carregando) return <Skeleton className="h-64" />;
  const selecionados = lista.filter((c) => sel.has(c.id));
  const total = lista.reduce((s, c) => s + c.resumo.saldo.total, 0);

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3">
        <div className="flex gap-2 sm:hidden">
          <Input className="h-9 flex-1" placeholder="Buscar contrato, placa, chassi…" value={f.busca} onChange={(e) => set("busca", e.target.value)} />
          <Button variant="outline" size="sm" className="h-9" onClick={() => setAbrirFiltros((v) => !v)} aria-expanded={abrirFiltros}>
            Filtros{(() => { const n = (Object.keys(f) as (keyof Filtros)[]).filter((k) => k !== "busca" && f[k]).length; return n ? ` (${n})` : ""; })()}
          </Button>
        </div>
        <div className={`${abrirFiltros ? "space-y-2" : "hidden"} sm:block sm:space-y-2`}>
        <div className="flex flex-wrap gap-2">
          <Input className="hidden h-9 w-64 sm:block" placeholder="Buscar contrato, placa, chassi…" value={f.busca} onChange={(e) => set("busca", e.target.value)} />
          <Filtro label="Banco" value={f.banco} onChange={(v) => set("banco", v)} opcoes={uniq(contratos.map((c) => c.credor))} />
          <Filtro label="Programa" value={f.programa} onChange={(v) => set("programa", v)} opcoes={uniq(contratos.map((c) => c.row.programa))} />
          <Filtro label="Tipo de veículo" value={f.tipo} onChange={(v) => set("tipo", v)} opcoes={Object.entries(TIPO_ATIVO_LABEL)} />
          <Filtro label="Status" value={f.status} onChange={(v) => set("status", v)} opcoes={Object.entries(STATUS_CONTRATO_LABEL)} />
          <Filtro label="Indexador" value={f.indexador} onChange={(v) => set("indexador", v)} opcoes={uniq(contratos.map((c) => c.indexador))} />
          <Filtro label="Empresa" value={f.empresa} onChange={(v) => set("empresa", v)} opcoes={uniq(contratos.map((c) => c.empresa))} />
          <Filtro label="Gravame" value={f.gravame} onChange={(v) => set("gravame", v)} opcoes={[["sim", "Com gravame"], ["nao", "Sem gravame"]]} />
          <Filtro label="Adimplência" value={f.adimplencia} onChange={(v) => set("adimplencia", v)} opcoes={[["em_dia", "Em dia"], ["atraso", "Com atraso"]]} />
          <Filtro label="Divergência" value={f.divergencia} onChange={(v) => set("divergencia", v)} opcoes={[["sim", "Com divergência aberta"], ["nao", "Sem divergência"]]} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Taxa/CET % a.a.</span>
          <Input className="h-9 w-20" inputMode="decimal" placeholder="mín" value={f.taxaMin} onChange={(e) => set("taxaMin", e.target.value)} />
          <Input className="h-9 w-20" inputMode="decimal" placeholder="máx" value={f.taxaMax} onChange={(e) => set("taxaMax", e.target.value)} />
          <span className="text-muted-foreground">Prazo restante até (meses)</span>
          <Input className="h-9 w-20" inputMode="numeric" value={f.prazoMax} onChange={(e) => set("prazoMax", e.target.value)} />
          <span className="text-muted-foreground">Próximo vencimento até</span>
          <Input className="h-9 w-40" type="date" value={f.vencAte} onChange={(e) => set("vencAte", e.target.value)} />
          <Button variant="ghost" size="sm" onClick={() => { setF(VAZIO); localStorage.removeItem(CHAVE); }}><FilterX className="mr-1 h-4 w-4" />Limpar</Button>
        </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{lista.length} contrato(s) · saldo {brl(total)}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!selecionados.length} onClick={() => exportarContratos(selecionados, hoje, "financiamentos-selecionados")}><Download className="mr-1 h-4 w-4" />Exportar selecionados ({selecionados.length})</Button>
          <Button size="sm" variant="outline" disabled={!lista.length} onClick={() => exportarContratos(lista, hoje)}><Download className="mr-1 h-4 w-4" />Exportar lista</Button>
        </div>
      </div>

      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"><Checkbox aria-label="Selecionar todos" checked={lista.length > 0 && selecionados.length === lista.length} onCheckedChange={(v) => setSel(v ? new Set(lista.map((c) => c.id)) : new Set())} /></TableHead>
              <TableHead>Contrato</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Saldo calculado</TableHead>
              <TableHead className="text-right">Saldo banco</TableHead>
              <TableHead className="text-right">Taxa / CET a.a.</TableHead>
              <TableHead>Próximo vencimento</TableHead>
              <TableHead className="text-right">Restam</TableHead>
              <TableHead>Pendências</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.length === 0 && <TableRow><TableCell colSpan={9} className="py-6 text-muted-foreground"><div className="sticky left-0 max-w-[calc(100vw-3rem)] whitespace-normal text-center sm:max-w-none">{contratos.length ? "Nenhum contrato com esses filtros." : <>Nenhum contrato{empresa === "TODAS" ? "" : ` da ${empresa}`} gravado ainda.{pendentes > 0 && <> {pendentes} arquivo(s) aguardando revisão — <Link to="/financiamento/importar" className="text-primary underline">revisar na Importação</Link>.</>}</>}</div></TableCell></TableRow>}
            {lista.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Checkbox aria-label={`Selecionar ${c.numero}`} checked={sel.has(c.id)} onCheckedChange={(v) => setSel((s) => { const n = new Set(s); if (v) n.add(c.id); else n.delete(c.id); return n; })} /></TableCell>
                <TableCell>
                  <Link to="/financiamento/contrato/$id" params={{ id: c.id }} className="font-medium text-primary hover:underline">{c.numero}</Link>
                  <div className="text-xs text-muted-foreground">{c.credor}{c.row.programa ? ` · ${c.row.programa}` : ""}{c.empresa ? ` · ${c.empresa}` : ""}</div>
                  <div className="text-xs text-muted-foreground">{c.ativos.length} bem(ns){c.ativos[0]?.tipo ? ` · ${TIPO_ATIVO_LABEL[c.ativos[0].tipo]}` : ""}</div>
                </TableCell>
                <TableCell><StatusBadge status={c.status} /></TableCell>
                <TableCell className="text-right tabular-nums">{brl(c.resumo.saldo.total)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {brl(c.resumo.saldoBanco)}
                  {c.resumo.diferencaBanco != null && Math.abs(c.resumo.diferencaBanco) >= 1 && <div className="text-xs text-warning-foreground">dif. {brl(c.resumo.diferencaBanco)}</div>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{pct(c.resumo.taxaTotal)}<div className="text-xs text-muted-foreground">CET {pct(c.resumo.cet)}</div></TableCell>
                <TableCell>{c.resumo.proximo ? <>{dataBr(c.resumo.proximo.vencimento)}<div className="text-xs text-muted-foreground tabular-nums">{brl(c.resumo.proximo.total)}</div></> : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{c.resumo.parcelasRestantes}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {!c.ativoCompleto && <Pendencia>Bem sem NF/chassi/placa</Pendencia>}
                    {c.divergenciasAbertas > 0 && <Badge variant="outline" className="border-warning/40 bg-warning/15 text-warning-foreground">{c.divergenciasAbertas} divergência(s)</Badge>}
                    {c.resumo.emAtraso.parcelas > 0 && <Pendencia>{c.resumo.emAtraso.parcelas} em atraso</Pendencia>}
                    {c.resumo.aConfirmar.parcelas > 0 && <Badge variant="outline" className="border-warning/40 bg-warning/15 text-warning-foreground">{c.saldoBancoEm ? "Extrato desatualizado" : "Sem extrato"}</Badge>}
                    {c.ativoCompleto && !c.divergenciasAbertas && !c.resumo.emAtraso.parcelas && !c.resumo.aConfirmar.parcelas && <span className="text-xs text-success">OK</span>}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
