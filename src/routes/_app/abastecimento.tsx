import { EmpresaProvider, useEmpresa, EMPRESA_LABEL } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";
import { empresaDoCnpj, noEscopoEmpresa } from "@/lib/empresa-filial";
import { PadronizarProdutos } from "@/components/abastecimento/PadronizarProdutos";
import { SugestoesProduto, AlertasCombustivelIncompativel } from "@/components/abastecimento/SugestoesProduto";
import { ColaboradorNome } from "@/components/ColaboradorNome";
import { Link, createFileRoute } from "@tanstack/react-router";
import { mascaraCnpj } from "@/lib/mascaras";
import { NotaFiscalBadge, NotaFiscalDialog } from "@/components/abastecimento/NotaFiscalFatura";
import { cnpjPostoValido, camposIncompletos, ROTULO_CAMPO } from "@/lib/posto-cadastro";
import { confirmar } from "@/components/Confirmar";
import { CabecalhoModulo } from "@/components/dados";
import { EstadoVazio } from "@/components/EstadosLista";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fuel, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidarVeiculos, subirKmVeiculo } from "@/lib/veiculos-cache";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SemPermissao } from "@/components/sgg/shared";
import { PODE_VER } from "@/components/manutencao/shared";
import { buscaTemPlaca } from "@/lib/placa";
import { AprovacaoPagamento, ConferenciaDialog } from "@/components/abastecimento/AprovacaoPagamento";
import { BotoesRelatorioDivergencias, useConferenciaFatura } from "@/components/abastecimento/RelatorioDivergencias";
import { avisoPeriodoFatura, faturasDoPosto, periodoPadrao, periodosSelecionaveis, sistemaDaFatura, type FaturaResumo } from "@/lib/divergencias-posto";
import { useAuth } from "@/hooks/use-auth";
import { useFilial } from "@/hooks/use-filial";
import { brl, hojeISO, inicioMes, num, useAbastecimentos, useFrotaVeiculos } from "@/components/frota/data";
import { compararMedicao, conciliarTurno, consumoForaDaMedia, mediasPorVeiculo } from "@/lib/abastecimento";
import { mesmoPosto } from "@/lib/fatura-posto";
import { emRevisao, soCombustivel } from "@/lib/base-consumo";
import { PERIODICIDADES, noPeriodo, periodoDe, precoMedioDe, precosMedios, produtoPreco as produtoPrecoDe, type Periodicidade } from "@/lib/preco-medio";
import { useServerFn } from "@tanstack/react-start";
import { analisarAbastecimentos, type ResultadoAuditoria } from "@/lib/abastecimento-auditoria.functions";
import { CupomDialog } from "@/components/abastecimento/CupomConferencia";
import { PlanilhaSync } from "@/components/abastecimento/PlanilhaSync";
import { FaturasImportadas, ImportarFaturaPosto } from "@/components/abastecimento/ImportarFaturaPosto";
import { FotosDialog, type FotosLanc } from "@/components/abastecimento/FotosDialog";
import { ALERTAS_KEY, AlertaDialog, ListaAlertas, PainelAlertas, useAlertas } from "@/components/abastecimento/Alertas";
import { ColaboradoresDatalist } from "@/components/sgg/ColaboradoresDatalist";
import { RelatorioMensalVeiculo } from "@/components/abastecimento/RelatorioMensalVeiculo";
import { RevisaoMonday } from "@/components/abastecimento/RevisaoMonday";
import { Duplicidades } from "@/components/abastecimento/Duplicidades";
import { RevisaoPrecos, usePrecosParaRevisar } from "@/components/abastecimento/RevisaoPrecos";
import { DemonstrativoFiliais } from "@/components/abastecimento/DemonstrativoFiliais";
import { PainelMediasModelo } from "@/components/abastecimento/PainelMediasModelo";

