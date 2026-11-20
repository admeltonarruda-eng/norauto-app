import { createFileRoute, Link } from "@tanstack/react-router";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeftRight, FileCheck2, Plus, Search, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { SemPermissao, useContratos } from "@/components/sgg/shared";
import { PODE_VER, VeiculoDialog, type VeiculoRow } from "@/components/manutencao/shared";
import { TransferirDialog } from "@/components/manutencao/TransferirDialog";
import { ImportarRelatorioLocacao } from "@/components/frota/ImportarRelatorioLocacao";
import { DocumentosVeiculos, VeiculoDocumentosModal } from "@/components/frota/DocumentosVeiculos";
import { useAuth } from "@/hooks/use-auth";
import { useFiliais } from "@/hooks/use-filial";
import { textoNorauto } from "@/lib/manutencao";
import { CLASSE_LABEL, classeDe, clienteDe, situacaoDe, sugestoesFrota } from "@/lib/relatorios-frota";
import { alertasFrotaPrevista, economiaVeiculo, receitaPorVeiculo } from "@/lib/frota-economia";
import { brl, hojeISO, num, useAbastecimentos, useFrotaPrevista, useFrotaVeiculos, useMensalContratos, type VeiculoFrota } from "@/components/frota/data";
import { buscaTemPlaca } from "@/lib/placa";
import { buscaTemTag } from "@/lib/tag-cliente";

