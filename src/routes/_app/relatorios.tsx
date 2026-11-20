import { envolverCsv } from "@/lib/relatorio-contexto";
import { ClienteNome } from "@/components/ClientLogo";
import { createFileRoute } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { EstadoVazio } from "@/components/EstadosLista";
import { CabecalhoModulo } from "@/components/dados";
import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Lightbulb, Link2, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { PageTabs, PAINEIS_TABS } from "@/components/PageTabs";
import { useContratos } from "@/components/sgg/shared";
import { useFiliais } from "@/hooks/use-filial";
import { textoNorauto } from "@/lib/manutencao";
import {
  agrupar, CLASSE_LABEL, classeDe, clienteDe, ehAlocadoSemVinculo, ehReservaDisponivel, paraCsv, situacaoDe,
  sugestoesFrota, type VeiculoRel,
} from "@/lib/relatorios-frota";

export const Route = createFileRoute("/_app/relatorios")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Relatórios executivos da frota | Norauto" },
      { name: "description", content: "Frota alocada por cliente e contrato, reservas por filial, pendências de contrato e sugestões de redução de custo." },
      { property: "og:title", content: "Relatórios executivos da frota | Norauto" },
      { property: "og:description", content: "Análise inteligente da frota com sugestões de melhoria e redução de custo." },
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
      const [v, d] = await Promise.all([
        supabase.from("manut_veiculos").select("id,placa,modelo,tipo,contract_id,filial_id,km_atual,km_atualizado_em,ativo,observacoes").order("placa"),
        supabase.from("contrato_frota").select("contract_id,quantidade"),
      ]);
      if (v.error) throw v.error;
      return { veiculos: (v.data ?? []) as VeiculoRel[], frotaPrevista: d.data ?? [] };
    },
  });
}

