import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Play } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { NOME_ROTULO, type Rotulo } from "@/lib/revisao-preco/decisao";
import type { ResultadoCaso } from "@/lib/revisao-preco/aprendizado";
import { alternarCaso, ativarProposta, descartarProposta, obterRegressao, rodarSuiteRegressao } from "@/lib/revisao-preco/aprendizado.functions";

type R = Record<string, unknown>;
interface Exec { execucao_id: string; engine_versao: string; total: number; mudaram: number; acertos_atual: number; acertos_proposta: number | null; resultados: ResultadoCaso[] }
const dh = (s: unknown) => new Date(String(s)).toLocaleString("pt-BR");

export function Regressao() {
  const fn = useServerFn(obterRegressao), fnRodar = useServerFn(rodarSuiteRegressao), fnAtivar = useServerFn(ativarProposta), fnDesc = useServerFn(descartarProposta), fnCaso = useServerFn(alternarCaso);
  const q = useQuery({ queryKey: ["rp-regressao"], queryFn: async () => JSON.parse(await fn()) as { casos: R[]; propostas: R[]; execucoes: R[]; versoes: R[] } });
  const [ocupado, setOcupado] = useState<string | null>(null); const [ult, setUlt] = useState<Exec | null>(null);
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Carregando cartao />;
  const d = q.data; const versao = String(d.versoes[0]?.["versao"] ?? "—");
  const acao = async (k: string, f: () => Promise<unknown>, ok: string) => { setOcupado(k); try { await f(); toast.success(ok); q.refetch(); } catch (e) { toast.error((e as Error).message); } finally { setOcupado(null); } };
  const rodar = (proposta_id: string | null) => acao(proposta_id ?? "suite", async () => setUlt(JSON.parse(await fnRodar({ data: { proposta_id } })) as Exec), "Suíte executada.");
  const testada = (id: string) => d.execucoes.some((e) => e["proposta_id"] === id && e["engine_versao"] === versao);
  const pend = d.propostas.filter((p) => p["status"] === "pendente");
  const ativos = d.casos.filter((c) => c["ativo"]).length;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-sm"><div>Motor atual: <span className="font-semibold">{versao}</span></div><div className="text-muted-foreground">{ativos} casos ativos de {d.casos.length}</div></div>
        <Button onClick={() => rodar(null)} disabled={!!ocupado}>{ocupado === "suite" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Rodar suíte</Button>
      </Card>
      {ult && <Card className="space-y-2 p-4">
        <h3 className="text-sm font-semibold">Última execução ({ult.engine_versao})</h3>
        <p className="text-sm">{ult.total} casos · <span className={ult.mudaram ? "font-semibold text-destructive" : ""}>{ult.mudaram} mudaram de decisão</span> em relação à {ult.acertos_proposta != null ? "versão atual" : "execução anterior"} · acertos atuais {ult.acertos_atual}/{ult.total}{ult.acertos_proposta != null ? ` · com a proposta ${ult.acertos_proposta}/${ult.total}` : ""}</p>
        {ult.resultados.length > 0 && <Table><TableHeader><TableRow><TableHead>Caso</TableHead><TableHead>Esperado</TableHead><TableHead>Atual</TableHead><TableHead>Proposta</TableHead><TableHead>Anterior</TableHead></TableRow></TableHeader>
          <TableBody>{ult.resultados.map((r) => <TableRow key={r.caso_id} className={r.mudou ? "bg-warning-subtle" : ""}><TableCell className="font-mono text-xs">{r.caso_id.slice(0, 8)}</TableCell><TableCell>{r.esperado}</TableCell><TableCell>{r.atual}</TableCell><TableCell>{r.proposta ?? "—"}</TableCell><TableCell>{r.anterior ?? "—"}</TableCell></TableRow>)}</TableBody></Table>}
      </Card>}
      <Card className="p-4">
        <h3 className="mb-2 text-sm font-semibold">Propostas pendentes</h3>
        {!pend.length ? <p className="text-sm text-muted-foreground">Nenhuma. Crie propostas na tela de Calibração.</p> : <ul className="space-y-2">{pend.map((p) => { const id = String(p["id"]); const ok = testada(id); return (
          <li key={id} className="flex flex-wrap items-center gap-2 rounded border p-2 text-sm">
            <span className="font-medium">{String(p["codigo"])}</span><span>{String(p["pontos_antes"])} → {String(p["pontos_depois"])}</span><span className="text-muted-foreground">{String(p["motivo"])}</span>
            {ok ? <Badge variant="secondary">Suíte rodada</Badge> : <Badge variant="outline">Falta rodar a suíte</Badge>}
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => rodar(id)}>{ocupado === id && <Loader2 className="h-4 w-4 animate-spin" />}Rodar suíte</Button>
              <Button size="sm" disabled={!ok || !!ocupado} onClick={() => acao(id, () => fnAtivar({ data: { id } }), "Regra ativada; nova versão do motor criada.")}>Ativar</Button>
              <Button size="sm" variant="ghost" disabled={!!ocupado} onClick={() => acao(id, () => fnDesc({ data: { id } }), "Proposta descartada.")}>Descartar</Button>
            </div>
          </li>); })}</ul>}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4"><h3 className="mb-2 text-sm font-semibold">Versões do motor</h3><ul className="space-y-1 text-sm">{d.versoes.map((v) => <li key={String(v["numero"])}><span className="font-medium">{String(v["versao"])}</span> <span className="text-muted-foreground">· {dh(v["created_at"])} · {String(v["motivo"])}</span></li>)}</ul></Card>
        <Card className="p-4"><h3 className="mb-2 text-sm font-semibold">Casos de regressão</h3>{!d.casos.length ? <EstadoVazio texto="Ainda não há casos." dica="Cada decisão humana rotulada na fila vira um caso automaticamente." /> :
          <ul className="max-h-96 space-y-1 overflow-auto text-sm">{d.casos.map((c) => { const id = String(c["id"]); return <li key={id} className="flex items-center gap-2"><span>{NOME_ROTULO[c["rotulo"] as Rotulo] ?? String(c["rotulo"])}</span><span className="text-muted-foreground">→ {String(c["decisao_esperada"])} · {dh(c["created_at"])}</span>
            <Button size="sm" variant="ghost" className="ml-auto" disabled={!!ocupado} onClick={() => acao(id, () => fnCaso({ data: { id, ativo: !c["ativo"] } }), "Caso atualizado.")}>{c["ativo"] ? "Desativar" : "Reativar"}</Button></li>; })}</ul>}</Card>
      </div>
    </div>
  );
}
