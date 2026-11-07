import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useContratos } from "@/components/sgg/shared";
import { useFiliais } from "@/hooks/use-filial";
import { textoNorauto } from "@/lib/manutencao";
import {
  agrupar, clienteDe, ehReservaDisponivel, ehSemContrato, paraCsv, situacaoDe, type VeiculoRel,
} from "@/lib/relatorios-frota";

export const Route = createFileRoute("/_app/relatorios")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Relatórios executivos | Norauto" },
      { name: "description", content: "Relatórios executivos e de análise da frota: veículos sem contrato, reservas por filial e veículos por contrato." },
      { property: "og:title", content: "Relatórios executivos | Norauto" },
      { property: "og:description", content: "Análise da frota por contrato, filial e situação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const nf = new Intl.NumberFormat("pt-BR");

function useFrota() {
  return useQuery({
    queryKey: ["relatorios-frota"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("manut_veiculos")
        .select("id,placa,modelo,tipo,contract_id,filial_id,km_atual,ativo,observacoes")
        .order("placa");
      if (error) throw error;
      return (data ?? []) as VeiculoRel[];
    },
  });
}

function baixar(nome: string, linhas: (string | number | null)[][]) {
  const blob = new Blob(["\ufeff" + paraCsv(linhas)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${nome}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Page() {
  const frota = useFrota();
  const contratos = useContratos();
  const filiais = useFiliais();
  const [aba, setAba] = useState("resumo");

  const nomeFilial = useMemo(() => new Map((filiais.data ?? []).map((f) => [f.id, f.nome])), [filiais.data]);
  const contrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c])), [contratos.data]);
  const fil = (id: string | null) => (id && nomeFilial.get(id)) || "Sem filial";
  const ctr = (id: string | null) => {
    const c = id ? contrato.get(id) : null;
    return c ? `${c.contratada}${c.numero_contrato ? ` · ${c.numero_contrato}` : ""}` : "Sem contrato";
  };

  if (frota.error) return <QueryErrorCard error={frota.error} onRetry={() => frota.refetch()} />;
  const todos = frota.data ?? [];
  const ativos = todos.filter((v) => v.ativo);
  const semContrato = ativos.filter(ehSemContrato);
  const reservas = ativos.filter(ehReservaDisponivel);
  const comContrato = ativos.filter((v) => v.contract_id);
  const titulos: Record<string, string> = {
    resumo: "Resumo executivo da frota",
    sem: "Veículos sem contrato",
    reservas: "Veículos reserva à disposição por filial",
    contratos: "Veículos por contrato",
    situacao: "Veículos por situação e filial",
  };

  const linhaV = (v: VeiculoRel) => [v.placa, textoNorauto(v.modelo ?? ""), situacaoDe(v), fil(v.filial_id), ctr(v.contract_id), clienteDe(v), v.km_atual];
  const cab = ["Placa", "Modelo", "Situação", "Filial", "Contrato", "Cliente (base)", "Km"];

  return (
    <div className="space-y-4">
      <ReportLogosHeader titulo={titulos[aba]} subtitulo={`Emitido em ${new Date().toLocaleDateString("pt-BR")}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-muted-foreground">Análise da frota por contrato, filial e situação. Imprima ou baixe cada relatório.</p>
        <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Imprimir</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Frota ativa" valor={ativos.length} />
        <Kpi label="Com contrato" valor={comContrato.length} />
        <Kpi label="Sem contrato" valor={semContrato.length} destaque />
        <Kpi label="Reservas à disposição" valor={reservas.length} />
        <Kpi label="Vendidos / baixados" valor={todos.length - ativos.length} />
      </div>

      <Tabs value={aba} onValueChange={setAba}>
        <TabsList className="flex h-auto flex-wrap print:hidden">
          <TabsTrigger value="resumo">Resumo</TabsTrigger>
          <TabsTrigger value="sem">Sem contrato</TabsTrigger>
          <TabsTrigger value="reservas">Reservas por filial</TabsTrigger>
          <TabsTrigger value="contratos">Por contrato</TabsTrigger>
          <TabsTrigger value="situacao">Por situação</TabsTrigger>
        </TabsList>

        <TabsContent value="resumo" className="grid gap-4 md:grid-cols-2">
          <Resumo titulo="Frota ativa por filial" grupos={agrupar(ativos, (v) => fil(v.filial_id))} total={ativos.length} />
          <Resumo titulo="Frota ativa por situação" grupos={agrupar(ativos, situacaoDe)} total={ativos.length} />
          <Resumo titulo="Maiores contratos (veículos)" grupos={agrupar(comContrato, (v) => ctr(v.contract_id)).slice(0, 10)} total={comContrato.length} />
          <Resumo titulo="Frota ativa por tipo" grupos={agrupar(ativos, (v) => v.tipo ?? "Não informado")} total={ativos.length} />
        </TabsContent>

        <TabsContent value="sem">
          <Lista
            titulo={`${semContrato.length} veículos ativos sem contrato no sistema`}
            onCsv={() => baixar("veiculos-sem-contrato", [cab, ...semContrato.map(linhaV)])}
            grupos={agrupar(semContrato, (v) => clienteDe(v) ?? "Sem cliente na base (reserva / pátio)")}
            linha={linhaV} cab={cab}
          />
        </TabsContent>

        <TabsContent value="reservas">
          <Lista
            titulo={`${reservas.length} veículos reserva/disponíveis à disposição`}
            onCsv={() => baixar("reservas-por-filial", [cab, ...reservas.map(linhaV)])}
            grupos={agrupar(reservas, (v) => fil(v.filial_id))}
            linha={linhaV} cab={cab}
          />
        </TabsContent>

        <TabsContent value="contratos">
          <Lista
            titulo={`${comContrato.length} veículos em ${new Set(comContrato.map((v) => v.contract_id)).size} contratos`}
            onCsv={() => baixar("veiculos-por-contrato", [cab, ...comContrato.map(linhaV)])}
            grupos={agrupar(comContrato, (v) => ctr(v.contract_id))}
            linha={linhaV} cab={cab}
          />
        </TabsContent>

        <TabsContent value="situacao">
          <Lista
            titulo="Frota ativa por situação"
            onCsv={() => baixar("veiculos-por-situacao", [cab, ...ativos.map(linhaV)])}
            grupos={agrupar(ativos, (v) => `${situacaoDe(v)} — ${fil(v.filial_id)}`)}
            linha={linhaV} cab={cab}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Kpi({ label, valor, destaque }: { label: string; valor: number; destaque?: boolean }) {
  return (
    <Card className={`p-3 ${destaque ? "border-accent border-2" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold text-primary">{nf.format(valor)}</div>
    </Card>
  );
}

function Resumo({ titulo, grupos, total }: { titulo: string; grupos: [string, unknown[]][]; total: number }) {
  return (
    <Card className="p-4 print:break-inside-avoid">
      <h3 className="mb-3 font-semibold">{titulo}</h3>
      <div className="space-y-2">
        {grupos.map(([k, l]) => (
          <div key={k}>
            <div className="flex justify-between gap-2 text-sm">
              <span className="truncate">{k}</span>
              <span className="font-medium">{l.length}</span>
            </div>
            <div className="h-1.5 rounded bg-muted">
              <div className="h-1.5 rounded bg-primary" style={{ width: `${total ? (l.length / total) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
        {grupos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum veículo.</p>}
      </div>
    </Card>
  );
}

function Lista({ titulo, grupos, linha, cab, onCsv }: {
  titulo: string; grupos: [string, VeiculoRel[]][]; cab: string[];
  linha: (v: VeiculoRel) => (string | number | null)[]; onCsv: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{titulo}</h3>
        <Button variant="outline" size="sm" className="print:hidden" onClick={onCsv}><Download className="mr-1 h-4 w-4" /> Baixar planilha</Button>
      </div>
      {grupos.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum veículo neste relatório.</Card>}
      {grupos.map(([k, vs]) => (
        <Card key={k} className="overflow-x-auto p-3 print:break-inside-avoid">
          <div className="mb-2 flex items-center gap-2">
            <span className="font-medium">{k}</span><Badge variant="secondary">{vs.length}</Badge>
          </div>
          <Table>
            <TableHeader><TableRow>{cab.map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {vs.map((v) => (
                <TableRow key={v.id}>
                  {linha(v).map((c, i) => <TableCell key={i} className="whitespace-nowrap text-xs">{i === 6 ? nf.format(Number(c)) : c ?? "—"}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}
    </div>
  );
}