const ABAS = ["interno", "externo", "medias", "relatorio-veiculo", "lancamentos", "revisao-precos", "revisao-monday", "alertas", "aprovacao"] as const;
export const Route = createFileRoute("/_app/abastecimento")({
  validateSearch: (s: Record<string, unknown>): { aba?: (typeof ABAS)[number]; filial?: string; fatura?: string } => ({
    ...(typeof s.aba === "string" && (ABAS as readonly string[]).includes(s.aba) ? { aba: s.aba as (typeof ABAS)[number] } : {}),
    ...(typeof s.filial === "string" && s.filial ? { filial: s.filial } : {}),
    ...(typeof s.fatura === "string" && /^[0-9a-f-]{36}$/i.test(s.fatura) ? { fatura: s.fatura } : {}),
  }),
  component: Page,
  head: () => ({
    meta: [
      { title: "Gestão de abastecimento | Norauto" },
      { name: "description", content: "Postos internos com abertura e fechamento diário, postos externos com contrato e medição mensal, e médias de consumo por veículo." },
      { property: "og:title", content: "Gestão de abastecimento | Norauto" },
      { property: "og:description", content: "Controle diário do posto interno, medição dos postos externos e consumo por veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Posto = {
  id: string; nome: string; tipo: string; filial_id: string | null; combustivel: string; capacidade_litros: number | null;
  fornecedor: string | null; cnpj: string | null; contrato_numero: string | null; preco_litro: number | null;
  vigencia_inicio: string | null; vigencia_fim: string | null; dia_fechamento: number | null; ativo: boolean;
  periodicidade_fechamento: Periodicidade;
};
/** Lançamento é deste posto: pelo cadastro ou, nos que vieram da planilha sem posto vinculado, pelo nome. */
const doPosto = (p: Posto) => (a: { posto_id: string | null; posto?: string | null }) =>
  a.posto_id === p.id || (!a.posto_id && (mesmoPosto(a.posto ?? null, p.nome) || mesmoPosto(a.posto ?? null, p.fornecedor)));
type Turno = {
  id: string; posto_id: string; data: string; estoque_abertura: number; encerrante_abertura: number | null; entradas_litros: number;
  nota_entrada: string | null; estoque_fechamento: number | null; encerrante_fechamento: number | null; status: string; filial_id: string | null; observacoes: string | null;
};

function usePostos() {
  return useQuery({ queryKey: ["frota-postos"], queryFn: async () => {
    const { data, error } = await supabase.from("frota_postos").select("*").order("nome");
    if (error) throw error; return (data ?? []) as Posto[];
  } });
}
function useTurnos(desde: string) {
  return useQuery({ queryKey: ["frota-turnos", desde], queryFn: async () => {
    const { data, error } = await supabase.from("frota_posto_turnos").select("*").gte("data", desde).order("data", { ascending: false });
    if (error) throw error; return (data ?? []) as Turno[];
  } });
}
async function uid() { return (await supabase.auth.getUser()).data.user?.id ?? null; }

function Page() { return <EmpresaProvider><PageEmpresa /></EmpresaProvider>; }

function PageEmpresa() {
  const { isAnyRole, rolesLoading } = useAuth();
  const filial = useFilial();
  const { empresa } = useEmpresa();
  const { aba, filial: filialAlerta, fatura } = Route.useSearch();
  const [buscaForn, setBuscaForn] = useState("");
  const postos = usePostos();
  const veiculos = useFrotaVeiculos();
  const d60 = new Date(Date.now() - 62 * 864e5).toISOString().slice(0, 10);
  const [mes, setMes] = useState(hojeISO().slice(0, 7));
  // Carrega todos os lançamentos do sistema: o resumo, os preços médios, as médias e a lista
  // podem olhar o histórico inteiro; postos e relatório mensal continuam usando o mês escolhido.
  const abastQ = useAbastecimentos("2000-01-01");
  // NRT · LOG · Consolidado: cada lançamento pertence à empresa da sua filial (raiz do CNPJ).
  const empDaFilial = useMemo(() => new Map(filial.permitidas.map((f) => [f.id, empresaDoCnpj(f.cnpj)])), [filial.permitidas]);
  const abastData = useMemo(() => abastQ.data?.filter((a) => noEscopoEmpresa(empresa, a.filial_id ? empDaFilial.get(a.filial_id) ?? null : null)), [abastQ.data, empresa, empDaFilial]);
  const abast = { ...abastQ, data: abastData };
  const filiaisEmp = filial.permitidas.filter((f) => noEscopoEmpresa(empresa, empresaDoCnpj(f.cnpj)));
  const [escopo, setEscopo] = useState<"tudo" | "mes">("tudo");
  const turnos = useTurnos(d60);
  const [novoPosto, setNovoPosto] = useState<"interno" | "externo" | null>(null);
  const veic = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  const todosAbast = useMemo(() => abast.data ?? [], [abast.data]);
  const revisao = usePrecosParaRevisar(todosAbast);
  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;

  const doMes = (abast.data ?? []).filter((a) => a.data.startsWith(mes));
  // Gestão (KPIs, médias, ranking, demonstrativo): só combustível — Arla, aditivos e óleo ficam fora.
  const baseTudo = escopo === "tudo" ? (abast.data ?? []) : doMes;
  const confirmados = new Set(revisao.ajustes.filter((a) => a.status === "mantido").map((a) => a.abastecimento_id).filter((x): x is string => !!x));
  const base = soCombustivel(baseTudo, confirmados);
  const emRevisaoN = baseTudo.filter((a) => emRevisao(a, confirmados)).length;
  const foraDaBase = baseTudo.length - base.length - emRevisaoN;
  const datas = base.map((a) => a.data).sort();
  const rotuloEscopo = escopo === "tudo"
    ? (datas.length ? `todo o sistema · ${dataBR(datas[0])} a ${dataBR(datas[datas.length - 1])}` : "todo o sistema")
    : `mês de ${new Date(mes + "-15T12:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}`;
  const combMes = base;
  const litros = combMes.reduce((s, a) => s + Number(a.litros), 0);
  const valor = base.reduce((s, a) => s + Number(a.valor_total), 0);
  const valorComb = combMes.reduce((s, a) => s + Number(a.valor_total), 0);
  const medias = mediasPorVeiculo(base.map((a) => ({ ...a, litros: Number(a.litros), valor_total: Number(a.valor_total) })));
  const comKml = medias.filter((m) => m.kml);
  const kmlMedio = comKml.length ? comKml.reduce((s, m) => s + (m.kml as number), 0) / comKml.length : null;
  const fora = consumoForaDaMedia(medias.map((m) => ({ placa: m.placa, kml: m.kml, modelo: veic.get(m.veiculo_id ?? "")?.modelo ?? "?" })));
  const internos = (postos.data ?? []).filter((p) => p.tipo === "interno");
  const externos = (postos.data ?? []).filter((p) => p.tipo === "externo");
  const turnosAbertosAtrasados = (turnos.data ?? []).filter((t) => t.status === "aberto" && t.data < hojeISO());

  const termoForn = buscaForn.trim().toLowerCase();
  const soDigitos = termoForn.replace(/\D/g, "");
  const externosVis = termoForn ? externos.filter((p) => [p.nome, p.fornecedor, p.contrato_numero].some((v) => (v ?? "").toLowerCase().includes(termoForn)) || (soDigitos.length >= 3 && (p.cnpj ?? "").replace(/\D/g, "").includes(soDigitos))) : externos;
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <CabecalhoModulo icone={Fuel} titulo="Gestão de abastecimento" descricao={<>Posto interno com abertura e fechamento diário, postos externos com contrato e medição mensal.</>} />
        <div className="flex flex-wrap items-center gap-2">
          <SeletorEmpresa />
          <div className="flex rounded-md border p-0.5" role="group" aria-label="Período da análise">
            <Button size="sm" variant={escopo === "tudo" ? "default" : "ghost"} className="h-8" onClick={() => setEscopo("tudo")}>Todos os lançamentos</Button>
            <Button size="sm" variant={escopo === "mes" ? "default" : "ghost"} className="h-8" onClick={() => setEscopo("mes")}>Só o mês</Button>
          </div>
          <Input type="month" className="w-40" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {abast.isLoading ? "Carregando todos os lançamentos…" : <>Análise de <b>{num(base.length)}</b> lançamento(s) — {rotuloEscopo}. Postos externos e relatório mensal por veículo usam o mês escolhido.{foraDaBase > 0 && <> Só combustível: {num(foraDaBase)} lançamento(s) de Arla, aditivo, óleo e outros itens ficaram fora das médias, KPIs e rankings (continuam na conferência e no pagamento do posto).</>}{emRevisaoN > 0 && <> <Link to="/abastecimento" search={{ aba: "revisao-monday" }} hash="abas" className="font-bold text-warning underline underline-offset-2">{num(emRevisaoN)} lançamento(s) com litros ou valor em formato duvidoso</Link> (ex.: 1.090 lido como 1,09) estão fora das médias até serem corrigidos ou confirmados na aba "Revisão Monday".</>}</>}
      </p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi l={escopo === "tudo" ? "Litros de combustível (todos)" : "Litros de combustível no mês"} v={num(litros)} />
        <Kpi l={escopo === "tudo" ? "Valor em combustível (todos)" : "Valor em combustível no mês"} v={brl(valor)} />
        <Kpi l="Preço médio / litro (combustível)" v={litros ? precoL(valorComb / litros) : "—"} />
        <Kpi l="Média geral km/l" v={kmlMedio == null ? "—" : num(kmlMedio, 2)} />
        <Kpi l="Turnos sem fechamento" v={num(turnosAbertosAtrasados.length)} alerta={turnosAbertosAtrasados.length > 0} />
      </div>
      {!filial.carregando && !filial.ativa && !abast.isLoading && <DemonstrativoFiliais lancamentos={base} filiais={filiaisEmp} turnos={turnosAbertosAtrasados} periodo={rotuloEscopo} />}
      <PrecosPorProduto titulo={`Preço médio por produto ${filial.ativa ? `— ${filial.ativa.nome}` : `— ${EMPRESA_LABEL[empresa]}`} — ${rotuloEscopo}`} lancs={base} />

      <Tabs id="abas" className="scroll-mt-4" key={aba ?? "inicio"} defaultValue={aba ?? "interno"}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="interno">Posto interno (diário)</TabsTrigger>
          <TabsTrigger value="externo">Postos externos (medição)</TabsTrigger>
          <TabsTrigger value="medias">Médias por veículo</TabsTrigger>
          <TabsTrigger value="relatorio-veiculo">Relatório mensal por veículo</TabsTrigger>
          <TabsTrigger value="lancamentos">Lançamentos</TabsTrigger>
          <TabsTrigger value="revisao-precos">Revisão de preços{revisao.achados.length ? ` (${revisao.achados.length})` : ""}</TabsTrigger>
          <TabsTrigger value="revisao-monday">Revisão Monday{emRevisaoN ? ` (${emRevisaoN})` : ""}</TabsTrigger>
          <TabsTrigger value="duplicidades">Duplicidades</TabsTrigger>
          <TabsTrigger value="alertas">Alertas</TabsTrigger>
          <TabsTrigger value="aprovacao">Aprovação de pagamento</TabsTrigger>
        </TabsList>

        <TabsContent value="interno" className="space-y-3">
          <div className="flex justify-end"><Button variant="outline" onClick={() => setNovoPosto("interno")}><Plus className="mr-1 h-4 w-4" />Cadastrar posto interno</Button></div>
          {internos.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum posto interno cadastrado. Cadastre o tanque de cada filial para começar a abertura e o fechamento diário.</Card>}
          {internos.map((p) => <PostoInterno key={p.id} posto={p} turnos={(turnos.data ?? []).filter((t) => t.posto_id === p.id)} abast={abast.data ?? []} veiculos={veiculos.data ?? []} />)}
        </TabsContent>

        <TabsContent value="externo" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><Input className="h-9 w-72" placeholder="Buscar posto, fornecedor ou CNPJ" value={buscaForn} onChange={(e) => setBuscaForn(e.target.value)} aria-label="Buscar fornecedor" /><Button variant="outline" onClick={() => setNovoPosto("externo")}><Plus className="mr-1 h-4 w-4" />Cadastrar posto externo</Button></div>
          {externos.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum posto externo cadastrado. Cadastre o posto com o contrato e o tipo de fechamento (semanal, quinzenal ou mensal). O preço é a média dos lançamentos de cada produto.</Card>}
          {buscaForn.trim() && externosVis.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum posto ou fornecedor encontrado para "{buscaForn}".</Card>}
          {externosVis.map((p) => <PostoExterno key={p.id} posto={p} mes={mes} abast={(abast.data ?? []).filter(doPosto(p))} veiculos={veiculos.data ?? []} />)}
        </TabsContent>

        <TabsContent value="medias" className="space-y-3">
          <PainelMediasModelo lancs={base} veiculos={veiculos.data ?? []} periodo={`Período: ${rotuloEscopo}`} />
          {fora.length > 0 && (
            <Card className="border-2 border-destructive p-3 text-sm">
              <b>Consumo acima do normal ({fora.length}):</b> {fora.map((f) => `${f.placa} (${num(f.kml as number, 2)} km/l)`).join(", ")}. Mais de 15% pior que veículos do mesmo modelo — verificar condução, vazamento, manutenção ou desvio.
            </Card>
          )}
          <Card className="overflow-x-auto p-3">
            <Table>
              <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km rodado</TableHead><TableHead className="text-right">km/l</TableHead><TableHead className="text-right">R$/km</TableHead></TableRow></TableHeader>
              <TableBody>
                {medias.map((m) => (
                  <TableRow key={m.placa}>
                    <TableCell className="font-semibold">{m.placa}</TableCell>
                    <TableCell className="text-xs">{veic.get(m.veiculo_id ?? "")?.modelo ?? "—"}</TableCell>
                    <TableCell className="text-right text-xs">{num(m.litros, 1)}</TableCell>
                    <TableCell className="text-right text-xs">{brl(m.valor)}</TableCell>
                    <TableCell className="text-right text-xs">{m.km == null ? "—" : num(m.km)}</TableCell>
                    <TableCell className="text-right text-xs font-semibold">{m.kml == null ? "—" : num(m.kml, 2)}</TableCell>
                    <TableCell className="text-right text-xs">{m.custoKm == null ? "—" : `R$ ${num(m.custoKm, 2)}`}</TableCell>
                  </TableRow>
                ))}
                {!medias.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Sem abastecimentos no período.</TableCell></TableRow>}
              </TableBody>
            </Table>
            <p className="mt-2 text-xs text-muted-foreground">A média km/l precisa de pelo menos dois abastecimentos com km no período; o primeiro abastecimento serve de base.</p>
          </Card>
        </TabsContent>

        <TabsContent value="relatorio-veiculo" className="space-y-3">
          <RelatorioMensalVeiculo mes={mes} abast={abast.data ?? []} veiculos={veiculos.data ?? []} />
        </TabsContent>

        <TabsContent value="lancamentos" className="space-y-3">
          <PlanilhaSync />
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold">Fatura ou extrato do posto</div>
                <p className="text-sm text-muted-foreground">Envie o PDF ou a planilha do posto para comparar com os lançamentos: o que confere, o que está diferente e o que falta. O que falta é lançado, as diferenças viram alertas e o hodômetro é atualizado.</p>
              </div>
              <ImportarFaturaPosto postos={postos.data ?? []} veiculos={veiculos.data ?? []} />
            </div>
            <FaturasImportadas />
          </Card>
          <Lancamentos itens={base} postos={postos.data ?? []} />
        </TabsContent>

        <TabsContent value="revisao-monday"><RevisaoMonday /></TabsContent>
        <TabsContent value="duplicidades"><Duplicidades /></TabsContent>
        <TabsContent value="revisao-precos">
          <div className="space-y-4"><PadronizarProdutos veiculos={veiculos.data ?? []} medias={medias} periodoMedia={rotuloEscopo} carregandoContexto={veiculos.isLoading || abast.isLoading} erroContexto={veiculos.error || abast.error} /><SugestoesProduto key={filialAlerta ?? "todas"} filialInicial={filialAlerta} /><AlertasCombustivelIncompativel /><RevisaoPrecos abast={todosAbast} carregandoFonte={abast.isLoading} erroFonte={abast.error} recarregarFonte={() => void abast.refetch()} /></div>
        </TabsContent>

        <TabsContent value="alertas">
          <PainelAlertas />
        </TabsContent>

        <TabsContent value="aprovacao">
          <AprovacaoPagamento {...(fatura ? { faturaInicial: fatura } : {})} />
        </TabsContent>
      </Tabs>

      <PostoDialog tipo={novoPosto} onClose={() => setNovoPosto(null)} />
    </div>
  );
}

function Lancamentos({ itens, postos }: { itens: { id: string; data: string; placa: string | null; posto_id: string | null; posto?: string | null; foto_bomba?: string | null; foto_hodometro?: string | null; foto_cupom?: string | null; litros: number | string; valor_total: number | string; km: number | null; motorista: string | null }[]; postos: Posto[] }) {
  const analisar = useServerFn(analisarAbastecimentos);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [res, setRes] = useState<ResultadoAuditoria | null>(null);
  const [rodando, setRodando] = useState(false);
  const qc = useQueryClient();
  const [analisados, setAnalisados] = useState<string[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);
  const [cupomDe, setCupomDe] = useState<{ id: string; placa: string | null; data: string } | null>(null);
  const [fotosDe, setFotosDe] = useState<FotosLanc | null>(null);
  const alertasQ = useAlertas({ abastecimentoIds: analisados });
  const [busca, setBusca] = useState("");
  const vis = busca.trim() ? itens.filter((a) => buscaTemPlaca(a.placa, busca) || (a.motorista ?? "").toLowerCase().includes(busca.trim().toLowerCase())) : itens;
  const [limite, setLimite] = useState(300);
  const mostrados = vis.slice(0, limite);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todos = mostrados.length > 0 && mostrados.every((a) => sel.has(a.id));
  const rodar = async () => {
    if (!sel.size) return toast.error("Selecione ao menos um abastecimento.");
    if (sel.size > 200) return toast.error("Selecione no máximo 200 por análise.");
    setRodando(true); setRes(null);
    try { const ids = [...sel]; setRes(await analisar({ data: { ids } })); setAnalisados(ids); qc.invalidateQueries({ queryKey: ALERTAS_KEY }); } catch (e) { toast.error(e instanceof Error ? e.message : "Falha na análise."); }
    finally { setRodando(false); }
  };
  const achados = res ? [...res.regras, ...res.ia] : [];
  const porId = new Set(achados.map((a) => a.id));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-8 w-56" placeholder="Buscar placa (com ou sem -) ou motorista" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <span className="text-sm text-muted-foreground">{vis.length} lançamento(s) · {sel.size} selecionado(s)</span>
        <Button size="sm" onClick={rodar} disabled={rodando || !sel.size}>{rodando ? "Analisando…" : "Verificar duplicidades e valores (IA)"}</Button>
        {sel.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Limpar seleção</Button>}
      </div>
      {res && (
        <Card className="space-y-2 p-3">
          {res.iaErro && <p className="text-sm text-destructive">{res.iaErro}</p>}
          {res.resumo && <p className="text-sm">{res.resumo}</p>}
          {res.salvarErro && <p className="text-sm text-destructive">{res.salvarErro}</p>}
          {!achados.length ? <EstadoVazio texto="Nenhuma duplicidade ou inconsistência encontrada." />
            : <ListaAlertas alertas={alertasQ.data ?? []} onAbrir={setAberto} />}
          <p className="text-xs text-muted-foreground">A análise só aponta; nenhum lançamento é alterado. Os alertas ficam na aba Alertas para acompanhamento até a resolução.</p>
        </Card>
      )}
      <AlertaDialog id={aberto} onClose={() => setAberto(null)} />
      <CupomDialog lancamento={cupomDe} onClose={() => setCupomDe(null)} />
      <FotosDialog lanc={fotosDe} onClose={() => setFotosDe(null)} />
      <Card className="overflow-x-auto p-3">
        <Table>
          <TableHeader><TableRow><TableHead><input type="checkbox" aria-label="Selecionar todos" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(mostrados.slice(0, 200).map((a) => a.id)))} /></TableHead><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Posto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Motorista</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {mostrados.map((a) => (
              <TableRow key={a.id} className={porId.has(a.id) ? "bg-destructive/10" : ""}>
                <TableCell><input type="checkbox" aria-label={`Selecionar ${a.placa}`} checked={sel.has(a.id)} onChange={() => toggle(a.id)} /></TableCell>
                <TableCell className="text-xs">{new Date(a.data + "T12:00").toLocaleDateString("pt-BR")}</TableCell>
                <TableCell className="font-semibold">{a.placa}</TableCell>
                <TableCell className="text-xs">{postos.find((p) => p.id === a.posto_id)?.nome ?? a.posto ?? "—"}</TableCell>
                <TableCell className="text-right text-xs">{num(Number(a.litros), 1)}</TableCell>
                <TableCell className="text-right text-xs">{brl(Number(a.valor_total))}</TableCell>
                <TableCell className="text-right text-xs">{a.km == null ? "—" : num(a.km)}</TableCell>
                <TableCell className="text-xs"><ColaboradorNome nome={a.motorista} /></TableCell>
                <TableCell className="whitespace-nowrap">
                  {a.foto_bomba && <Button size="sm" variant="outline" className="mr-1 h-7 px-2 text-xs" onClick={() => setFotosDe({ id: a.id, placa: a.placa, data: a.data, motorista: a.motorista, foto_bomba: a.foto_bomba ?? null, foto_hodometro: a.foto_hodometro ?? null, foto_cupom: a.foto_cupom ?? null })}>Fotos</Button>}
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setCupomDe({ id: a.id, placa: a.placa, data: a.data })}>Conferir cupom</Button>
                </TableCell>
              </TableRow>
            ))}
            {!vis.length && <TableRow><TableCell colSpan={9} className="text-sm text-muted-foreground">{busca ? "Nenhum lançamento com essa placa ou motorista no período." : "Sem lançamentos no período."}</TableCell></TableRow>}
          </TableBody>
        </Table>
        {vis.length > mostrados.length && (
          <div className="mt-2 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            Mostrando {num(mostrados.length)} de {num(vis.length)}.
            <Button size="sm" variant="outline" onClick={() => setLimite((l) => l + 500)}>Mostrar mais</Button>
            <Button size="sm" variant="ghost" onClick={() => setLimite(vis.length)}>Mostrar todos</Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Preço por litro no padrão brasileiro: R$ 6,520 (vírgula decimal, 3 casas). */
const precoL = (n: number) => `R$ ${num(n, 3)}`;
const dataBR = (d: string) => new Date(d + "T12:00").toLocaleDateString("pt-BR");

function Kpi({ l, v, alerta }: { l: string; v: string; alerta?: boolean }) {
  return <Card className={`p-3 ${alerta ? "border-2 border-destructive" : ""}`}><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-bold text-primary">{v}</div></Card>;
}

function PrecosPorProduto({ titulo, lancs, referencia }: { titulo: string; lancs: { combustivel: string | null; litros: number | string; valor_total: number | string }[]; referencia?: { produto: string; preco: number } | null }) {
  const precos = precosMedios(lancs);
  return (
    <Card className="overflow-x-auto p-3">
      <div className="mb-2 text-sm font-semibold">{titulo}</div>
      {!precos.length ? <p className="text-sm text-muted-foreground">Sem lançamentos no período.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Produto</TableHead><TableHead className="text-right">Lançamentos</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Preço médio / L</TableHead><TableHead className="text-right">Menor</TableHead><TableHead className="text-right">Maior</TableHead></TableRow></TableHeader>
          <TableBody>
            {precos.map((p) => {
              const dif = referencia && referencia.produto === p.produto && p.media != null ? p.media - referencia.preco : null;
              return (
                <TableRow key={p.produto}>
                  <TableCell className="font-medium">{p.produto}</TableCell>
                  <TableCell className="text-right text-xs">{num(p.lancamentos)}</TableCell>
                  <TableCell className="text-right text-xs">{num(p.litros, 1)}</TableCell>
                  <TableCell className="text-right text-xs">{brl(p.valor)}</TableCell>
                  <TableCell className="text-right font-semibold">
                    {p.media == null ? "—" : precoL(p.media)}
                    {dif != null && Math.abs(dif) >= 0.001 && <div className={`text-xs ${dif > 0 ? "text-destructive" : "text-muted-foreground"}`}>{dif > 0 ? "+" : ""}{num(dif, 3)} vs contrato</div>}
                  </TableCell>
                  <TableCell className="text-right text-xs">{p.menor == null ? "—" : precoL(p.menor)}</TableCell>
                  <TableCell className="text-right text-xs">{p.maior == null ? "—" : precoL(p.maior)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Preço médio = valor total ÷ litros de cada produto, pelos lançamentos do sistema. Diesel sem especificação conta como Diesel S10.</p>
    </Card>
  );
}

function PostoDialog({ tipo, onClose, editar }: { tipo: "interno" | "externo" | null; onClose: () => void; editar?: Posto }) {
  const qc = useQueryClient();
  const { permitidas, ativa } = useFilial();
  const vazio = { nome: "", filial_id: "", combustivel: "Diesel S10", capacidade: "", fornecedor: "", cnpj: "", contrato: "", preco: "", inicio: "", fim: "", dia: "", periodicidade: "mensal" as Periodicidade };
  const [f, setF] = useState(editar ? {
    nome: editar.nome, filial_id: editar.filial_id ?? "", combustivel: editar.combustivel ?? "", capacidade: editar.capacidade_litros?.toString() ?? "",
    fornecedor: editar.fornecedor ?? "", cnpj: editar.cnpj ?? "", contrato: editar.contrato_numero ?? "", preco: editar.preco_litro?.toString() ?? "",
    inicio: editar.vigencia_inicio ?? "", fim: editar.vigencia_fim ?? "", dia: editar.dia_fechamento?.toString() ?? "", periodicidade: editar.periodicidade_fechamento ?? "mensal",
  } : vazio);
  const [tentou, setTentou] = useState(Boolean(editar));
  const incompletos = tipo === "externo" ? camposIncompletos(f) : [];
  const cnpjRuim = Boolean(f.cnpj.trim()) && !cnpjPostoValido(f.cnpj);
  const marca = (c: "fornecedor" | "cnpj" | "contrato" | "inicio" | "fim") => (tentou && incompletos.includes(c)) || (c === "cnpj" && cnpjRuim && f.cnpj.replace(/\D/g, "").length >= 14) ? "border-destructive" : "";
  if (!tipo) return null;
  const salvar = async () => {
    if (f.nome.trim().length < 2) return toast.error("Informe o nome do posto.");
    const filial = f.filial_id || ativa?.id || permitidas[0]?.id;
    if (!filial) return toast.error("Escolha a filial.");
    if (f.dia && (Number(f.dia) < 1 || Number(f.dia) > 31)) return toast.error("Dia de fechamento entre 1 e 31.");
    if (tipo === "externo") {
      if (f.cnpj.trim() && !cnpjPostoValido(f.cnpj)) { setTentou(true); return toast.error("CNPJ inválido: confira os 14 números (os dois últimos são dígitos de verificação)."); }
      if (incompletos.length) {
        setTentou(true);
        const ok = await confirmar(`Campos incompletos: ${incompletos.map((c) => ROTULO_CAMPO[c]).join(", ")}. Salvar mesmo assim?`);
        if (!ok) return;
      }
    }
    const dados = {
      nome: f.nome.trim(), tipo, filial_id: filial, combustivel: f.combustivel,
      capacidade_litros: f.capacidade ? Number(f.capacidade) : null, fornecedor: f.fornecedor || null, cnpj: f.cnpj || null,
      contrato_numero: f.contrato || null, preco_litro: f.preco ? Number(f.preco) : null,
      vigencia_inicio: f.inicio || null, vigencia_fim: f.fim || null,
      dia_fechamento: f.periodicidade === "mensal" && f.dia ? Number(f.dia) : null, periodicidade_fechamento: f.periodicidade,
    };
    if (editar) {
      const { data: gravados, error: erroEd } = await supabase.from("frota_postos").update(dados).eq("id", editar.id).select("id");
      if (erroEd) return toast.error(erroEd.message);
      if (!gravados?.length) return toast.error("A alteração não foi gravada: seu perfil não tem permissão para editar postos desta filial. Peça a um admin ou gerente geral.");
      toast.success("Dados do posto atualizados.");
      await qc.invalidateQueries({ queryKey: ["frota-postos"] });
      onClose(); return;
    }
    const { error } = await supabase.from("frota_postos").insert(dados);
    if (error) return toast.error(error.message);
    const nomeFilial = permitidas.find((p) => p.id === filial)?.nome;
    toast.success(ativa && ativa.id !== filial ? `Posto cadastrado em ${nomeFilial}. Para vê-lo, escolha essa filial ou "Todas" no topo.` : "Posto cadastrado.");
    qc.invalidateQueries({ queryKey: ["frota-postos"] });
    setF(vazio); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editar ? "Editar dados do posto · " : ""}{tipo === "interno" ? "Posto interno (tanque da filial)" : "Posto externo com contrato"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>Nome</Label><Input value={f.nome} maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder={tipo === "interno" ? "Tanque Barcarena" : "Posto Ipiranga BR-316"} /></div>
          <div><Label>Filial</Label>
            <Select value={f.filial_id} onValueChange={(v) => setF({ ...f, filial_id: v })}><SelectTrigger><SelectValue placeholder={ativa?.nome ?? "Escolha"} /></SelectTrigger>
              <SelectContent>{permitidas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Combustível</Label><Input value={f.combustivel} onChange={(e) => setF({ ...f, combustivel: e.target.value })} /></div>
          {tipo === "interno" ? (
            <div><Label>Capacidade do tanque (L)</Label><Input type="number" value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} /></div>
          ) : (
            <>
              <div><Label>Fornecedor</Label><Input className={marca("fornecedor")} aria-invalid={marca("fornecedor") ? true : undefined} value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></div>
              <div><Label>CNPJ</Label><Input className={marca("cnpj")} aria-invalid={marca("cnpj") ? true : undefined} value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} />{cnpjRuim && f.cnpj.replace(/\D/g, "").length >= 14 && <p className="mt-1 text-xs text-destructive">CNPJ inválido.</p>}</div>
              <div><Label>Nº do contrato</Label><Input className={marca("contrato")} aria-invalid={marca("contrato") ? true : undefined} value={f.contrato} onChange={(e) => setF({ ...f, contrato: e.target.value })} /></div>
              <div><Label>Fechamento</Label>
                <Select value={f.periodicidade} onValueChange={(v) => setF({ ...f, periodicidade: v as Periodicidade })}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PERIODICIDADES.map((p) => <SelectItem key={p.v} value={p.v}>{p.l}</SelectItem>)}</SelectContent></Select></div>
              {f.periodicidade === "mensal" ? (
                <div><Label>Dia de fechamento (opcional)</Label><Input type="number" min={1} max={31} placeholder="Fim do mês" value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} /></div>
              ) : <div />}
              <div><Label>Preço de referência do contrato (opcional)</Label><Input type="number" step="0.001" placeholder="Só para comparar" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} /></div>
              {tentou && incompletos.length > 0 && <p className="col-span-2 text-xs text-destructive">Incompleto: {incompletos.map((c) => ROTULO_CAMPO[c]).join(", ")}.</p>}
              <p className="col-span-2 text-xs text-muted-foreground">O preço usado no fechamento é a média dos lançamentos do sistema em cada produto (Diesel S10, Gasolina, Arla 32…), calculada para cada período.</p>
              <div><Label>Vigência início</Label><Input className={marca("inicio")} aria-invalid={marca("inicio") ? true : undefined} type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></div>
              <div><Label>Vigência fim</Label><Input className={marca("fim")} aria-invalid={marca("fim") ? true : undefined} type="date" value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} /></div>
            </>
          )}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LancarAbastecimento({ posto, turnoId, veiculos, precoPadrao }: { posto: Posto; turnoId?: string; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean; tag_cliente?: string | null }[]; precoPadrao?: number | null }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ placa: "", litros: "", km: "", valor: "", motorista: "", data: hojeISO() });
  const lancar = async () => {
    const v = veiculos.find((x) => x.placa === f.placa.trim().toUpperCase().replace("-", ""));
    const litros = Number(f.litros);
    if (!v) return toast.error("Placa não encontrada na frota.");
    if (!(litros > 0)) return toast.error("Informe os litros.");
    const km = f.km ? Number(f.km) : null;
    if (km != null && km < v.km_atual - 50) return toast.error(`Km menor que o último registrado (${num(v.km_atual)}).`);
    const valor = f.valor ? Number(f.valor) : litros * Number(precoPadrao ?? 0);
    const { error } = await supabase.from("frota_abastecimentos").insert({
      veiculo_id: v.id, placa: v.placa, data: turnoId ? hojeISO() : f.data, litros, valor_total: valor, km,
      combustivel: posto.combustivel, posto: posto.nome, posto_id: posto.id, turno_id: turnoId ?? null,
      motorista: f.motorista || null, origem: posto.tipo, filial_id: posto.filial_id,
    });
    if (error?.code === "23505") return toast.error(`${v.placa}: este abastecimento já foi lançado (mesmo dia, km, litros e valor). Não é permitido lançar em duplicidade.`);
    if (error) return toast.error(error.message);
    const kmErro = km != null ? await subirKmVeiculo(v.id, km) : null;
    if (kmErro) toast.warning(`Abastecimento salvo, mas o hodômetro de ${v.placa} não foi atualizado: ${kmErro.message}`);
    else toast.success(`${v.placa}: ${num(litros, 1)} L lançados.`);
    setF({ ...f, placa: "", litros: "", km: "", valor: "", motorista: "" });
    qc.invalidateQueries({ queryKey: ["frota-abastecimentos"] });
    invalidarVeiculos(qc);
  };
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
      <Input placeholder="Placa" list="placas-frota" value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value })} />
      <datalist id="placas-frota">{veiculos.filter((v) => v.ativo).map((v) => <option key={v.id} value={v.placa}>{v.tag_cliente ? `TAG ${v.tag_cliente}` : undefined}</option>)}</datalist>
      <Input type="number" placeholder="Litros" value={f.litros} onChange={(e) => setF({ ...f, litros: e.target.value })} />
      <Input type="number" placeholder="Km (hodômetro)" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} />
      <Input type="number" placeholder={precoPadrao ? `Valor (padrão R$ ${precoPadrao}/L)` : "Valor R$"} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
      <ColaboradoresDatalist id="colabs-abast" />
      <Input placeholder="Motorista" list="colabs-abast" value={f.motorista} onChange={(e) => setF({ ...f, motorista: e.target.value })} />
      {!turnoId && <Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />}
      <Button onClick={lancar}>Lançar</Button>
    </div>
  );
}