export const Route = createFileRoute("/_app/gestao-frota")({
  validateSearch: (s: Record<string, unknown>): { placa?: string } => (typeof s["placa"] === "string" && s["placa"] ? { placa: s["placa"] } : {}),
  component: Page,
  head: () => ({
    meta: [
      { title: "Gestão da frota | Norauto" },
      { name: "description", content: "Cadastro, documentos e validades, alocação por contrato, transferências entre filiais e custo × receita de cada veículo." },
      { property: "og:title", content: "Gestão da frota | Norauto" },
      { property: "og:description", content: "Frota completa: cadastro, alocação, transferências e rentabilidade por veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const { isAnyRole, rolesLoading } = useAuth();
  const veiculos = useFrotaVeiculos();
  const contratos = useContratos();
  const filiais = useFiliais();
  const mensal = useMensalContratos();
  const prevista = useFrotaPrevista();
  const hoje = hojeISO();
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const abast = useAbastecimentos(d30);
  const { placa: placaBusca } = Route.useSearch();
  const [aba, setAba] = useState(placaBusca ? "cadastro" : "painel");
  useEffect(() => { if (placaBusca) setAba("cadastro"); }, [placaBusca]);

  const nomeFilial = useMemo(() => new Map((filiais.data ?? []).map((f) => [f.id, f.nome])), [filiais.data]);
  const contrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c])), [contratos.data]);
  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;
  if (veiculos.error) return <QueryErrorCard error={veiculos.error} onRetry={() => veiculos.refetch()} />;

  const todos = veiculos.data ?? [];
  const ativos = todos.filter((v) => v.ativo);
  const alocados = ativos.filter((v) => classeDe(v) === "alocado");
  const alertas = alertasFrotaPrevista(prevista.data ?? [], todos);
  const ctrNome = (id: string | null) => {
    const c = id ? contrato.get(id) : null;
    return c ? `${c.contratada} · ${c.numero_contrato ?? "s/ nº"}` : "—";
  };
  const demanda = alertas.map((a) => ({ contract_id: a.contract_id, quantidade: a.previsto, nome: ctrNome(a.contract_id) }));
  const sugestoes = sugestoesFrota(todos, hoje, demanda);

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <Truck className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">Gestão da frota</h1>
          <p className="text-sm text-muted-foreground">Cadastro, alocação nos clientes, transferências entre filiais e rentabilidade por veículo.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi l="Frota ativa" v={num(ativos.length)} />
        <Kpi l="Alocados em clientes" v={num(alocados.length)} s={`${ativos.length ? Math.round((alocados.length / ativos.length) * 100) : 0}% de ocupação`} />
        <Kpi l="Reserva / disponível" v={num(ativos.filter((v) => classeDe(v) === "ocioso").length)} />
        <Kpi l="Contratos com frota divergente" v={num(alertas.length)} alerta={alertas.some((a) => a.falta > 0)} />
        <Kpi l="Valor de compra da frota" v={brl(ativos.reduce((s, v) => s + Number(v.valor_compra ?? 0), 0))} />
      </div>

      <Tabs value={aba} onValueChange={setAba}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="painel">Painel e alertas</TabsTrigger>
          <TabsTrigger value="cadastro">Cadastro</TabsTrigger>
          <TabsTrigger value="documentos">Documentos e validades</TabsTrigger>
          <TabsTrigger value="alocacao">Alocação por contrato</TabsTrigger>
          <TabsTrigger value="transferencias">Transferências</TabsTrigger>
          <TabsTrigger value="economia">Custo × receita</TabsTrigger>
          <TabsTrigger value="locadora">Importar relatório da locadora</TabsTrigger>
        </TabsList>

        <TabsContent value="painel" className="space-y-4">
          <Card className="p-4">
            <h3 className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-destructive" /> Contratos com frota diferente da prevista</h3>
            {alertas.length === 0 ? <p className="text-sm text-muted-foreground">Todos os contratos com frota prevista estão completos.</p> : (
              <div className="space-y-1">
                {alertas.map((a) => (
                  <div key={a.contract_id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
                    <span className="font-medium">{ctrNome(a.contract_id)}</span>
                    <span>Previsto {a.previsto} · Alocado {a.alocado} {a.falta > 0 ? <Badge variant="destructive">faltam {a.falta}</Badge> : <Badge variant="secondary">{a.excesso} a mais</Badge>}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">A frota prevista vem do cadastro "Frota do contrato" em Frota e vida útil de peças.</p>
          </Card>
          <Card className="p-4">
            <h3 className="mb-2 font-semibold">Sugestões de melhoria e redução de custo</h3>
            <div className="space-y-2">
              {sugestoes.map((s) => (
                <div key={s.id} className="rounded border p-2 text-sm">
                  <Badge variant={s.nivel === "alta" ? "destructive" : "secondary"} className="mr-2">{s.nivel === "alta" ? "Prioridade" : s.nivel === "media" ? "Atenção" : "Melhoria"}</Badge>
                  <b>{s.titulo}: {s.qtd}</b> — <span className="text-muted-foreground">{s.detalhe}</span>
                </div>
              ))}
            </div>
            <Link to="/relatorios" className="mt-2 inline-block text-sm text-primary underline">Abrir relatórios da frota</Link>
          </Card>
        </TabsContent>

        <TabsContent value="cadastro">
          <Cadastro key={placaBusca ?? ""} veiculos={todos} nomeFilial={nomeFilial} ctrNome={ctrNome} placaInicial={placaBusca} />
        </TabsContent>

        <TabsContent value="documentos">
          <DocumentosVeiculos veiculos={todos} />
        </TabsContent>

        <TabsContent value="alocacao">
          <Alocacao veiculos={ativos} contratos={contratos.data ?? []} prevista={prevista.data ?? []} />
        </TabsContent>

        <TabsContent value="transferencias">
          <Transferencias nomeFilial={nomeFilial} />
        </TabsContent>

        <TabsContent value="locadora">
          <ImportarRelatorioLocacao />
        </TabsContent>

        <TabsContent value="economia">
          <Economia veiculos={ativos} mensal={mensal.data ?? new Map()} abast={abast.data ?? []} ctrNome={ctrNome} hoje={hoje} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Kpi({ l, v, s, alerta }: { l: string; v: string; s?: string; alerta?: boolean }) {
  return (
    <Card className={`p-3 ${alerta ? "border-2 border-destructive" : ""}`}>
      <div className="text-xs text-muted-foreground">{l}</div>
      <div className="text-xl font-bold text-primary">{v}</div>
      {s && <div className="text-xs text-muted-foreground">{s}</div>}
    </Card>
  );
}

function Cadastro({ veiculos, nomeFilial, ctrNome, placaInicial }: { veiculos: VeiculoFrota[]; nomeFilial: Map<string, string>; ctrNome: (id: string | null) => string; placaInicial?: string | undefined }) {
  const [busca, setBusca] = useState(placaInicial ?? "");
  const [classe, setClasse] = useState(placaInicial ? "todos" : "ativos");
  const [editar, setEditar] = useState<VeiculoRow | "novo" | null>(null);
  const [transferir, setTransferir] = useState<VeiculoRow | null>(null);
  const [docs, setDocs] = useState<VeiculoFrota | null>(null);
  const qc = useQueryClient();
  const b = busca.trim().toUpperCase();
  const lista = veiculos.filter((v) => (classe === "todos" || (classe === "ativos" ? v.ativo : classeDe(v) === classe))
    && (!b || buscaTemPlaca(v.placa, b) || (v.modelo ?? "").toUpperCase().includes(b) || (clienteDe(v) ?? "").toUpperCase().includes(b)
      || buscaTemTag(v.tag_cliente, b) || (v.chassi ?? "").includes(b) || (!!v.renavam && b.length >= 4 && v.renavam.includes(b))));
  const pagLista = usePaginacao(lista);
  const abrir = async (v: VeiculoFrota, acao: "editar" | "transferir") => {
    const { data } = await supabase.from("manut_veiculos").select("*").eq("id", v.id).single();
    if (!data) return;
    acao === "editar" ? setEditar(data as VeiculoRow) : setTransferir(data as VeiculoRow);
  };
  // Vindo da busca global (?placa=): abre a ficha do veículo uma vez.
  const abriuBusca = useRef(false);
  useEffect(() => {
    if (!placaInicial || abriuBusca.current) return;
    const v = veiculos.find((x) => x.placa === placaInicial);
    if (v) { abriuBusca.current = true; void abrir(v, "editar"); }
  }, [placaInicial, veiculos]);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar placa, TAG, modelo, cliente, chassi ou renavam" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <Select value={classe} onValueChange={setClasse}>
          <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ativos">Todos os ativos</SelectItem>
            {Object.entries(CLASSE_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            <SelectItem value="todos">Todos (inclui vendidos)</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo veículo</Button>
      </div>
      <p className="text-xs text-muted-foreground">{lista.length} veículo(s)</p>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Ano</TableHead><TableHead>Situação</TableHead><TableHead>Filial</TableHead>
            <TableHead>Cliente / contrato</TableHead><TableHead className="text-right">Km</TableHead><TableHead></TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {pagLista.itens.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="font-semibold">{v.placa}{v.tag_cliente && <div className="text-[10px] font-medium text-primary">TAG {v.tag_cliente}</div>}</TableCell>
                <TableCell className="text-xs">{textoNorauto(v.modelo ?? "—")}{v.chassi && <div className="text-[10px] text-muted-foreground">Chassi {v.chassi}</div>}</TableCell>
                <TableCell className="text-xs">{v.ano_modelo ?? "—"}</TableCell>
                <TableCell><Badge variant="secondary">{CLASSE_LABEL[classeDe(v)]}</Badge></TableCell>
                <TableCell className="text-xs">{nomeFilial.get(v.filial_id ?? "") ?? "—"}</TableCell>
                <TableCell className="text-xs">{v.contract_id ? ctrNome(v.contract_id) : (clienteDe(v) ? `${clienteDe(v)} (contrato a vincular)` : situacaoDe(v))}</TableCell>
                <TableCell className="text-right text-xs">{num(v.km_atual)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <Button size="sm" variant="ghost" onClick={() => abrir(v, "editar")}>Editar</Button>
                  <Button size="sm" variant="ghost" title="Documentos e validades" aria-label="Documentos" onClick={() => setDocs(v)}><FileCheck2 className="h-4 w-4" /></Button>
                  {v.ativo && <Button size="sm" variant="ghost" onClick={() => abrir(v, "transferir")}><ArrowLeftRight className="h-4 w-4" /></Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table><Paginacao {...pagLista} />
        {lista.length > 300 && <p className="p-2 text-xs text-muted-foreground">Mostrando 300 de {lista.length}. Refine a busca.</p>}
      </div>
      <VeiculoDialog open={!!editar} onOpenChange={(o) => { if (!o) { setEditar(null); qc.invalidateQueries({ queryKey: ["frota-veiculos"] }); } }} veiculo={editar === "novo" ? null : editar} />
      <VeiculoDocumentosModal veiculo={docs} veiculos={veiculos} onClose={() => setDocs(null)} />
      <TransferirDialog veiculo={transferir} onClose={() => { setTransferir(null); qc.invalidateQueries({ queryKey: ["frota-veiculos"] }); }} />
    </Card>
  );
}

function Alocacao({ veiculos, contratos, prevista }: {
  veiculos: VeiculoFrota[]; prevista: { contract_id: string; quantidade: number }[];
  contratos: { id: string; contratada: string; numero_contrato: string | null; status: string | null }[];
}) {
  const qc = useQueryClient();
  const [placa, setPlaca] = useState("");
  const ativos = contratos.filter((c) => c.status === "ativo");
  const prev = new Map<string, number>();
  for (const p of prevista) prev.set(p.contract_id, (prev.get(p.contract_id) ?? 0) + p.quantidade);
  const livres = veiculos.filter((v) => !v.contract_id && classeDe(v) !== "alocado");
  const alocar = async (contractId: string, veiculoId: string | null) => {
    if (!veiculoId) return;
    const { error } = await supabase.from("manut_veiculos").update({ contract_id: contractId }).eq("id", veiculoId);
    if (error) return toast.error(error.message);
    toast.success("Veículo alocado no contrato.");
    invalidarVeiculos(qc);
  };
  const desalocar = async (v: VeiculoFrota) => {
    const { error } = await supabase.from("manut_veiculos").update({ contract_id: null }).eq("id", v.id);
    if (error) return toast.error(error.message);
    toast.success(`${v.placa} liberado do contrato.`);
    invalidarVeiculos(qc);
  };
  const b = placa.trim().toUpperCase();
  return (
    <div className="space-y-3">
      <Card className="p-3">
        <Input placeholder="Filtrar contratos ou placas" value={placa} onChange={(e) => setPlaca(e.target.value)} />
        <p className="mt-1 text-xs text-muted-foreground">{livres.length} veículo(s) livres (reserva, disponível ou uso interno) podem ser alocados.</p>
      </Card>
      {ativos.map((c) => {
        const vs = veiculos.filter((v) => v.contract_id === c.id);
        const p = prev.get(c.id) ?? 0;
        if (b && !c.contratada.toUpperCase().includes(b) && !(c.numero_contrato ?? "").toUpperCase().includes(b) && !vs.some((v) => buscaTemPlaca(v.placa, b))) return null;
        return (
          <Card key={c.id} className="p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div><span className="font-semibold">{c.contratada}</span> <span className="text-xs text-muted-foreground">{c.numero_contrato}</span></div>
              <div className="flex items-center gap-2 text-sm">
                <Badge variant="secondary">{vs.length} alocado(s)</Badge>
                {p > 0 && <Badge variant={vs.length < p ? "destructive" : "secondary"}>previsto {p}</Badge>}
                <Select value="" onValueChange={(id) => alocar(c.id, id)}>
                  <SelectTrigger className="h-8 w-48"><SelectValue placeholder="Alocar veículo livre" /></SelectTrigger>
                  <SelectContent>{livres.map((v) => <SelectItem key={v.id} value={v.id}>{v.placa}{v.tag_cliente ? ` · TAG ${v.tag_cliente}` : ""} · {textoNorauto(v.modelo ?? "").slice(0, 24)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {vs.map((v) => (
                <Badge key={v.id} variant="outline" className="gap-1">{v.placa}
                  <button className="text-muted-foreground hover:text-destructive" title="Liberar do contrato" onClick={() => desalocar(v)}>×</button>
                </Badge>
              ))}
              {vs.length === 0 && <span className="text-xs text-muted-foreground">Nenhum veículo alocado.</span>}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function Transferencias({ nomeFilial }: { nomeFilial: Map<string, string> }) {
  const q = useQuery({
    queryKey: ["manut-transferencias", "todas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_transferencias")
        .select("id,veiculo_id,filial_origem,filial_destino,km,data_transferencia,motivo,manut_veiculos(placa)")
        .order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <Card className="p-4">
      <p className="mb-2 text-sm text-muted-foreground">Para transferir, use o botão de setas na aba Cadastro.</p>
      <Table>
        <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Origem</TableHead><TableHead>Destino</TableHead><TableHead>Km</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
        <TableBody>
          {(q.data ?? []).map((t: any) => (
            <TableRow key={t.id}>
              <TableCell className="text-xs">{new Date(t.data_transferencia + "T12:00").toLocaleDateString("pt-BR")}</TableCell>
              <TableCell className="font-semibold">{t.manut_veiculos?.placa ?? "—"}</TableCell>
              <TableCell className="text-xs">{nomeFilial.get(t.filial_origem) ?? "—"}</TableCell>
              <TableCell className="text-xs">{nomeFilial.get(t.filial_destino) ?? "—"}</TableCell>
              <TableCell className="text-xs">{num(t.km)}</TableCell>
              <TableCell className="text-xs">{t.motivo}</TableCell>
            </TableRow>
          ))}
          {!q.data?.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Nenhuma transferência registrada.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </Card>
  );
}

function Economia({ veiculos, mensal, abast, ctrNome, hoje }: {
  veiculos: VeiculoFrota[]; mensal: Map<string, number>; hoje: string; ctrNome: (id: string | null) => string;
  abast: { veiculo_id: string | null; valor_total: number }[];
}) {
  const receita = receitaPorVeiculo(veiculos, mensal);
  const comb = new Map<string, number>();
  for (const a of abast) if (a.veiculo_id) comb.set(a.veiculo_id, (comb.get(a.veiculo_id) ?? 0) + Number(a.valor_total));
  const linhas = veiculos.map((v) => ({ v, e: economiaVeiculo(v, hoje, receita.get(v.id) ?? 0, comb.get(v.id) ?? 0) }))
    .sort((a, b) => a.e.margem - b.e.margem);
  const pagLinhas = usePaginacao(linhas);
  const tot = linhas.reduce((s, l) => ({ r: s.r + l.e.receita, d: s.d + l.e.depreciacao, c: s.c + l.e.combustivel }), { r: 0, d: 0, c: 0 });
  const negativos = linhas.filter((l) => l.e.margem < 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi l="Receita mensal estimada" v={brl(tot.r)} />
        <Kpi l="Depreciação mensal" v={brl(tot.d)} />
        <Kpi l="Combustível (30 dias)" v={brl(tot.c)} />
        <Kpi l="Margem mensal" v={brl(tot.r - tot.d - tot.c)} s={`${negativos.length} veículo(s) com margem negativa`} alerta={negativos.length > 0} />
      </div>
      <Card className="overflow-x-auto p-3">
        <p className="mb-2 text-xs text-muted-foreground">
          Receita = valor mensal do contrato dividido pelos veículos vinculados. Depreciação = (compra − FIPE atual) ÷ meses de uso; sem FIPE, compra ÷ 60 meses (marcado "estimada").
          Combustível = abastecimentos lançados nos últimos 30 dias. Manutenção e pneus entram quando tiverem custo lançado. Ordenado pela pior margem.
        </p>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Placa</TableHead><TableHead>Contrato</TableHead><TableHead className="text-right">Receita</TableHead>
            <TableHead className="text-right">Depreciação</TableHead><TableHead className="text-right">Combustível</TableHead><TableHead className="text-right">Margem</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {pagLinhas.itens.map(({ v, e }) => (
              <TableRow key={v.id}>
                <TableCell className="font-semibold">{v.placa}</TableCell>
                <TableCell className="text-xs">{v.contract_id ? ctrNome(v.contract_id) : <span className="text-muted-foreground">{CLASSE_LABEL[classeDe(v)]}</span>}</TableCell>
                <TableCell className="text-right text-xs">{brl(e.receita)}</TableCell>
                <TableCell className="text-right text-xs">{brl(e.depreciacao)}{e.estimada && e.depreciacao > 0 && <span className="text-muted-foreground"> (estimada)</span>}</TableCell>
                <TableCell className="text-right text-xs">{brl(e.combustivel)}</TableCell>
                <TableCell className={`text-right text-xs font-semibold ${e.margem < 0 ? "text-destructive" : ""}`}>{brl(e.margem)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table><Paginacao {...pagLinhas} />
      </Card>
    </div>
  );
}
