import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Play, Link2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { executarRegrasRobo } from "@/lib/robo/integridade.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";

const TIPOS: Record<string, string> = {
  registro_orfao: "Registro órfão", duplicidade: "Duplicidade", campo_nulo_critico: "Campo crítico vazio", valor_fora_dominio: "Valor fora do previsto",
  divergencia_entre_tabelas: "Divergência entre tabelas", consulta_lenta: "Consulta lenta", tabela_sem_uso: "Tabela sem uso",
  crescimento_anormal: "Crescimento anormal", indice_ausente_suspeito: "Índice ausente", inconsistencia_status: "Situação inconsistente",
};
const STATUS = ["aberto", "observando", "resolvido", "descartado"];
type Sinal = { id: number; tabela: string; tipo_sinal: string; metrica: string | null; valor: number | null; baseline: number | null; desvio: number | null; severidade: number; status: string; evidencia: Record<string, unknown>; ultima_ocorrencia: string; robo_feature_registry: { nome: string } | null };
type Regra = { id: string; nome: string; tabela: string; tipo_sinal: string; ativa: boolean; limiar: number | null; ultima_execucao: string | null; ultimo_erro: string | null };
const num = (v: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR"));

export function Integridade() {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState("todos");
  const [status, setStatus] = useState("aberto");
  const [rodando, setRodando] = useState<string | null>(null);
  const [verRegras, setVerRegras] = useState(false);

  const q = useQuery({
    queryKey: ["robo-integridade"],
    queryFn: async () => {
      const [s, r] = await Promise.all([
        supabase.from("robo_db_signals").select("id,tabela,tipo_sinal,metrica,valor,baseline,desvio,severidade,status,evidencia,ultima_ocorrencia,robo_feature_registry(nome)").order("severidade", { ascending: false }).order("ultima_ocorrencia", { ascending: false }).limit(2000),
        supabase.from("robo_integrity_rules").select("id,nome,tabela,tipo_sinal,ativa,limiar,ultima_execucao,ultimo_erro").order("tipo_sinal").order("nome"),
      ]);
      if (s.error) throw s.error; if (r.error) throw r.error;
      return { sinais: (s.data ?? []) as unknown as Sinal[], regras: (r.data ?? []) as Regra[] };
    },
  });
  const sinais = useMemo(() => (q.data?.sinais ?? []).filter((s) => (tipo === "todos" || s.tipo_sinal === tipo) && (status === "todos" || s.status === status)), [q.data, tipo, status]);
  const pag = usePaginacao(sinais);
  const abertos = (q.data?.sinais ?? []).filter((s) => s.status === "aberto" || s.status === "observando");
  const regras = q.data?.regras ?? [];
  const pagR = usePaginacao(regras);

  async function reprocessar() {
    const ativas = regras.filter((r) => r.ativa);
    let falhas = 0;
    try {
      for (let i = 0; i < ativas.length; i += 30) {
        setRodando(`${Math.min(i + 30, ativas.length)}/${ativas.length}`);
        const fim = i + 30 >= ativas.length;
        const r = await executarRegrasRobo({ data: { ids: ativas.slice(i, i + 30).map((x) => x.id), cruzar: fim } });
        falhas += r.falhas;
      }
    } catch (e) { toast.error((e as Error).message); }
    setRodando(null);
    toast[falhas ? "warning" : "success"](`${ativas.length} verificações executadas${falhas ? ` · ${falhas} com falha (veja nas regras)` : ""}.`);
    void qc.invalidateQueries({ queryKey: ["robo-integridade"] });
  }
  async function ajustar(r: Regra, p: Partial<Regra>) {
    const { error } = await supabase.from("robo_integrity_rules").update(p).eq("id", r.id);
    if (error) return toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["robo-integridade"] });
  }
  async function mudarStatus(s: Sinal, novo: string) {
    const { error } = await supabase.from("robo_db_signals").update({ status: novo }).eq("id", s.id);
    if (error) return toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["robo-integridade"] });
  }

  if (q.isLoading) return <Carregando />;
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[5, 4, 3, 2, 1].map((sv) => (
          <Card key={sv} className="p-3"><p className="text-xs text-muted-foreground">Severidade {sv}</p><p className="text-2xl font-semibold">{abertos.filter((s) => s.severidade === sv).length}</p></Card>
        ))}
      </div>
      <Card className="flex flex-wrap items-end gap-3 p-3">
        <div><Label>Tipo de sinal</Label><NativeSelect value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="todos">Todos</option>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
        <div><Label>Status</Label><NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}><option value="todos">Todos</option>{STATUS.map((s) => <option key={s} value={s}>{s}</option>)}</NativeSelect></div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setVerRegras((v) => !v)}>{verRegras ? "Ver sinais" : `Regras (${regras.length})`}</Button>
          <Button onClick={reprocessar} disabled={!!rodando}><Play className="mr-1 h-4 w-4" />{rodando ? `Verificando ${rodando}…` : "Reprocessar verificações"}</Button>
        </div>
      </Card>
      {verRegras ? (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>Regra</TableHead><TableHead>Tipo</TableHead><TableHead>Última execução</TableHead><TableHead className="text-right">Limiar</TableHead><TableHead>Ativa</TableHead></TableRow></TableHeader>
            <TableBody>{pagR.itens.map((r) => (
              <TableRow key={r.id}>
                <TableCell><div className="font-medium">{r.nome}</div>{r.ultimo_erro && <div className="text-xs text-destructive">Falha: {r.ultimo_erro}</div>}</TableCell>
                <TableCell>{TIPOS[r.tipo_sinal] ?? r.tipo_sinal}</TableCell>
                <TableCell>{r.ultima_execucao ? new Date(r.ultima_execucao).toLocaleString("pt-BR") : "—"}</TableCell>
                <TableCell className="text-right">{r.tipo_sinal === "registro_orfao" || r.tipo_sinal === "duplicidade" || r.tipo_sinal === "valor_fora_dominio" ? "—" :
                  <Input aria-label={`Limiar de ${r.nome}`} type="number" className="ml-auto h-8 w-24 text-right" defaultValue={r.limiar ?? ""} onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== r.limiar) void ajustar(r, { limiar: v }); }} />}</TableCell>
                <TableCell><Switch aria-label={`Ativar ${r.nome}`} checked={r.ativa} onCheckedChange={(v) => ajustar(r, { ativa: v })} /></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
          <Paginacao {...pagR} />
        </Card>
      ) : !sinais.length ? <EstadoVazio texto="Nenhum sinal encontrado." dica="Use “Reprocessar verificações” para rodar as regras agora." /> : (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>Tabela</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Baseline</TableHead><TableHead className="text-right">Desvio</TableHead><TableHead className="text-right">Severidade</TableHead><TableHead>Funcionalidade</TableHead><TableHead>Comportamento</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{pag.itens.map((s) => (
              <TableRow key={s.id}>
                <TableCell><div className="font-medium">{s.tabela}</div><div className="text-xs text-muted-foreground">{s.metrica}</div></TableCell>
                <TableCell>{TIPOS[s.tipo_sinal] ?? s.tipo_sinal}</TableCell>
                <TableCell className="text-right">{num(s.valor)}</TableCell>
                <TableCell className="text-right">{num(s.baseline)}</TableCell>
                <TableCell className="text-right">{s.desvio == null ? "—" : `${s.desvio}%`}</TableCell>
                <TableCell className="text-right"><Badge variant={s.severidade >= 4 ? "destructive" : "secondary"}>{s.severidade}</Badge></TableCell>
                <TableCell>{s.robo_feature_registry?.nome ?? "—"}</TableCell>
                <TableCell>{s.evidencia?.["cruzamento"] ? <Badge variant="destructive"><Link2 className="mr-1 h-3 w-3" />sim · {String(s.evidencia["eventos_erro"])} erro(s)</Badge> : "não"}</TableCell>
                <TableCell><NativeSelect aria-label="Status do sinal" value={s.status} onChange={(e) => mudarStatus(s, e.target.value)}>{STATUS.map((x) => <option key={x} value={x}>{x}</option>)}</NativeSelect></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
          <Paginacao {...pag} />
        </Card>
      )}
    </div>
  );
}
