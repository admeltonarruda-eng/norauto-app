// Veículos disponíveis para locação: ativos, sem contrato, sem O.S. aberta e sem locação vigente. Só consulta.
// Usa a mesma regra de "veículo parado" (veiculosParados) sem o mínimo de dias.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { veiculosParados, type OsParadoIn, type VeiculoParadoIn } from "@/lib/veiculo-parado";

export const Route = createFileRoute("/_app/operacoes/veiculos-disponiveis")({
  head: () => ({ meta: [
    { title: "Veículos disponíveis para locação — Operações | Norauto" },
    { name: "description", content: "Veículos livres agora: sem contrato, sem O.S. aberta e sem locação vigente." },
    { property: "og:title", content: "Veículos disponíveis para locação — Operações | Norauto" },
    { property: "og:description", content: "Frota pronta para alugar, com filial, modelo, km e dias parados." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Pagina,
});

type V = VeiculoParadoIn & { filial_id: string | null; km_atual: number | null };

function Pagina() {
  const [agora] = useState(() => Date.now());
  const [busca, setBusca] = useState("");
  const [filial, setFilial] = useState("");
  const q = useQuery({
    queryKey: ["veiculos-disponiveis"],
    queryFn: async () => {
      const [vs, os, fs] = await Promise.all([
        buscarTodas<V>((a, b) => supabase.from("manut_veiculos").select("id,placa,modelo,ativo,contract_id,locacao_termino,km_atual,km_atual_atualizado_em,data_entrada,created_at,filial_id").eq("ativo", true).order("placa").range(a, b) as never),
        buscarTodas<OsParadoIn>((a, b) => supabase.from("manut_os").select("veiculo_id,status,concluida_em").range(a, b) as never),
        supabase.from("filiais").select("id,nome").order("nome"),
      ]);
      return { vs, os, filiais: (fs.data ?? []) as { id: string; nome: string }[] };
    },
  });
  const lista = useMemo(() => {
    if (!q.data) return [];
    const porId = new Map(q.data.vs.map((v) => [v.id, v]));
    const nomeFilial = new Map(q.data.filiais.map((f) => [f.id, f.nome]));
    const t = busca.trim().toUpperCase();
    return veiculosParados(q.data.vs, q.data.os, agora, -1)
      .map((p) => { const v = porId.get(p.id); return { ...p, km: v?.km_atual ?? null, filialId: v?.filial_id ?? null, filial: v?.filial_id ? nomeFilial.get(v.filial_id) ?? "—" : "—" }; })
      .filter((v) => (!filial || v.filialId === filial) && (!t || v.placa.toUpperCase().includes(t) || (v.modelo ?? "").toUpperCase().includes(t)));
  }, [q.data, agora, busca, filial]);
  const pag = usePaginacao(lista);

  return (
    <PaginaInterna titulo="Veículos disponíveis para locação" icone={Truck} descricao="Ativos, sem contrato, sem O.S. aberta e sem locação vigente. Dias parados contam a partir da última O.S. concluída, fim da locação, última leitura de km ou entrada na frota.">
      {q.error ? <QueryErrorCard error={q.error as Error} /> : q.isLoading ? <Carregando /> : (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input className="max-w-xs" placeholder="Buscar placa ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <NativeSelect className="max-w-xs" value={filial} onChange={(e) => setFilial(e.target.value)}>
              <option value="">Todas as filiais</option>
              {q.data?.filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </NativeSelect>
            <span className="text-sm text-muted-foreground">{lista.length} veículo(s) disponível(is)</span>
          </div>
          {lista.length === 0 ? <EstadoVazio texto="Nenhum veículo disponível" /> : (
            <>
              <Table>
                <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Filial</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Parado desde</TableHead><TableHead className="text-right">Dias parado</TableHead></TableRow></TableHeader>
                <TableBody>
                  {pag.itens.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-medium">{v.placa}</TableCell>
                      <TableCell>{v.modelo ?? "—"}</TableCell>
                      <TableCell>{v.filial}</TableCell>
                      <TableCell className="text-right">{v.km == null ? "—" : v.km.toLocaleString("pt-BR")}</TableCell>
                      <TableCell>{v.desde == null ? "—" : new Date(v.desde).toLocaleDateString("pt-BR")}</TableCell>
                      <TableCell className="text-right">{v.dias ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Paginacao {...pag} />
            </>
          )}
        </Card>
      )}
    </PaginaInterna>
  );
}
