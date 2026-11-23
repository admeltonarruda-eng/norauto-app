import { buscarTodas } from "@/lib/buscar-todas";
import { ClienteNome } from "@/components/ClientLogo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CabecalhoModulo, DataTable, FilterBar, type Coluna } from "@/components/dados";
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
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { SemPermissao, useContratos } from "@/components/sgg/shared";
import { PODE_VER, VeiculoDialog, type VeiculoRow } from "@/components/manutencao/shared";
import { TransferirDialog } from "@/components/manutencao/TransferirDialog";
import { ImportarRelatorioLocacao } from "@/components/frota/ImportarRelatorioLocacao";
import { DocumentosVeiculos, VeiculoDocumentosModal } from "@/components/frota/DocumentosVeiculos";
import { Multas } from "@/components/frota/Multas";
import { Vistorias } from "@/components/frota/Vistorias";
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
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <CabecalhoModulo icone={Truck} titulo="Gestão da frota" descricao={<>Cadastro, alocação nos clientes, transferências entre filiais e rentabilidade por veículo.</>} />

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
          <TabsTrigger value="multas">Multas</TabsTrigger>
          <TabsTrigger value="vistorias">Vistoria e avarias</TabsTrigger>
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

        <TabsContent value="vistorias">
          <Vistorias veiculos={todos} ctrNome={ctrNome} />
        </TabsContent>

        <TabsContent value="multas">
          <Multas veiculos={todos} ctrNome={ctrNome} />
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
  const [filial, setFilial] = useState("");
  const [editar, setEditar] = useState<VeiculoRow | "novo" | null>(null);
  const [transferir, setTransferir] = useState<VeiculoRow | null>(null);
  const [docs, setDocs] = useState<VeiculoFrota | null>(null);
  const qc = useQueryClient();
  const b = busca.trim().toUpperCase();
  const lista = veiculos.filter((v) => (classe === "todos" || (classe === "ativos" ? v.ativo : classeDe(v) === classe)) && (!filial || v.filial_id === filial)
    && (!b || buscaTemPlaca(v.placa, b) || (v.modelo ?? "").toUpperCase().includes(b) || (clienteDe(v) ?? "").toUpperCase().includes(b)
      || buscaTemTag(v.tag_cliente, b) || (v.chassi ?? "").includes(b) || (!!v.renavam && b.length >= 4 && v.renavam.includes(b))));

  const colunasCadastro: Coluna<VeiculoFrota>[] = [
    { id: "placa", titulo: "Placa", valor: (l) => `${l.placa} ${l.tag_cliente ?? ""}`, celula: (l) => <span className="font-semibold">{l.placa}{l.tag_cliente && <div className="text-3xs font-medium text-primary">TAG {l.tag_cliente}</div>}</span> },
    { id: "modelo", titulo: "Modelo", valor: (l) => `${textoNorauto(l.modelo ?? "—")} ${l.chassi ?? ""}`, celula: (l) => <span className="text-xs">{textoNorauto(l.modelo ?? "—")}{l.chassi && <div className="text-3xs text-muted-foreground">Chassi {l.chassi}</div>}</span> },
    { id: "ano", titulo: "Ano", valor: (l) => l.ano_modelo, celula: (l) => <>{l.ano_modelo ?? "—"}</>, numero: true },
    { id: "situacao", titulo: "Situação", valor: (l) => CLASSE_LABEL[classeDe(l)], celula: (l) => <Badge variant="secondary" className="rounded-full">{CLASSE_LABEL[classeDe(l)]}</Badge> },
    { id: "filial", titulo: "Filial", valor: (l) => nomeFilial.get(l.filial_id ?? ""), celula: (l) => <>{nomeFilial.get(l.filial_id ?? "") ?? "—"}</> },
    { id: "contrato", titulo: "Cliente / contrato", valor: (l) => l.contract_id ? ctrNome(l.contract_id) : (clienteDe(l) ? `${clienteDe(l)} (contrato a vincular)` : situacaoDe(l)), celula: (l) => <> {l.contract_id ? ctrNome(l.contract_id) : (clienteDe(l) ? `${clienteDe(l)} (contrato a vincular)` : situacaoDe(l))} </> },
    { id: "km", titulo: "Km", valor: (l) => l.km_atual, celula: (l) => <>{num(l.km_atual)}</>, numero: true }
  ];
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
      <FilterBar
        busca={{ value: busca, onChange: setBusca, placeholder: "Buscar placa, TAG, modelo, cliente, chassi ou renavam" }}
        status={{ value: classe, onChange: setClasse, opcoes: [{ value: "ativos", label: "Todos os ativos" }, ...Object.entries(CLASSE_LABEL).map(([value, label]) => ({ value, label })), { value: "todos", label: "Todos (inclui vendidos)" }] }}
        responsavel={{ value: filial, onChange: setFilial, rotulo: "Filial", opcoes: [...nomeFilial].map(([value, label]) => ({ value, label })) }}
        ativos={Number(!!busca) + Number(classe !== (placaInicial ? "todos" : "ativos")) + Number(!!filial)}
        onLimpar={() => { setBusca(""); setClasse(placaInicial ? "todos" : "ativos"); setFilial(""); }}
        extras={<Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo veículo</Button>}
      />
      <p className="text-xs text-muted-foreground">{lista.length} veículo(s)</p>
      <div className="overflow-x-auto">
        <DataTable
            linhas={lista}
            colunas={colunasCadastro}
            chave={(l) => l.id}
            tituloDetalhe={(l) => l.placa}
            textoVazio="Nenhum veículo encontrado."
            exportar={{ arquivo: "frota_cadastro", titulo: "Cadastro da frota" }}
            visoes={{ id: "frota.gestao.cadastro", estado: { busca, classe, filial }, aplicar: (e) => { setBusca(typeof e.busca === "string" ? e.busca : ""); setClasse(typeof e.classe === "string" ? e.classe : placaInicial ? "todos" : "ativos"); setFilial(typeof e.filial === "string" ? e.filial : ""); } }}
            ordemInicial={{ coluna: "km", direcao: "desc" }}
            acoesLinha={(v) => [{ id: "editar", rotulo: "Editar", onClick: () => abrir(v, "editar") }, { id: "documentos", rotulo: "Documentos", onClick: () => setDocs(v) }, ...(v.ativo ? [{ id: "transferir", rotulo: "Transferir", onClick: () => abrir(v, "transferir") }] : [])]}
          />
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
              <div><ClienteNome nome={c.contratada} className="font-semibold" /> <span className="text-xs text-muted-foreground">{c.numero_contrato}</span></div>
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
  const [filtroTransferencias, setFiltroTransferencias] = useState({ busca: "", de: "", ate: "", responsavel: "" });

  const q = useQuery({
    queryKey: ["manut-transferencias", "todas"],
    queryFn: async () => {
      // Histórico completo em páginas; o desempate por id deixa a ordem estável (sem repetir nem pular linhas).
      const linhas = await buscarTodas((de, ate) => supabase.from("manut_transferencias")
        .select("id,veiculo_id,filial_origem,filial_destino,km,data_transferencia,motivo,manut_veiculos(placa)")
        .order("created_at", { ascending: false }).order("id").range(de, ate));
      return [...new Map(linhas.map((l) => [l.id, l])).values()];
    },
  });
  const colunasTransferencias: Coluna<NonNullable<typeof q.data>[number]>[] = [
    { id: "data", titulo: "Data", valor: (l) => l.data_transferencia, celula: (l) => <span className="text-xs">{new Date(l.data_transferencia + "T12:00").toLocaleDateString("pt-BR")}</span> },
    { id: "placa", titulo: "Placa", valor: (l) => l.manut_veiculos?.placa, celula: (l) => <span className="font-semibold">{l.manut_veiculos?.placa ?? "—"}</span> },
    { id: "origem", titulo: "Origem", valor: (l) => nomeFilial.get(l.filial_origem ?? ""), celula: (l) => <>{nomeFilial.get(l.filial_origem ?? "") ?? "—"}</> },
    { id: "destino", titulo: "Destino", valor: (l) => nomeFilial.get(l.filial_destino), celula: (l) => <>{nomeFilial.get(l.filial_destino) ?? "—"}</> },
    { id: "km", titulo: "Km", valor: (l) => l.km, celula: (l) => <>{num(l.km)}</>, numero: true },
    { id: "motivo", titulo: "Motivo", valor: (l) => l.motivo, celula: (l) => <span className="text-xs">{l.motivo}</span>, detalhe: true }
  ];
  const transferenciasVisiveis = (q.data ?? []).filter((l) => (!filtroTransferencias.busca || String(`${l.manut_veiculos?.placa ?? ""} ${nomeFilial.get(l.filial_origem ?? "") ?? ""} ${nomeFilial.get(l.filial_destino) ?? ""} ${l.motivo ?? ""}`).toLocaleLowerCase("pt-BR").includes(filtroTransferencias.busca.trim().toLocaleLowerCase("pt-BR")))
      && (!filtroTransferencias.de || (l.data_transferencia ?? "").slice(0, 10) >= filtroTransferencias.de)
      && (!filtroTransferencias.ate || (l.data_transferencia ?? "").slice(0, 10) <= filtroTransferencias.ate)
      && (!filtroTransferencias.responsavel || (l.filial_destino ?? "") === filtroTransferencias.responsavel));
  return (
    <Card className="p-4">
      <p className="mb-2 text-sm text-muted-foreground">Para transferir, use o botão de setas na aba Cadastro.</p>
      <FilterBar
            busca={{ value: filtroTransferencias.busca, onChange: (busca) => setFiltroTransferencias((f) => ({ ...f, busca })) }}
            periodo={{ de: filtroTransferencias.de, ate: filtroTransferencias.ate, onChange: (de, ate) => setFiltroTransferencias((f) => ({ ...f, de, ate })) }}
            responsavel={{ value: filtroTransferencias.responsavel, onChange: (responsavel) => setFiltroTransferencias((f) => ({ ...f, responsavel })), opcoes: [...nomeFilial].map(([value, label]) => ({ value, label })) }}
            ativos={Object.values(filtroTransferencias).filter(Boolean).length}
            onLimpar={() => setFiltroTransferencias({ busca: "", de: "", ate: "", responsavel: "" })}
          />
          <DataTable
            linhas={transferenciasVisiveis}
            colunas={colunasTransferencias}
            chave={(l) => l.id}
            tituloDetalhe={(l) => `Transferência — ${l.manut_veiculos?.placa ?? "Veículo"}`}
            textoVazio="Nenhuma transferência registrada."
            exportar={{ arquivo: "frota_transferencias", titulo: "Transferências da frota" }}
            visoes={{ id: "frota.gestao.transferencias", estado: filtroTransferencias, aplicar: (e) => { setFiltroTransferencias({ busca: typeof e.busca === "string" ? e.busca : "", de: typeof e.de === "string" ? e.de : "", ate: typeof e.ate === "string" ? e.ate : "", responsavel: typeof e.responsavel === "string" ? e.responsavel : "" }); } }}
            ordemInicial={{ coluna: "data", direcao: "desc" }}
            carregando={q.isLoading} error={q.error} onRetry={() => q.refetch()}
          />
    </Card>
  );
}

