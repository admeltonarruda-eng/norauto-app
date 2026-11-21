import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ultimoAprovado, medicaoDoCiclo, type MedLike } from "@/lib/auto-measurement";
import { situacaoProximoBmm } from "@/lib/bmm-historico";
import { brl } from "@/lib/panel-filters";
import { buscarTodas } from "@/lib/buscar-todas";

const dt = (s: string | null) => (s ? s.split("-").reverse().join("/") : "—");

/** Por contrato: meses de histórico importados, base atual do robô, próximo fechamento e situação do próximo BMM. */
export function BaseBmmCard() {
  const q = useQuery({
    queryKey: ["painel-bmm-base"],
    queryFn: async () => {
      const hoje = new Date().toISOString().slice(0, 10);
      const [medsData, ciclosData, libsData, ctsData] = await Promise.all([
        buscarTodas((de, ate) => supabase.from("measurements").select("id,contract_id,status,periodo_inicio,periodo_fim,valor_bruto,competencia,origem").order("id").range(de, ate)),
        buscarTodas((de, ate) => supabase.from("billing_cycles").select("id,contract_id,periodo_inicio,periodo_fim,bmm_previsto,bmm_enviado_em,measurement_id").gte("bmm_previsto", hoje).order("bmm_previsto").order("id").range(de, ate)),
        buscarTodas((de, ate) => supabase.from("bm_send_approvals").select("measurement_id,decisao").order("id").range(de, ate)),
        buscarTodas((de, ate) => supabase.from("contracts").select("id,numero_contrato,contratada").order("id").range(de, ate)),
      ]);
      const ciclos = { data: ciclosData }, libs = { data: libsData }, cts = { data: ctsData };
      const ms = medsData as (MedLike & { contract_id: string })[];
      const ids = [...new Set(ms.filter((m) => m.origem === "historico").map((m) => m.contract_id))];
      return ids.map((cid) => {
        const doC = ms.filter((m) => m.contract_id === cid);
        const base = ultimoAprovado(doC);
        const ciclo = (ciclos.data ?? []).find((c) => c.contract_id === cid) ?? null;
        const med = ciclo ? medicaoDoCiclo(ciclo, doC) : null;
        const liberado = !!med && (libs.data ?? []).some((l) => l.measurement_id === med.id && l.decisao === "aprovado");
        const c = (cts.data ?? []).find((x) => x.id === cid);
        return {
          cid, contrato: c?.numero_contrato ?? "—", cliente: c?.contratada ?? "—",
          historico: doC.filter((m) => m.origem === "historico").length, base,
          proximo: ciclo?.bmm_previsto ?? null,
          situacao: ciclo ? situacaoProximoBmm({ enviado: !!ciclo.bmm_enviado_em, medicaoStatus: med?.status ?? null, liberado }) : "sem fechamento previsto",
        };
      });
    },
  });
  return (
    <Card className="space-y-3 p-4">
      <div>
        <div className="font-semibold">Base para os próximos BMMs</div>
        <p className="text-xs text-muted-foreground">Contratos com histórico importado: o robô gera o rascunho do mês com as linhas do QQP da última medição aprovada, 5 dias antes do fechamento.</p>
      </div>
      {q.isPending ? <Carregando /> : q.isError ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : !q.data.length ? (
        <EstadoVazio texto="Nenhum histórico de BMM importado ainda. Use o modo histórico em Importar BMs em lote." />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Contrato</TableHead><TableHead>Meses importados</TableHead><TableHead>Base atual</TableHead><TableHead>Próximo fechamento</TableHead><TableHead>Próximo BMM</TableHead></TableRow></TableHeader>
            <TableBody>
              {q.data.map((r) => (
                <TableRow key={r.cid}>
                  <TableCell className="text-xs"><div className="font-medium">{r.contrato}</div><div className="text-muted-foreground">{r.cliente}</div></TableCell>
                  <TableCell className="text-xs tabular-nums">{r.historico}</TableCell>
                  <TableCell className="text-xs">{r.base ? `${r.base.competencia ?? "—"} · ${brl(Number(r.base.valor_bruto))}` : "—"}</TableCell>
                  <TableCell className="text-xs">{dt(r.proximo)}</TableCell>
                  <TableCell className="text-xs">{r.situacao}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
