import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { conferirBmm, valorDoBmm, type NorautoBmm } from "@/lib/norauto-bmm-pdf";
import type { ContratoLote } from "@/lib/bm-lote";
import { ligarItensQqp, situacaoHistorico, type QqpHist } from "@/lib/bmm-historico";
import { registrarEventoLote } from "@/lib/bm-lote-historico";
import { brl } from "@/lib/panel-filters";

export type ArquivoHistorico = { key: string; nome: string; sha: string; bmm: NorautoBmm; contractId: string | null; competencia: string | null };

const hojeIso = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const normNum = (x?: string | null) => (x ?? "").replace(/\D/g, "").replace(/^0+/, "");

/** BMMs de meses já faturados entram como medição aprovada (com itens do QQP) para servir de base ao robô. */
export function BmmHistoricoLote({ arquivos, contratos, loteId }: { arquivos: ArquivoHistorico[]; contratos: ContratoLote[]; loteId: string }) {
  const qc = useQueryClient();
  const [feitos, setFeitos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const cids = useMemo(() => [...new Set(arquivos.map((a) => a.contractId).filter((x): x is string => !!x))].sort(), [arquivos]);

  const base = useQuery({
    queryKey: ["bmm-historico-base", cids],
    enabled: cids.length > 0,
    queryFn: async () => {
      const [qqp, meds, evs, fil] = await Promise.all([
        supabase.from("qqp_items").select("id,contract_id,linha,descricao,preco_unitario,preco_unitario_aditivo,vigencia_competencia").in("contract_id", cids),
        supabase.from("measurements").select("id,contract_id,competencia,status,measurement_items(id)").in("contract_id", cids),
        supabase.from("bm_lote_eventos").select("arquivo_sha256,contract_id,detalhe").in("contract_id", cids).eq("acao", "lancado"),
        supabase.from("filiais").select("cnpj"),
      ]);
      for (const r of [qqp, meds, evs, fil]) if (r.error) throw r.error;
      return { qqp: qqp.data ?? [], meds: meds.data ?? [], evs: evs.data ?? [], cnpjs: (fil.data ?? []).map((f) => f.cnpj) };
    },
  });

  const linhas = useMemo(() => arquivos.map((a) => {
    const contrato = contratos.find((c) => c.id === a.contractId) ?? null;
    const d = base.data;
    const qqp = (d?.qqp ?? []).filter((q) => q.contract_id === a.contractId) as QqpHist[];
    const lig = ligarItensQqp(a.bmm.itens, qqp, a.competencia);
    const doMes = (d?.meds ?? []).filter((m) => m.contract_id === a.contractId && m.status !== "rejeitado" && (m.competencia ?? "").toUpperCase() === (a.competencia ?? "").toUpperCase());
    const med = doMes[0] ? { status: doMes[0].status as string, temItens: (doMes[0].measurement_items ?? []).length > 0 } : null;
    const jaLancado = (d?.evs ?? []).some((e) => e.contract_id === a.contractId && (e.arquivo_sha256 === a.sha ||
      (!!normNum(a.bmm.bmNumero) && normNum(/BMM Norauto\s+([\d/]+)/.exec(e.detalhe ?? "")?.[1]) === normNum(a.bmm.bmNumero))));
    const achados = contrato ? conferirBmm(a.bmm, { cnpjsNorauto: d?.cnpjs ?? [], numeroContrato: contrato.numero_contrato, codSap: contrato.cod_sap, cnpj: contrato.cnpj }) : [];
    const total = valorDoBmm(a.bmm);
    const s = situacaoHistorico({
      contractId: a.contractId, competencia: a.competencia, periodoFim: a.bmm.periodoFim, hoje: hojeIso(),
      criticas: achados.filter((x) => x.severidade === "critica").length, naoLigados: lig.naoLigados.length, itens: lig.itens, totalBmm: total,
      medicaoMes: doMes.length > 1 ? { status: "duplicada", temItens: true } : med, jaLancado,
    });
    return { a, contrato, lig, total, s };
  }), [arquivos, contratos, base.data]);

  const prontos = linhas.filter((l) => l.s.pronto && !feitos[l.a.key]);

  const importar = async () => {
    setEnviando(true);
    let ok = 0;
    for (const l of prontos) {
      const { a } = l;
      const { data: mid, error } = await supabase.rpc("importar_bmm_historico", {
        _contract_id: a.contractId!, _competencia: a.competencia!, _periodo_inicio: a.bmm.periodoInicio ?? a.bmm.periodoFim!, _periodo_fim: a.bmm.periodoFim!,
        _arquivo: a.nome, _bm_numero: a.bmm.bmNumero || "", _itens: l.lig.itens.map((i) => ({ qqp_item_id: i.qqp_item_id, quantidade: i.quantidade, valor: i.valor })),
      });
      if (error) {
        toast.error(`${a.nome}: ${error.message}`);
        void registrarEventoLote({ lote_id: loteId, arquivo_nome: a.nome, arquivo_sha256: a.sha, tipo_documento: "bmm_pdf", acao: "falhou", contract_id: a.contractId, competencia: a.competencia, detalhe: `Histórico: ${error.message}` });
        continue;
      }
      ok++;
      setFeitos((f) => ({ ...f, [a.key]: String(mid) }));
      void registrarEventoLote({ lote_id: loteId, arquivo_nome: a.nome, arquivo_sha256: a.sha, tipo_documento: "bmm_pdf", acao: "lancado", contract_id: a.contractId, measurement_id: String(mid), competencia: a.competencia, valor: l.total, detalhe: `BMM Norauto ${a.bmm.bmNumero || ""} (histórico aprovado)` });
      window.__lovableEvents?.track?.("project.bmm_historico_importado", { linhas: l.lig.itens.length });
    }
    setEnviando(false);
    void qc.invalidateQueries({ queryKey: ["bmm-historico-base"] });
    void qc.invalidateQueries({ queryKey: ["lote-meds"] });
    void qc.invalidateQueries({ queryKey: ["bm-lote-eventos"] });
    if (ok) toast.success(`${ok} BMM(s) entraram como histórico aprovado. Eles passam a servir de base para os próximos.`);
  };

  if (!arquivos.length) return null;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-semibold"><History className="h-4 w-4 text-primary" />Histórico de BMMs (meses já faturados)</div>
          <p className="text-xs text-muted-foreground">Cada BMM vira a medição aprovada do mês, com as linhas do QQP. Não envia e-mail. Fica registrado no histórico de status.</p>
        </div>
        <Button disabled={enviando || !prontos.length} onClick={importar}>
          {enviando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}Importar {prontos.length} como histórico
        </Button>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Contrato</TableHead><TableHead>Mês</TableHead><TableHead>Linhas QQP</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
          <TableBody>
            {linhas.map(({ a, contrato, lig, total, s }) => (
              <TableRow key={a.key}>
                <TableCell className="max-w-[14rem] truncate text-xs">{a.nome}</TableCell>
                <TableCell className="text-xs">{contrato?.numero_contrato ?? "—"}</TableCell>
                <TableCell className="text-xs">{a.competencia ?? "—"}</TableCell>
                <TableCell className="text-xs">{lig.itens.map((i) => `${i.linha} (${i.quantidade})`).join(", ") || "—"}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{brl(total)}</TableCell>
                <TableCell className="text-xs">
                  {feitos[a.key] ? <Badge className="bg-success text-success-foreground">Histórico aprovado</Badge>
                    : base.isLoading ? "Conferindo…"
                    : <span className={s.pronto ? "text-success" : "text-muted-foreground"}>{s.motivo}</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
