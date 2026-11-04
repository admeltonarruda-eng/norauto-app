import { useQuery } from "@tanstack/react-query";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { corrigirDiarias, type NorautoBmm } from "@/lib/norauto-bmm-pdf";

const brl = (n: number | null | undefined) =>
  (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/**
 * Demonstrativo do BM importado por PDF (modelo Norauto): mostra o boletim salvo na conferência
 * quando a medição não tem rateio por linha QQP/centro de custo.
 */
export function BmPdfDemonstrativo({ measurementId }: { measurementId: string }) {
  const cliente = useQuery({
    queryKey: ["bm-pdf-demonstrativo-cliente", measurementId],
    queryFn: async () => {
      const { data } = await supabase.from("measurements").select("contracts(cnpj, contratada)").eq("id", measurementId).maybeSingle();
      return (data?.contracts ?? null) as { cnpj: string | null; contratada: string | null } | null;
    },
  });
  const { data, isLoading } = useQuery({
    queryKey: ["bm-pdf-demonstrativo", measurementId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bm_ai_reviews")
        .select("id,file_name,created_at,extracted")
        .eq("measurement_id", measurementId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      const r = (data ?? []).find((x) => {
        const e = x.extracted as Partial<NorautoBmm> | null;
        return Array.isArray(e?.itens) && e!.itens.length > 0 && "bmNumero" in (e ?? {});
      });
      if (!r) return null;
      // Boletins importados antes da correção das diárias também passam a contar os dias reais do mês.
      const bmm = structuredClone(r.extracted as unknown as NorautoBmm);
      return { ...r, bmm: corrigirDiarias(bmm) };
    },
  });

  if (isLoading) return <div className="animate-pulse p-6 text-center text-sm text-muted-foreground">Carregando…</div>;
  if (!data) {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground">
        Sem rateios nem boletim importados para esta medição. Use "Importar medição completa" (Excel ou PDF).
      </div>
    );
  }
  const b = data.bmm;
  const soma = b.itens.reduce((s, i) => s + (Number(i.total) || 0), 0);
  const qtd = b.itens.reduce((s, i) => s + (Number(i.quantidade) || 0), 0);
  const resumo = [
    ["Valor do contrato", b.valorContrato],
    ["BMs anteriores", b.bmsAnteriores],
    ["Medição atual", b.medicaoAtual ?? b.totalBm ?? soma],
    ["Total realizado", b.totalRealizado],
    ["Saldo a realizar", b.saldoRealizar],
  ] as const;

  return (
    <div className="space-y-4 p-4">
      <ReportLogosHeader sempreVisivel cnpj={cliente.data?.cnpj} nome={cliente.data?.contratada ?? b.cliente} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Demonstrativo do BM (PDF)</div>
          <div className="text-lg font-semibold text-primary">
            BMM {b.bmNumero || "—"} · {b.cliente || "—"}
          </div>
          <div className="text-sm text-muted-foreground">
            Contrato {b.numeroContrato || "—"}{b.cnpj ? ` · CNPJ ${b.cnpj}` : ""} · {b.mesExecucao || "—"} · período {brDate(b.periodoInicio)} a {brDate(b.periodoFim)}
          </div>
          {b.descricaoServico && <div className="mt-1 text-xs text-muted-foreground">{b.descricaoServico}</div>}
        </div>
        <div className="text-right">
          <div className="text-xs text-muted-foreground">Total do BM</div>
          <div className="text-2xl font-bold tabular-nums">{brl(b.totalBm ?? soma)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {resumo.map(([label, v]) => (
          <div key={label} className="rounded-lg border bg-muted/30 px-3 py-2">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="font-semibold tabular-nums">{v == null ? "—" : brl(v)}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Serviço</TableHead>
              <TableHead>Placa</TableHead>
              <TableHead>Aplicação</TableHead>
              <TableHead className="text-right">Qtd (dias)</TableHead>
              <TableHead className="text-right">Unitário</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {b.itens.map((it, i) => (
              <TableRow key={i}>
                <TableCell className="whitespace-nowrap text-xs">{it.data}</TableCell>
                <TableCell className="text-xs">{it.descricao}</TableCell>
                <TableCell className="font-mono text-xs">{it.placa ?? "—"}</TableCell>
                <TableCell className="text-xs">{it.aplicacao || "—"}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {it.quantidade}
                  {it.quantidadeInformada != null && (
                    <span className="ml-1 text-muted-foreground" title="Quantidade escrita no PDF">(PDF: {it.quantidadeInformada})</span>
                  )}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">{brl(it.valorUnitario)}</TableCell>
                <TableCell className="text-right text-xs font-medium tabular-nums">{brl(it.total)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={4} className="text-xs font-semibold">Total do BM</TableCell>
              <TableCell className="text-right text-xs font-semibold tabular-nums">{qtd}</TableCell>
              <TableCell />
              <TableCell className="text-right text-xs font-semibold tabular-nums">{brl(b.totalBm ?? soma)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      <div className="text-xs text-muted-foreground">
        Importado de {data.file_name ?? "PDF"} em {new Date(data.created_at).toLocaleString("pt-BR")}. Este modelo não traz linha QQP nem centro de custo.
      </div>
    </div>
  );
}