function Economia({ veiculos, mensal, abast, ctrNome, hoje }: {
  veiculos: VeiculoFrota[]; mensal: Map<string, number>; hoje: string; ctrNome: (id: string | null) => string;
  abast: { veiculo_id: string | null; valor_total: number }[];
}) {
  const [filtroEconomia, setFiltroEconomia] = useState({ busca: "", responsavel: "" });
  const receita = receitaPorVeiculo(veiculos, mensal);
  const comb = new Map<string, number>();
  for (const a of abast) if (a.veiculo_id) comb.set(a.veiculo_id, (comb.get(a.veiculo_id) ?? 0) + Number(a.valor_total));
  const linhas = veiculos.map((v) => ({ v, e: economiaVeiculo(v, hoje, receita.get(v.id) ?? 0, comb.get(v.id) ?? 0) }))
    .sort((a, b) => a.e.margem - b.e.margem);

  const colunasEconomia: Coluna<(typeof linhas)[number]>[] = [
    { id: "placa", titulo: "Placa", valor: (l) => l.v.placa, celula: (l) => <span className="font-semibold">{l.v.placa}</span> },
    { id: "contrato", titulo: "Contrato", valor: (l) => l.v.contract_id ? ctrNome(l.v.contract_id) : CLASSE_LABEL[classeDe(l.v)], celula: (l) => l.v.contract_id ? <>{ctrNome(l.v.contract_id)}</> : <span className="text-muted-foreground">{CLASSE_LABEL[classeDe(l.v)]}</span> },
    { id: "receita", titulo: "Receita", valor: (l) => l.e.receita, celula: (l) => <>{brl(l.e.receita)}</>, numero: true },
    { id: "depreciacao", titulo: "Depreciação", valor: (l) => l.e.depreciacao, celula: (l) => <>{brl(l.e.depreciacao)}{l.e.estimada && l.e.depreciacao > 0 && <span className="text-muted-foreground"> (estimada)</span>}</>, numero: true },
    { id: "combustivel", titulo: "Combustível", valor: (l) => l.e.combustivel, celula: (l) => <>{brl(l.e.combustivel)}</>, numero: true },
    { id: "margem", titulo: "Margem", valor: (l) => l.e.margem, celula: (l) => <span className={l.e.margem < 0 ? "font-semibold text-destructive" : "font-semibold"}>{brl(l.e.margem)}</span>, numero: true }
  ];
  const economiaVisivel = linhas.filter((l) => (!filtroEconomia.busca || String(`${l.v.placa} ${l.v.contract_id ? ctrNome(l.v.contract_id) : CLASSE_LABEL[classeDe(l.v)]}`).toLocaleLowerCase("pt-BR").includes(filtroEconomia.busca.trim().toLocaleLowerCase("pt-BR")))
      && (!filtroEconomia.responsavel || (l.v.contract_id ?? "") === filtroEconomia.responsavel));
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
        <FilterBar
            busca={{ value: filtroEconomia.busca, onChange: (busca) => setFiltroEconomia((f) => ({ ...f, busca })) }}
            responsavel={{ value: filtroEconomia.responsavel, onChange: (responsavel) => setFiltroEconomia((f) => ({ ...f, responsavel })), opcoes: Array.from(new Map(veiculos.filter((v) => v.contract_id).map((v) => [v.contract_id!, { value: v.contract_id!, label: ctrNome(v.contract_id) }])).values()) }}
            ativos={Object.values(filtroEconomia).filter(Boolean).length}
            onLimpar={() => setFiltroEconomia({ busca: "", responsavel: "" })}
          />
          <DataTable
            linhas={economiaVisivel}
            colunas={colunasEconomia}
            chave={(l) => l.v.id}
            tituloDetalhe={(l) => l.v.placa}
            textoVazio="Nenhum veículo encontrado."
            exportar={{ arquivo: "frota_economia", titulo: "Economia da frota" }}
            visoes={{ id: "frota.gestao.economia", estado: filtroEconomia, aplicar: (e) => { setFiltroEconomia({ busca: typeof e.busca === "string" ? e.busca : "", responsavel: typeof e.responsavel === "string" ? e.responsavel : "" }); } }}
            
          />
      </Card>
    </div>
  );
}
