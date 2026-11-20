import { createFileRoute } from "@tanstack/react-router";
import { CarregandoInline } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { REGRAS_TEXTO, ROTULO_ACAO, type AcaoReuso, type Motivo } from "@/lib/os-reuso";
import { resumoReusoPorPlano, type DecisaoHist } from "@/lib/reuso-historico";

export const Route = createFileRoute("/_app/manutencao/reuso")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Reuso de planos e aprovações | Norauto" },
      { name: "description", content: "Quais planos de manutenção tiveram orçamento reaproveitado, em quais O.S., e o histórico de aprovações de orçamento." },
      { property: "og:title", content: "Reuso de planos e aprovações | Norauto" },
      { property: "og:description", content: "Acompanhe o reaproveitamento de orçamentos por plano e as aprovações das O.S." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type VeicOs = { numero: number; planos: string[] | null; veiculo: { placa: string; modelo: string | null } | null } | null;
type DecisaoRow = Omit<DecisaoHist, "os_numero" | "placa"> & { motivos: Motivo[] | null; os: VeicOs };
type AprovacaoRow = {
  id: string; os_id: string; fornecedor: string | null; aprovacao: string | null; total: number | null; oc_numero: string | null; justificativa: string | null;
  usuario_nome: string | null; created_at: string; qtd_itens: number | null; os: VeicOs; orc: { reuso_origem_numero: number | null } | null;
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const PERIODOS: Record<string, string> = { "30": "Últimos 30 dias", "90": "Últimos 90 dias", "365": "Últimos 12 meses", todos: "Todo o histórico" };

function Page() {
  const [busca, setBusca] = useState("");
  const [periodo, setPeriodo] = useState("todos");
  const decisoes = useQuery({
    queryKey: ["manut-reuso-historico"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_reuso_decisoes")
        .select("id,os_id,origem_os_id,origem_orcamento_id,origem_numero,chave,fornecedor,decisao,acao,motivos,justificativa,valor,usuario_nome,created_at,os:manut_os!manut_os_reuso_decisoes_os_id_fkey(numero,planos,veiculo:manut_veiculos(placa,modelo))")
        .order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []) as unknown as DecisaoRow[];
    },
  });
  const aprovacoes = useQuery({
    queryKey: ["manut-aprovacoes-historico"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_compra_historico")
        .select("id,os_id,fornecedor,aprovacao,total,oc_numero,justificativa,usuario_nome,created_at,qtd_itens,os:manut_os!manut_os_compra_historico_os_id_fkey(numero,planos,veiculo:manut_veiculos(placa,modelo)),orc:manut_os_orcamentos!manut_os_compra_historico_orcamento_id_fkey(reuso_origem_numero)")
        .eq("acao", "aprovado").order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []) as unknown as AprovacaoRow[];
    },
  });
  const desde = periodo === "todos" ? "" : new Date(Date.now() - Number(periodo) * 86_400_000).toISOString();
  const termo = busca.trim().toUpperCase();
  const casa = (os: VeicOs, extra: string) => !termo || `${os?.numero ?? ""} ${os?.veiculo?.placa ?? ""} ${os?.veiculo?.modelo ?? ""} ${(os?.planos ?? []).join(" ")} ${extra}`.toUpperCase().includes(termo);
  const decs = useMemo(() => (decisoes.data ?? []).filter((d) => d.created_at >= desde && casa(d.os, `${d.chave} ${d.fornecedor ?? ""}`)), [decisoes.data, desde, termo]);
  const aprs = useMemo(() => (aprovacoes.data ?? []).filter((a) => a.created_at >= desde && casa(a.os, `${a.fornecedor ?? ""} ${a.oc_numero ?? ""}`)), [aprovacoes.data, desde, termo]);
  const resumo = useMemo(() => resumoReusoPorPlano(decs.map((d) => ({ ...d, os_numero: d.os?.numero ?? null, placa: d.os?.veiculo?.placa ?? null }))), [decs]);
  if (decisoes.error) return <QueryErrorCard error={decisoes.error} onRetry={() => decisoes.refetch()} />;
  if (aprovacoes.error) return <QueryErrorCard error={aprovacoes.error} onRetry={() => aprovacoes.refetch()} />;
  const valendo = resumo.reduce((s, r) => s + r.osComReuso.length, 0);
  const valor = resumo.reduce((s, r) => s + r.valorReaproveitado, 0);
  const excecoes = resumo.reduce((s, r) => s + r.desfeitos + r.descartados, 0);
  return (
    <div className="space-y-3">
      <Card className="p-4 text-sm text-muted-foreground">
        Reaproveitamento de orçamento em 30 dias (mesmo modelo + mesmo plano) e as aprovações de orçamento das O.S. Tudo vem do registro de decisões: nada é apagado, desfeitos e descartes ficam visíveis.
      </Card>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="O.S., placa, modelo, plano ou fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" /></div>
        <Select value={periodo} onValueChange={setPeriodo}><SelectTrigger className="w-full sm:w-52" aria-label="Período"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(PERIODOS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Card className="p-3"><div className="text-xs text-muted-foreground">Planos com reuso</div><div className="text-2xl font-bold">{resumo.filter((r) => r.osComReuso.length).length}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">O.S. com reuso valendo</div><div className="text-2xl font-bold">{valendo}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Valor reaproveitado</div><div className="text-2xl font-bold">{brl(valor)}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Desfeitos / descartados</div><div className="text-2xl font-bold">{excecoes}</div></Card>
      </div>

      <Card className="p-4">
        <h3 className="font-semibold">Planos reaproveitados</h3>
        <p className="mb-2 text-xs text-muted-foreground">Cada linha é um modelo + plano. "O.S. com reuso" mostra onde o reaproveitamento ficou valendo e de qual O.S. veio.</p>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Modelo · plano</TableHead><TableHead>O.S. com reuso</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Exceções</TableHead><TableHead>Regra em vigor</TableHead></TableRow></TableHeader>
            <TableBody>
              {resumo.map((r) => (
                <TableRow key={r.chave}>
                  <TableCell className="text-xs"><div className="font-medium">{r.modelo}</div><div className="flex flex-wrap gap-1 pt-1">{r.planos.map((p) => <Badge key={p} variant="secondary">{p}</Badge>)}</div></TableCell>
                  <TableCell className="text-xs">{r.osComReuso.length ? r.osComReuso.map((o) => <div key={o.os_id}>nº {o.numero ?? "—"}{o.placa ? ` · ${o.placa}` : ""} ← nº {o.origem_numero ?? "—"} <span className="text-muted-foreground">({ROTULO_ACAO[o.acao].toLowerCase()})</span></div>) : <span className="text-muted-foreground">nenhuma valendo</span>}</TableCell>
                  <TableCell className="text-right text-xs">{brl(r.valorReaproveitado)}</TableCell>
                  <TableCell className="text-xs">{r.desfeitos} desfeito(s) · {r.descartados} descartado(s)</TableCell>
                  <TableCell className="max-w-xs text-xs">{r.fornecedores.map((f) => <div key={f.nome}><span className="font-medium">{f.nome}:</span> {f.regra}</div>)}</TableCell>
                </TableRow>
              ))}
              {!resumo.length && <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">{decisoes.isLoading ? <CarregandoInline /> : "Nenhum reaproveitamento no período."}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="font-semibold">Histórico de decisões de reuso</h3>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>O.S.</TableHead><TableHead>Origem</TableHead><TableHead>Decisão</TableHead><TableHead>Justificativa</TableHead><TableHead>Quem</TableHead></TableRow></TableHeader>
            <TableBody>
              {decs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="whitespace-nowrap text-xs">{dataHora(d.created_at)}</TableCell>
                  <TableCell className="text-xs">nº {d.os?.numero ?? "—"}<div className="text-muted-foreground">{d.os?.veiculo?.placa ?? ""} · {(d.os?.planos ?? []).join(", ")}</div></TableCell>
                  <TableCell className="text-xs">{d.origem_numero ? `nº ${d.origem_numero}` : "—"}<div className="text-muted-foreground">{d.fornecedor ?? ""}{d.valor != null ? ` · ${brl(Number(d.valor))}` : ""}</div></TableCell>
                  <TableCell><Badge variant={d.acao === "descartado" || d.acao === "desfeito" ? "outline" : "default"}>{ROTULO_ACAO[d.acao as AcaoReuso] ?? d.acao}</Badge></TableCell>
                  <TableCell className="max-w-sm text-xs">{d.justificativa ?? "—"}
                    {(d.motivos ?? []).length > 0 && <details className="mt-1"><summary className="cursor-pointer text-muted-foreground">Critérios ({d.motivos!.length})</summary>
                      <ul className="ml-4 list-disc">{d.motivos!.map((m, i) => <li key={i} className={m.efeito === "descartar" ? "text-destructive" : m.efeito === "confirmar" || m.efeito === "aviso" ? "text-warning" : ""}>{m.texto}</li>)}</ul></details>}
                  </TableCell>
                  <TableCell className="text-xs">{d.usuario_nome ?? "sistema"}</TableCell>
                </TableRow>
              ))}
              {!decs.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">{decisoes.isLoading ? <CarregandoInline /> : "Nenhuma decisão no período."}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="font-semibold">Aprovações de orçamento</h3>
        <p className="mb-2 text-xs text-muted-foreground">Cada aprovação de compra das O.S., com o plano, o fornecedor, o valor e se veio de reaproveitamento.</p>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>O.S. · plano</TableHead><TableHead>Fornecedor · OC</TableHead><TableHead>Aprovação</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Quem</TableHead></TableRow></TableHeader>
            <TableBody>
              {aprs.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="whitespace-nowrap text-xs">{dataHora(a.created_at)}</TableCell>
                  <TableCell className="text-xs">nº {a.os?.numero ?? "—"} · {a.os?.veiculo?.placa ?? ""}<div className="text-muted-foreground">{(a.os?.planos ?? []).join(", ") || "corretiva"}</div></TableCell>
                  <TableCell className="text-xs">{a.fornecedor ?? "—"}{a.oc_numero ? <div className="text-muted-foreground">{a.oc_numero}</div> : null}</TableCell>
                  <TableCell className="text-xs">{a.aprovacao === "parcial" ? "Parcial" : "Completa"}{a.orc?.reuso_origem_numero ? <Badge variant="secondary" className="ml-1">reuso da nº {a.orc.reuso_origem_numero}</Badge> : null}{a.justificativa ? <div className="text-muted-foreground">{a.justificativa}</div> : null}</TableCell>
                  <TableCell className="text-right text-xs">{a.total != null ? brl(Number(a.total)) : "—"}</TableCell>
                  <TableCell className="text-xs">{a.usuario_nome ?? "—"}</TableCell>
                </TableRow>
              ))}
              {!aprs.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">{aprovacoes.isLoading ? <CarregandoInline /> : "Nenhuma aprovação no período."}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="p-4 text-xs">
        <h3 className="mb-1 text-sm font-semibold">Regras do reaproveitamento</h3>
        <ul className="ml-4 list-disc space-y-0.5 text-muted-foreground">{REGRAS_TEXTO.map((t) => <li key={t}>{t}</li>)}</ul>
      </Card>
    </div>
  );
}