function PostoInterno({ posto, turnos, abast, veiculos }: { posto: Posto; turnos: Turno[]; abast: { turno_id: string | null; litros: number; valor_total: number; data: string }[]; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean; tag_cliente?: string | null }[] }) {
  const qc = useQueryClient();
  const hoje = hojeISO();
  const turnoHoje = turnos.find((t) => t.data === hoje);
  const ultimoFechado = turnos.find((t) => t.status === "fechado");
  const [ab, setAb] = useState({ estoque: "", encerrante: "" });
  const [fe, setFe] = useState({ entradas: "", nota: "", estoque: "", encerrante: "", obs: "" });
  const saidas = (t: Turno) => abast.filter((a) => a.turno_id === t.id).reduce((s, a) => s + Number(a.litros), 0);
  const custoMedio = (() => {
    const l = abast.filter((a) => a.turno_id && turnos.some((t) => t.id === a.turno_id));
    const lt = l.reduce((s, a) => s + Number(a.litros), 0);
    return lt ? l.reduce((s, a) => s + Number(a.valor_total), 0) / lt : null;
  })();

  const abrir = async () => {
    const estoque = ab.estoque ? Number(ab.estoque) : Number(ultimoFechado?.estoque_fechamento ?? NaN);
    if (!(estoque >= 0)) return toast.error("Informe o estoque medido na abertura.");
    const { error } = await supabase.from("frota_posto_turnos").insert({
      posto_id: posto.id, data: hoje, estoque_abertura: estoque,
      encerrante_abertura: ab.encerrante ? Number(ab.encerrante) : ultimoFechado?.encerrante_fechamento ?? null,
      aberto_por: await uid(), filial_id: posto.filial_id,
    });
    if (error) return toast.error(error.message.includes("duplicate") ? "O turno de hoje já foi aberto." : error.message);
    toast.success("Turno do dia aberto.");
    qc.invalidateQueries({ queryKey: ["frota-turnos"] });
  };
  const fechar = async (t: Turno) => {
    if (!fe.estoque) return toast.error("Informe o estoque medido no fechamento.");
    const entradas = Number(t.entradas_litros) + (Number(fe.entradas) || 0);
    const c = conciliarTurno({ ...t, entradas_litros: entradas, estoque_fechamento: Number(fe.estoque), encerrante_fechamento: fe.encerrante ? Number(fe.encerrante) : null }, saidas(t));
    if (c.ok === false && !fe.obs.trim()) return toast.error(`Diferença de ${num(c.diferenca ?? 0, 1)} L fora da tolerância. Justifique na observação para fechar.`);
    const { error } = await supabase.from("frota_posto_turnos").update({
      entradas_litros: entradas, nota_entrada: fe.nota || t.nota_entrada, estoque_fechamento: Number(fe.estoque),
      encerrante_fechamento: fe.encerrante ? Number(fe.encerrante) : null, status: "fechado", fechado_por: await uid(),
      fechado_em: new Date().toISOString(), observacoes: fe.obs || null,
    }).eq("id", t.id);
    if (error) return toast.error(error.message);
    toast.success("Turno fechado.");
    setFe({ entradas: "", nota: "", estoque: "", encerrante: "", obs: "" });
    qc.invalidateQueries({ queryKey: ["frota-turnos"] });
  };

  const abertoAtrasado = turnos.find((t) => t.status === "aberto" && t.data < hoje);
  const turnoAtivo = turnoHoje?.status === "aberto" ? turnoHoje : abertoAtrasado;
  const mesTurnos = turnos.filter((t) => t.data >= inicioMes());
  const difMes = mesTurnos.filter((t) => t.status === "fechado").reduce((s, t) => s + (conciliarTurno(t, saidas(t)).diferenca ?? 0), 0);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><span className="font-semibold">{posto.nome}</span> <span className="text-xs text-muted-foreground">{posto.combustivel}{posto.capacidade_litros ? ` · tanque ${num(posto.capacidade_litros)} L` : ""}</span></div>
        <div className="flex gap-2 text-xs">
          <Badge variant="secondary">Diferença no mês: {num(difMes, 1)} L</Badge>
          {custoMedio != null && <Badge variant="secondary">Custo médio {precoL(custoMedio)}/L</Badge>}
        </div>
      </div>

      {!turnoAtivo && !turnoHoje && (
        <div className="grid grid-cols-2 gap-2 rounded border p-3 md:grid-cols-4">
          <div className="col-span-2 text-sm font-medium md:col-span-4">Abrir o dia {new Date().toLocaleDateString("pt-BR")}</div>
          <Input type="number" placeholder={ultimoFechado ? `Estoque (último fechamento ${num(Number(ultimoFechado.estoque_fechamento))} L)` : "Estoque medido (L)"} value={ab.estoque} onChange={(e) => setAb({ ...ab, estoque: e.target.value })} />
          <Input type="number" placeholder="Encerrante da bomba" value={ab.encerrante} onChange={(e) => setAb({ ...ab, encerrante: e.target.value })} />
          <Button onClick={abrir}>Abrir turno</Button>
        </div>
      )}
      {turnoHoje?.status === "fechado" && <p className="text-sm text-muted-foreground">O turno de hoje já foi fechado.</p>}

      {turnoAtivo && (() => {
        const s = saidas(turnoAtivo);
        const teorico = Number(turnoAtivo.estoque_abertura) + Number(turnoAtivo.entradas_litros) + (Number(fe.entradas) || 0) - s;
        return (
          <div className="space-y-3 rounded border p-3">
            {turnoAtivo.data < hoje && <p className="text-sm font-semibold text-destructive">Turno de {new Date(turnoAtivo.data + "T12:00").toLocaleDateString("pt-BR")} ainda aberto — feche antes de abrir o dia.</p>}
            <div className="text-sm">Abertura: <b>{num(Number(turnoAtivo.estoque_abertura))} L</b> · Saídas lançadas: <b>{num(s, 1)} L</b> · Estoque teórico: <b>{num(teorico, 1)} L</b></div>
            {turnoAtivo.data === hoje && <LancarAbastecimento posto={posto} turnoId={turnoAtivo.id} veiculos={veiculos} precoPadrao={custoMedio ? Number(custoMedio.toFixed(3)) : posto.preco_litro} />}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
              <div className="col-span-2 text-sm font-medium md:col-span-6">Fechamento</div>
              <Input type="number" placeholder="Entrada de combustível (L)" value={fe.entradas} onChange={(e) => setFe({ ...fe, entradas: e.target.value })} />
              <Input placeholder="NF da entrada" value={fe.nota} onChange={(e) => setFe({ ...fe, nota: e.target.value })} />
              <Input type="number" placeholder="Estoque medido (L)" value={fe.estoque} onChange={(e) => setFe({ ...fe, estoque: e.target.value })} />
              <Input type="number" placeholder="Encerrante final" value={fe.encerrante} onChange={(e) => setFe({ ...fe, encerrante: e.target.value })} />
              <Input placeholder="Observação / justificativa" value={fe.obs} onChange={(e) => setFe({ ...fe, obs: e.target.value })} />
              <Button onClick={() => fechar(turnoAtivo)}>Fechar turno</Button>
            </div>
          </div>
        );
      })()}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead className="text-right">Abertura</TableHead><TableHead className="text-right">Entradas</TableHead><TableHead className="text-right">Saídas</TableHead><TableHead className="text-right">Teórico</TableHead><TableHead className="text-right">Medido</TableHead><TableHead className="text-right">Diferença</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
          <TableBody>
            {turnos.slice(0, 31).map((t) => {
              const c = conciliarTurno(t, saidas(t));
              return (
                <TableRow key={t.id}>
                  <TableCell className="text-xs">{new Date(t.data + "T12:00").toLocaleDateString("pt-BR")}</TableCell>
                  <TableCell className="text-right text-xs">{num(Number(t.estoque_abertura))}</TableCell>
                  <TableCell className="text-right text-xs">{num(Number(t.entradas_litros))}</TableCell>
                  <TableCell className="text-right text-xs">{num(saidas(t), 1)}</TableCell>
                  <TableCell className="text-right text-xs">{num(c.teorico, 1)}</TableCell>
                  <TableCell className="text-right text-xs">{t.estoque_fechamento == null ? "—" : num(Number(t.estoque_fechamento))}</TableCell>
                  <TableCell className={`text-right text-xs font-semibold ${c.ok === false ? "text-destructive" : ""}`}>{c.diferenca == null ? "—" : num(c.diferenca, 1)}</TableCell>
                  <TableCell>{t.status === "aberto" ? <Badge variant="secondary">Aberto</Badge> : c.ok ? <Badge variant="outline">Confere</Badge> : <Badge variant="destructive" title={t.observacoes ?? ""}>Divergente</Badge>}</TableCell>
                </TableRow>
              );
            })}
            {!turnos.length && <TableRow><TableCell colSpan={8} className="text-sm text-muted-foreground">Nenhum turno registrado.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function useFaturasPostos() {
  return useQuery({ queryKey: ["faturas-posto-resumo"], queryFn: async () => {
    const { data, error } = await supabase.from("frota_faturas_posto")
      .select("id,posto_id,emitente_nome,nota_fiscal,periodo_inicio,periodo_fim,total_valor,soma_linhas,qtd_linhas,created_at,arquivo_nome")
      .order("created_at", { ascending: false }).limit(300);
    if (error) throw error; return (data ?? []) as FaturaResumo[];
  } });
}

function PostoExterno({ posto, mes, abast, veiculos }: { posto: Posto; mes: string; abast: { data: string; litros: number; valor_total: number; combustivel: string | null }[]; veiculos: { id: string; placa: string; km_atual: number; ativo: boolean; filial_id: string | null; tag_cliente?: string | null }[] }) {
  const qc = useQueryClient();
  const { ativa, trocar } = useFilial();
  const tipo = posto.periodicidade_fechamento ?? "mensal";
  const [editando, setEditando] = useState(false);
  const atual = periodoDe(tipo, hojeISO(), posto.dia_fechamento);
  const faturasQ = useFaturasPostos();
  const faturas = useMemo(() => faturasDoPosto(faturasQ.data ?? [], posto), [faturasQ.data, posto]);
  // A fatura do posto define o período completo do fechamento (ex.: 15/10 a 31/10); o calendário do cadastro fica como alternativa.
  // O seletor também traz os fechamentos do mês anterior (ex.: as duas quinzenas de outubro em novembro).
  const { doMes, lista: periodos, calendario } = periodosSelecionaveis(tipo, mes, posto.dia_fechamento, faturas);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const periodo = periodos.find((p) => `${p.inicio}|${p.fim}` === escolhido) ?? periodoPadrao(doMes, atual.inicio) ?? periodos[0];
  const competencia = periodo.inicio;
  const conf = useConferenciaFatura(periodo.faturaId);
  const [abrirConf, setAbrirConf] = useState<string | null>(null);
  const [abrirNf, setAbrirNf] = useState(false);
  const faturaRow = useQuery({ queryKey: ["faturas-posto", "row", periodo.faturaId], enabled: !!periodo.faturaId, queryFn: async () => {
    const { data, error } = await supabase.from("frota_faturas_posto").select("*").eq("id", periodo.faturaId!).maybeSingle();
    if (error) throw error;
    return data;
  } });
  const med = useQuery({ queryKey: ["frota-posto-medicao", posto.id, competencia], queryFn: async () => {
    const { data } = await supabase.from("frota_posto_medicoes").select("*").eq("posto_id", posto.id).eq("competencia", competencia).maybeSingle();
    return data;
  } });
  const [forn, setForn] = useState({ litros: "", valor: "", nf: "", obs: "" });
  const [lancar, setLancar] = useState(false);
  const doPeriodo = abast.filter((a) => noPeriodo(a.data, periodo));
  const analise = periodo.faturaId ? conf.data?.analise : undefined;
  const fat = periodo.faturaId ? conf.data?.fat.fatura : undefined;
  const sistFat = analise ? sistemaDaFatura(analise) : null;
  const sistema = sistFat ?? { litros: doPeriodo.reduce((s, a) => s + Number(a.litros), 0), valor: doPeriodo.reduce((s, a) => s + Number(a.valor_total), 0), qtd: doPeriodo.length };
  const m = med.data;
  const valorFatura = m?.valor_fornecedor ?? (forn.valor ? Number(forn.valor) : fat ? Number(fat.total_valor ?? fat.soma_linhas ?? 0) : null);
  const litrosFatura = m?.litros_fornecedor ?? (forn.litros ? Number(forn.litros) : analise ? analise.totais.litros : null);
  const nfFatura = m?.nota_fiscal ?? (forn.nf || fat?.nota_fiscal || null);
  // Pré-preenche o fechamento com o que já veio da fatura importada e da nota fiscal (só campos vazios; nada é gravado sem clicar).
  useEffect(() => {
    const litros = m?.litros_fornecedor ?? (analise ? analise.totais.litros : null);
    const valor = m?.valor_fornecedor ?? (fat ? Number(fat.total_valor ?? fat.soma_linhas ?? 0) || null : null);
    const nf = m?.nota_fiscal ?? faturaRow.data?.nf_numero_doc ?? fat?.nota_fiscal ?? periodo.nf ?? null;
    const obs = m?.observacoes ?? null;
    setForn((f) => ({
      litros: f.litros || (litros != null ? String(Math.round(Number(litros) * 1000) / 1000) : ""),
      valor: f.valor || (valor != null ? String(Math.round(Number(valor) * 100) / 100) : ""),
      nf: f.nf || (nf ? String(nf) : ""),
      obs: f.obs || (obs ?? ""),
    }));
  }, [m, analise, fat, faturaRow.data, periodo.nf]);
  const comp = compararMedicao(sistema, { litros: litrosFatura, valor: valorFatura });
  const vencido = posto.vigencia_fim && posto.vigencia_fim < hojeISO();
  const aviso = periodo.faturaId ? avisoPeriodoFatura(periodo, calendario) : null;
  // Preço sugerido no lançamento manual: média do produto no fechamento atual, senão nos lançamentos carregados, senão o de referência.
  const precoSugerido = precoMedioDe(abast.filter((a) => noPeriodo(a.data, atual)), posto.combustivel) ?? precoMedioDe(abast, posto.combustivel) ?? posto.preco_litro;
  const rotuloTipo = PERIODICIDADES.find((p) => p.v === tipo)?.l.split(" (")[0] ?? tipo;

  const salvar = async (status: "conferida" | "aprovada" | "contestada") => {
    if (valorFatura == null) return toast.error("Informe o valor da fatura do posto.");
    if (status === "aprovada" && comp.status === "divergente" && !forn.obs.trim() && !m?.observacoes) return toast.error("Valor divergente: justifique antes de aprovar ou conteste.");
    const payload = {
      posto_id: posto.id, competencia, periodo_fim: periodo.fim, litros_sistema: sistema.litros, valor_sistema: sistema.valor,
      litros_fornecedor: litrosFatura, valor_fornecedor: valorFatura,
      nota_fiscal: nfFatura, status, observacoes: forn.obs || m?.observacoes || null,
      conferido_por: await uid(), conferido_em: new Date().toISOString(), filial_id: posto.filial_id,
    };
    const { error } = await supabase.from("frota_posto_medicoes").upsert(payload, { onConflict: "posto_id,competencia" });
    if (error) return toast.error(error.message);
    window.__lovableEvents?.track?.("project.fatura_posto_fechamento", { status, comparacao: comp.status ?? "sem_fatura", com_fatura_importada: !!periodo.faturaId });
    toast.success(`Fechamento ${status}.`);
    qc.invalidateQueries({ queryKey: ["frota-posto-medicao", posto.id, competencia] });
  };

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold">{posto.nome}</span>{" "}
          <span className="text-xs text-muted-foreground">{posto.fornecedor ?? ""} {posto.contrato_numero ? `· contrato ${posto.contrato_numero}` : ""} · fechamento {rotuloTipo.toLowerCase()}{tipo === "mensal" && posto.dia_fechamento ? ` (dia ${posto.dia_fechamento})` : ""}{posto.preco_litro ? ` · referência ${precoL(Number(posto.preco_litro))}/L` : ""}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {vencido && <Badge variant="destructive">Contrato vencido</Badge>}
          <Button size="sm" variant="outline" onClick={() => setEditando(true)}>Editar dados</Button>
          {editando && <PostoDialog tipo="externo" editar={posto} onClose={() => setEditando(false)} />}
          <Select value={`${periodo.inicio}|${periodo.fim}`} onValueChange={(v) => { setEscolhido(v); setForn({ litros: "", valor: "", nf: "", obs: "" }); }}>
            <SelectTrigger className="h-9 w-72" aria-label="Período de fechamento"><SelectValue /></SelectTrigger>
            <SelectContent>{periodos.map((p) => <SelectItem key={`${p.inicio}|${p.fim}`} value={`${p.inicio}|${p.fim}`}>{p.rotulo}</SelectItem>)}</SelectContent>
          </Select>
          <Badge variant={m?.status === "aprovada" ? "outline" : m?.status === "contestada" ? "destructive" : "secondary"}>Fechamento {m?.status ?? "aberto"}</Badge>
          <Button size="sm" variant="outline" onClick={() => setLancar(!lancar)}>Lançar abastecimento</Button>
          <ImportarFaturaPosto postos={[posto]} postoFixo={posto} veiculos={veiculos} rotulo="Importar fatura (PDF/Excel)" onTotais={(t) => { qc.invalidateQueries({ queryKey: ["faturas-posto-resumo"] }); setEscolhido(null); setForn((f) => ({ ...f, litros: t.litros != null ? String(t.litros) : f.litros, valor: t.valor != null ? String(t.valor) : f.valor, nf: t.nf ?? f.nf })); }} />
        </div>
      </div>
      {lancar && <LancarAbastecimento posto={posto} veiculos={veiculos} precoPadrao={precoSugerido} />}
      {periodo.faturaId && (
        <div className="space-y-2 rounded border border-primary/40 bg-primary/5 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <b>Fatura do posto{periodo.nf ? ` NF ${periodo.nf}` : ""} — período completo de {new Date(periodo.inicio + "T12:00").toLocaleDateString("pt-BR")} a {new Date(periodo.fim + "T12:00").toLocaleDateString("pt-BR")}</b>
              <div className="text-xs text-muted-foreground">{fat ? `${fat.qtd_linhas} linhas · ${fat.arquivo_nome}` : "Carregando a conferência…"}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {faturaRow.data && <span className="flex items-center gap-1 text-xs">Nota fiscal: <NotaFiscalBadge f={faturaRow.data} onClick={() => setAbrirNf(true)} /></span>}
              <Button size="sm" variant="outline" onClick={() => setAbrirConf(periodo.faturaId)}>Abrir conferência e aprovação</Button>
            </div>
            {abrirNf && faturaRow.data && <NotaFiscalDialog f={faturaRow.data} onClose={() => setAbrirNf(false)} />}
          </div>
          {aviso && <p className="text-xs">{aviso}</p>}
          {ativa && <p className="text-xs text-destructive">Com a filial <b>{ativa.nome}</b> no topo, lançamentos de veículos de outras filiais ficam de fora. <button className="underline" onClick={() => trocar(null)}>Mostrar todas as filiais</button></p>}
          {conf.error && <p className="text-xs text-destructive">{(conf.error as Error).message}</p>}
          {analise && (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
              <MiniKpi l="Conferido" v={brl(analise.totais.conferido)} s={`${analise.totais.qtdConfere} de ${analise.totais.qtd} linhas`} />
              <MiniKpi l="Divergente" v={brl(analise.totais.divergente)} alerta={analise.totais.divergente > 0} />
              <MiniKpi l="Sem lançamento interno" v={brl(analise.totais.soFatura)} alerta={analise.totais.soFatura > 0} />
              <MiniKpi l="A contestar" v={brl(analise.totais.contestar)} alerta={analise.totais.contestar > 0} />
              <MiniKpi l="Sugerido para pagar" v={brl(analise.totais.sugeridoAprovar)} />
            </div>
          )}
          <div className="space-y-1 border-t pt-2">
            <p className="text-xs font-semibold">{conf.data?.aprovacao ? "Processo fechado — relatório final com todas as linhas, conferência, nota fiscal e assinatura" : "Relatório do processo (todas as linhas da fatura × sistema)"}</p>
            <BotoesRelatorioDivergencias conferencia={conf.data} nf={(() => { const r = faturaRow.data; const n = r?.nf_numero_doc ?? nfFatura; if (!n) return nfFatura; const sit = r?.nf_situacao === "confere" ? "conferida" : r?.nf_situacao === "divergente" ? "divergente" : r?.nf_arquivo ? "anexada" : "sem arquivo"; return `${n} (${sit})`; })()} />
          </div>
        </div>
      )}
      <PrecosPorProduto titulo={`Preço médio por produto — ${periodo.rotulo}`} lancs={doPeriodo} referencia={posto.preco_litro ? { produto: produtoPrecoDe(posto.combustivel), preco: Number(posto.preco_litro) } : null} />
      <div className="grid gap-2 text-sm md:grid-cols-3">
        <div className="rounded border p-2">Sistema: <b>{num(sistema.litros, 1)} L · {brl(sistema.valor)}</b><div className="text-xs text-muted-foreground">{sistema.qtd} abastecimento(s) {sistFat ? "conferidos com a fatura (inclui lançados e não faturados)" : `no período ${periodo.rotulo}`}</div></div>
        <div className="rounded border p-2">Fatura do posto: <b>{valorFatura != null ? `${litrosFatura != null ? `${num(Number(litrosFatura), 1)} L · ` : ""}${brl(Number(valorFatura))}` : "não informada"}</b>{nfFatura && <div className="text-xs text-muted-foreground">NF {nfFatura}</div>}{!m && fat && <div className="text-xs text-muted-foreground">Da fatura importada (litros de combustível)</div>}</div>
        <div className={`rounded border p-2 ${comp.status === "divergente" ? "border-destructive" : ""}`}>Diferença: <b>{comp.difValor == null ? "—" : brl(comp.difValor)}</b> {comp.status === "confere" ? <Badge variant="outline">Confere</Badge> : comp.status === "divergente" ? <Badge variant="destructive">Divergente</Badge> : null}</div>
      </div>
      {m?.status !== "aprovada" && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
          <Input type="number" placeholder="Litros na fatura" value={forn.litros} onChange={(e) => setForn({ ...forn, litros: e.target.value })} />
          <Input type="number" placeholder="Valor da fatura (R$)" value={forn.valor} onChange={(e) => setForn({ ...forn, valor: e.target.value })} />
          <Input placeholder="Nº NF" value={forn.nf} onChange={(e) => setForn({ ...forn, nf: e.target.value })} />
          <Input placeholder="Observação" value={forn.obs} onChange={(e) => setForn({ ...forn, obs: e.target.value })} />
          <Button variant="outline" onClick={() => salvar("conferida")}>Conferir</Button>
          <Button onClick={() => salvar("aprovada")}>Aprovar</Button>
          <Button variant="destructive" onClick={() => salvar("contestada")}>Contestar</Button>
        </div>
      )}
      <ConferenciaDialog faturaId={abrirConf} onClose={() => setAbrirConf(null)} />
    </Card>
  );
}

function MiniKpi({ l, v, s, alerta }: { l: string; v: string; s?: string; alerta?: boolean }) {
  return <div className={`rounded border bg-background p-2 ${alerta ? "border-destructive" : ""}`}><div className="text-xs text-muted-foreground">{l}</div><div className="font-bold text-primary">{v}</div>{s && <div className="text-xs text-muted-foreground">{s}</div>}</div>;
}