function baixar(nome: string, linhas: (string | number | null)[][]) {
  const blob = new Blob(["\ufeff" + envolverCsv(paraCsv(linhas), "Relatório")], { type: "text/csv;charset=utf-8" });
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
    return c ? `${c.contratada}${c.numero_contrato ? ` · ${c.numero_contrato}` : ""}` : "Contrato a vincular";
  };
  const clienteAlocado = (v: VeiculoRel) => (v.contract_id && contrato.get(v.contract_id)?.contratada) || clienteDe(v) || "Cliente não informado";

  if (frota.error) return <QueryErrorCard error={frota.error} onRetry={() => frota.refetch()} />;
  const todos = frota.data?.veiculos ?? [];
  const ativos = todos.filter((v) => v.ativo);
  const alocados = ativos.filter((v) => classeDe(v) === "alocado");
  const semVinculo = ativos.filter(ehAlocadoSemVinculo);
  const reservas = ativos.filter(ehReservaDisponivel);
  const demandaMap = new Map<string, number>();
  for (const d of frota.data?.frotaPrevista ?? []) demandaMap.set(d.contract_id, (demandaMap.get(d.contract_id) ?? 0) + Number(d.quantidade ?? 0));
  const demanda = [...demandaMap].map(([contract_id, quantidade]) => ({ contract_id, quantidade, nome: ctr(contract_id) }));
  const sugestoes = sugestoesFrota(todos, new Date().toISOString().slice(0, 10), demanda);
  const ocupacao = ativos.length ? Math.round((alocados.length / ativos.length) * 100) : 0;

  const titulos: Record<string, string> = {
    resumo: "Resumo executivo e sugestões",
    vincular: "Veículos locados com contrato a vincular",
    reservas: "Veículos reserva à disposição por filial",
    clientes: "Veículos alocados por cliente e contrato",
    situacao: "Veículos por situação e filial",
  };
  const linhaV = (v: VeiculoRel) => [v.placa, textoNorauto(v.modelo ?? ""), situacaoDe(v), fil(v.filial_id), ctr(v.contract_id), clienteAlocado(v), v.km_atual];
  const cab = ["Placa", "Modelo", "Situação", "Filial", "Contrato", "Cliente", "Km"];

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="print:hidden"><PageTabs tabs={PAINEIS_TABS} /></div>
      <ReportLogosHeader titulo={titulos[aba]} subtitulo={`Emitido em ${new Date().toLocaleDateString("pt-BR")}`} />
      <div className="print:hidden">
        <CabecalhoModulo titulo="Relatórios da frota" descricao="Veículo locado ou com contrato está alocado no cliente. Imprima ou baixe cada relatório."
          acoes={<Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Imprimir</Button>} />
      </div>

      <FaixaKpis id="routes-app-relatorios-tsx-112">
        <Kpi label="Frota ativa" valor={ativos.length} />
        <Kpi label="Alocados em clientes" valor={alocados.length} sub={`${ocupacao}% de ocupação`} />
        <Kpi label="Contrato a vincular" valor={semVinculo.length} destaque />
        <Kpi label="Reservas à disposição" valor={reservas.length} />
        <Kpi label="Para venda / uso interno" valor={ativos.filter((v) => ["venda", "uso_interno"].includes(classeDe(v))).length} />
        <Kpi label="Vendidos / baixados" valor={todos.length - ativos.length} />
      </FaixaKpis>

      <Tabs value={aba} onValueChange={setAba}>
        <TabsList className="flex h-auto flex-wrap print:hidden">
          <TabsTrigger value="resumo">Resumo e sugestões</TabsTrigger>
          <TabsTrigger value="vincular">Contrato a vincular ({semVinculo.length})</TabsTrigger>
          <TabsTrigger value="reservas">Reservas por filial</TabsTrigger>
          <TabsTrigger value="clientes">Por cliente / contrato</TabsTrigger>
          <TabsTrigger value="situacao">Por situação</TabsTrigger>
        </TabsList>

        <TabsContent value="resumo" className="space-y-4">
          <Card className="p-4">
            <h3 className="mb-3 flex items-center gap-2 font-semibold"><Lightbulb className="h-4 w-4 text-accent-foreground" /> Sugestões de melhoria e redução de custo</h3>
            {sugestoes.length === 0 && <EstadoVazio texto="Nenhuma pendência encontrada na frota." />}
            <div className="space-y-2">
              {sugestoes.map((s) => (
                <div key={s.id} className="flex gap-3 rounded border p-3 print:break-inside-avoid">
                  <Badge variant={s.nivel === "alta" ? "destructive" : "secondary"} className="h-fit shrink-0">{s.nivel === "alta" ? "Prioridade" : s.nivel === "media" ? "Atenção" : "Melhoria"}</Badge>
                  <div className="min-w-0">
                    <div className="font-medium">{s.titulo}: {nf.format(s.qtd)}</div>
                    <p className="text-sm text-muted-foreground">{s.detalhe}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Resumo titulo="Frota ativa por situação" grupos={agrupar(ativos, (v) => CLASSE_LABEL[classeDe(v)])} total={ativos.length} />
            <Resumo titulo="Frota ativa por filial" grupos={agrupar(ativos, (v) => fil(v.filial_id))} total={ativos.length} />
            <Resumo titulo="Maiores clientes (veículos alocados)" grupos={agrupar(alocados, clienteAlocado).slice(0, 10)} total={alocados.length} />
            <Resumo titulo="Reservas por filial" grupos={agrupar(reservas, (v) => fil(v.filial_id))} total={reservas.length} />
          </div>
        </TabsContent>

        <TabsContent value="vincular">
          <Lista
            titulo={`${semVinculo.length} veículos locados no cliente, sem contrato vinculado no sistema`}
            onCsv={() => baixar("contrato-a-vincular", [cab, ...semVinculo.map(linhaV)])}
            grupos={agrupar(semVinculo, clienteAlocado)}
            linha={linhaV} cab={cab}
            acao={(k, vs) => <VincularGrupo cliente={k} veiculos={vs} contratos={contratos.data ?? []} />}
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

        <TabsContent value="clientes">
          <Lista
            titulo={`${alocados.length} veículos alocados em ${new Set(alocados.map(clienteAlocado)).size} clientes`}
            onCsv={() => baixar("veiculos-por-cliente", [cab, ...alocados.map(linhaV)])}
            grupos={agrupar(alocados, (v) => `${clienteAlocado(v)} — ${v.contract_id ? ctr(v.contract_id).split(" · ")[1] ?? "contrato" : "contrato a vincular"}`)}
            linha={linhaV} cab={cab}
          />
        </TabsContent>

        <TabsContent value="situacao">
          <Lista
            titulo="Frota ativa por situação"
            onCsv={() => baixar("veiculos-por-situacao", [cab, ...ativos.map(linhaV)])}
            grupos={agrupar(ativos, (v) => `${CLASSE_LABEL[classeDe(v)]} — ${fil(v.filial_id)}`)}
            linha={linhaV} cab={cab}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function VincularGrupo({ cliente, veiculos, contratos }: {
  cliente: string; veiculos: VeiculoRel[];
  contratos: { id: string; contratada: string; numero_contrato: string | null; status: string | null }[];
}) {
  const qc = useQueryClient();
  const [sel, setSel] = useState("");
  const [salvando, setSalvando] = useState(false);
  const primeira = cliente.split(/\s+/)[0]?.toUpperCase().slice(0, 4) ?? "";
  const ativos = contratos.filter((c) => c.status === "ativo");
  const sugeridos = ativos.filter((c) => c.contratada.toUpperCase().includes(primeira));
  const lista = sugeridos.length ? [...sugeridos, ...ativos.filter((c) => !sugeridos.includes(c))] : ativos;
  const vincular = async () => {
    if (!sel) return toast.error("Escolha o contrato.");
    setSalvando(true);
    const { error } = await supabase.from("manut_veiculos").update({ contract_id: sel }).in("id", veiculos.map((v) => v.id));
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`${veiculos.length} veículo(s) vinculados ao contrato.`);
    invalidarVeiculos(qc);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Select value={sel} onValueChange={setSel}>
        <SelectTrigger className="h-8 w-64"><SelectValue placeholder="Escolher contrato" /></SelectTrigger>
        <SelectContent>
          {lista.map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato ?? "s/ nº"}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button size="sm" onClick={vincular} disabled={salvando}><Link2 className="mr-1 h-4 w-4" />Vincular {veiculos.length}</Button>
    </div>
  );
}

function Kpi({ label, valor, destaque, sub }: { label: string; valor: number; destaque?: boolean; sub?: string }) {
  return (
    <Card className={`p-3 ${destaque && valor > 0 ? "border-2 border-destructive" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold text-primary">{nf.format(valor)}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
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
              <ClienteNome nome={k} tamanho="xs" />
              <span className="font-medium">{l.length}</span>
            </div>
            <div className="h-1.5 rounded bg-muted">
              <div className="h-1.5 rounded bg-primary" style={{ width: `${total ? (l.length / total) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
        {grupos.length === 0 && <EstadoVazio texto="Nenhum veículo." />}
      </div>
    </Card>
  );
}

function Lista({ titulo, grupos, linha, cab, onCsv, acao }: {
  titulo: string; grupos: [string, VeiculoRel[]][]; cab: string[];
  linha: (v: VeiculoRel) => (string | number | null)[]; onCsv: () => void;
  acao?: (k: string, vs: VeiculoRel[]) => ReactNode;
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
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2"><span className="font-medium">{k}</span><Badge variant="secondary">{vs.length}</Badge></div>
            {acao?.(k, vs)}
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
