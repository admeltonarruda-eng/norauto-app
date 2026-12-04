import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { confirmar } from "@/components/Confirmar";
import { atualizarTotaisAbastecimento } from "@/components/abastecimento/atualizar-totais";
import type { VeiculoFrota } from "@/components/frota/data";
import { normPlaca } from "@/lib/placa";
import { QueryErrorCard } from "@/components/QueryErrorCard";

/** Diesel sem S10/S500 (a fatura não disse qual): uma pessoa valida por placa; tudo fica no histórico de correções e pode ser desfeito. */
export function PadronizarProdutos({ veiculos, medias, periodoMedia, carregandoContexto = false, erroContexto }: {
  veiculos: Pick<VeiculoFrota, "placa" | "modelo" | "ano_modelo">[];
  medias: { placa: string; kml: number | null }[];
  periodoMedia: string;
  carregandoContexto?: boolean;
  erroContexto?: unknown;
}) {
  const porPlaca = new Map(veiculos.map((v) => [normPlaca(v.placa), v]));
  const mediaPorPlaca = new Map(medias.map((m) => [normPlaca(m.placa), m.kml]));
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["diesel-ambiguo"],
    queryFn: async () => {
      const cont = new Map<string, number>();
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("frota_abastecimentos").select("placa").ilike("combustivel", "diesel").is("validado_fornecedor_em", null).range(de, de + 999);
        if (error) throw error;
        for (const r of data ?? []) cont.set(r.placa, (cont.get(r.placa) ?? 0) + 1);
        if ((data ?? []).length < 1000) break;
      }
      return [...cont].map(([placa, n]) => ({ placa, n })).sort((a, b) => b.n - a.n);
    },
  });
  const linhas = q.data ?? [];
  const pag = usePaginacao(linhas);
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["diesel-ambiguo"] }); atualizarTotaisAbastecimento(qc); };

  async function padronizarTudo() {
    if (!(await confirmar("Trocar o nome do produto em todos os abastecimentos pelo nome padrão? Litros, R$ e km não mudam; cada troca pode ser desfeita no histórico de correções."))) return;
    setOcupado("tudo");
    const { data, error } = await supabase.rpc("abastecimento_padronizar_produtos");
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success(`${data ?? 0} lançamento(s) padronizado(s).`); recarregar();
  }
  async function definir(placa: string, produto: "DIESEL S10" | "DIESEL S500") {
    if (!(await confirmar(`Marcar os lançamentos "Diesel" da ${placa} como ${produto}? Pode ser desfeito no histórico de correções.`))) return;
    setOcupado(placa + produto);
    const { data, error } = await supabase.rpc("abastecimento_definir_diesel_placa", { _placa: placa, _produto: produto, _motivo: "Validação manual por placa" });
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success(`${data ?? 0} lançamento(s) da ${placa} como ${produto}.`); recarregar();
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Nomes padrão dos produtos</h3>
          <p className="text-xs text-muted-foreground">Diesel S10, Diesel S500, Arla 32, Gasolina, Álcool, Elétrico, Óleos e aditivos. Diesel só vira S10/S500 sozinho quando a fatura do posto informa; os demais aparecem abaixo para validar por placa.</p>
        </div>
        <Button size="sm" disabled={ocupado !== null} onClick={padronizarTudo}>{ocupado === "tudo" ? "Padronizando…" : "Padronizar todos os abastecimentos"}</Button>
      </div>
      {!!erroContexto && <QueryErrorCard error={erroContexto} title="Não foi possível carregar os dados do veículo e consumo" />}
      {q.error ? <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} /> : q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : !linhas.length ? <p className="text-sm text-muted-foreground">Nenhum diesel aguardando validação.</p> : (
        <>
          <p className="text-xs text-muted-foreground">{linhas.length} placa(s) com diesel sem S10/S500 informado.</p>
          <p className="text-xs text-muted-foreground">Média de consumo (km/l): {periodoMedia}. Mesma base válida das médias de abastecimento; não determina o tipo de diesel.</p>
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Ano/modelo</TableHead><TableHead className="text-right">Média (km/l)</TableHead><TableHead className="text-right">Lançamentos</TableHead><TableHead className="text-right">Validar como</TableHead></TableRow></TableHeader>
            <TableBody>
              {pag.itens.map((l) => (
                <TableRow key={l.placa}>
                  <TableCell className="font-semibold">{l.placa}</TableCell>
                  <TableCell>{carregandoContexto ? "Carregando…" : erroContexto ? "Indisponível" : porPlaca.get(normPlaca(l.placa))?.modelo || "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">{carregandoContexto ? "…" : erroContexto ? "—" : porPlaca.get(normPlaca(l.placa))?.ano_modelo || "—"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{carregandoContexto ? "Carregando…" : erroContexto ? "Indisponível" : mediaPorPlaca.get(normPlaca(l.placa)) != null ? mediaPorPlaca.get(normPlaca(l.placa))!.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "Sem base"}</TableCell>
                  <TableCell className="text-right">{l.n}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    <Button size="sm" variant="outline" disabled={ocupado !== null} onClick={() => definir(l.placa, "DIESEL S10")}>Diesel S10</Button>
                    <Button size="sm" variant="outline" disabled={ocupado !== null} onClick={() => definir(l.placa, "DIESEL S500")}>Diesel S500</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
        </>
      )}
    </Card>
  );
}
