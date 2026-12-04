import { createFileRoute } from "@tanstack/react-router";
import { Status } from "@/components/dados/StatusPill";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { confirmar } from "@/components/Confirmar";
import { EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, FileDown, FileSpreadsheet, Layers, List, Loader2, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buscaTemPlaca } from "@/lib/placa";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ClientLogo, ReportLogosHeader } from "@/components/ClientLogo";
import { agruparOsPorContrato, diasEmAberto } from "@/lib/os-por-contrato";
import type { LinhaOs } from "@/lib/os-por-contrato-export";
import { useContratos } from "@/components/sgg/shared";
import { CadastroOsDatalist, CadastrosOsBotao, GerenciarCadastroBotao, useAprenderCadastros } from "@/components/manutencao/CadastrosOs";
import { STATUS_OS, TIPO_OS, useOrdens, usePlanos, useVeiculos, type OsRow, type PlanoRow, type VeiculoRow } from "@/components/manutencao/shared";
import { OsCompra, useAnexosOs } from "@/components/manutencao/OsCompra";
import { ReusoOrcamentoOs } from "@/components/manutencao/OsReuso";
import { gerarPdfLaudoAvarias, gerarPdfOsCompleta } from "@/components/manutencao/os-pdf-completa";
import { ChecklistVeiculo, LaudoAvarias, PendenciasCorretiva, SinistroDocumentos, useCorretivaOs } from "@/components/manutencao/OsCorretiva";
import { pendenciasCorretiva } from "@/lib/os-corretiva";
import { eOsLavagem, pendenciasLavagem } from "@/lib/lavagem";
import { LavagensLote } from "@/components/manutencao/LavagensLote";
import { OsLavagemFotos } from "@/components/manutencao/OsLavagemFotos";
import { OsAssinaturas, useAssinaturasOs } from "@/components/manutencao/OsAssinaturas";
import { assinaturaAtual, codigoAssinatura, type PapelAssinatura } from "@/lib/os-assinatura";
import { CAUSAS_CORRETIVA, PRIORIDADE_LABEL, agendamentoLabel, agendarProximas, fmtKm, planoDoVeiculo, proximaPreventivaDaOs, textoNorauto } from "@/lib/manutencao";
import { ProximaPreventivaOs } from "@/components/manutencao/ProximaPreventiva";
import { BotaoIaOs } from "@/components/manutencao/BotaoIaOs";
import { normTag, TAG_MAX } from "@/lib/tag-cliente";
import { gruposOrdemCompra } from "@/lib/os-compra";
import {
  LOCAL_LABEL, NATUREZA_LABEL, PARECER_LABEL, RESPONSAVEL_LABEL, RESULTADO_LABEL, corrigirGrafia, itemSemEvidencia, itensRedundantes, pendenciasConformidade, situacaoExecucao, sugestaoMedicao,
  type Resultado,
} from "@/lib/os-conformidade";
import { AceiteTecnicoOs, ConformidadeOs, FiscalGarantiaOs, identificacaoAtivo, useContratoManut, useFiscalOs } from "@/components/manutencao/OsConformidade";
import { useFiliais } from "@/hooks/use-filial";
import { AtestadoFreioOs, DocumentosImpressao, useAtestadoOs } from "@/components/manutencao/OsDocumentos";
import { cronogramaManutencao, exigeAtestado, kmProgramado, pendenciasAtestado, planoPreventivaDaOs } from "@/lib/os-documentos";
import { documentosDaOs, type DadosDocumentosOs } from "@/lib/os-documentos-pdf";

export const Route = createFileRoute("/_app/manutencao/os")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Ordens de serviço de manutenção | Norauto" },
      { name: "description", content: "Execução das O.S. de manutenção com checklist, hodômetro e assinaturas." },
      { property: "og:title", content: "Ordens de serviço de manutenção | Norauto" },
      { property: "og:description", content: "Checklist das revisões preventivas e corretivas da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type ItemOs = { id: string; plano_codigo: string | null; ordem: number; codigo: string | null; descricao: string; acao: string; feito: boolean; observacao: string | null; resultado: string | null; medicao: string | null };

const STATUS_FILTRO: Record<string, string> = { abertas: "Abertas", concluida: "Concluídas", cancelada: "Canceladas", todas: "Todas" };
const TIPO_FILTRO: Record<string, string> = { todos: "Preventivas e corretivas", preventiva: "Preventivas", corretiva: "Corretivas" };

function Page() {
  const ordens = useOrdens();
  const veiculos = useVeiculos();
  const planos = usePlanos();
  const contratos = useContratos();
  const [status, setStatus] = useState("abertas");
  const [tipo, setTipo] = useState("todos");
  const [visao, setVisao] = useState<"contrato" | "lista">("contrato");
  const [exportando, setExportando] = useState<"pdf" | "xlsx" | null>(null);
  const [sel, setSel] = useState<OsRow | null>(null);
  const [placa, setPlaca] = useState("");
  // Período (data de abertura da O.S.): padrão = mês corrente; vale para a tela e para o PDF/Excel.
  const [de, setDe] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; });
  const [ate, setAte] = useState(() => { const d = new Date(); const f = new Date(d.getFullYear(), d.getMonth() + 1, 0); return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`; });
  const noPeriodo = (iso: string) => { const d = new Date(iso); const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; return (!de || dia >= de) && (!ate || dia <= ate); };
  const fmtDia = (d: string) => d.split("-").reverse().join("/");
  const vMap = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  const lista = useMemo(() => (ordens.data ?? []).filter((o) => noPeriodo(o.aberta_em) && (tipo === "todos" || o.tipo === tipo) &&
    (status === "todas" || (status === "abertas" ? ["aberta", "em_execucao"].includes(o.status) : o.status === status)) && (!placa.trim() || (() => { const v = vMap.get(o.veiculo_id); return buscaTemPlaca(v?.placa ?? "", placa) || `${v?.placa ?? ""} ${o.tag_cliente ?? v?.tag_cliente ?? ""}`.toLowerCase().includes(placa.trim().toLowerCase()); })())), [ordens.data, tipo, status, placa, vMap, de, ate]);
  const pagLista = usePaginacao(lista);
  const grupos = useMemo(() => agruparOsPorContrato(lista, (contratos.data ?? []).map((c) => ({ id: c.id, contratada: c.contratada, numero_contrato: c.numero_contrato, cnpj: c.cnpj })), new Date()), [lista, contratos.data]);
  if (ordens.error) return <QueryErrorCard error={ordens.error} onRetry={() => ordens.refetch()} />;

  const servicoTexto = (o: OsRow) => o.tipo === "corretiva" ? [o.categoria ?? "Corretiva", o.descricao ? textoNorauto(o.descricao) : ""].filter(Boolean).join(" — ") : o.planos.join(" + ");
  const exportar = async (fmt: "pdf" | "xlsx") => {
    setExportando(fmt);
    try {
      const linhas = (o: OsRow): LinhaOs => {
        const v = vMap.get(o.veiculo_id);
        return { ...o, placa: v?.placa ?? "—", tag: o.tag_cliente ?? v?.tag_cliente ?? null, modelo: v?.modelo ?? null, servico: servicoTexto(o), prioridade: o.tipo === "corretiva" ? PRIORIDADE_LABEL[o.prioridade] ?? o.prioridade : null,
          statusLabel: STATUS_OS[o.status] ?? o.status, tipoLabel: TIPO_OS[o.tipo] ?? o.tipo, km: o.km_fechamento ?? o.km_abertura, agendada: o.data_agendada ?? null,
          fornecedor: o.fornecedor ?? null, telefone: o.fornecedor_telefone ?? null };
      };
      const dados = {
        titulo: status === "abertas" ? "Manutenções em andamento por contrato" : `Ordens de serviço por contrato · ${STATUS_FILTRO[status]}`,
        subtitulo: `${TIPO_FILTRO[tipo]} · ${STATUS_FILTRO[status]} · abertas ${de ? `de ${fmtDia(de)}` : ""} ${ate ? `até ${fmtDia(ate)}` : ""} · posição de ${new Date().toLocaleDateString("pt-BR")}`,
        grupos: grupos.map((g) => ({ ...g, ordens: g.ordens.map(linhas) })),
      };
      const mod = await import("@/lib/os-por-contrato-export");
      const blob = fmt === "pdf" ? await mod.gerarPdfOsPorContrato(dados) : await mod.gerarExcelOsPorContrato(dados);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url;
      a.download = `os-por-contrato-${status}-${new Date().toISOString().slice(0, 10)}.${fmt}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success(`${fmt === "pdf" ? "PDF" : "Excel"} gerado com ${lista.length} O.S. em ${grupos.length} contrato(s).`);
    } catch (e) {
      toast.error(e instanceof Error ? `Falha ao gerar: ${e.message}` : "Falha ao gerar o arquivo.");
    } finally { setExportando(null); }
  };

  const cabecalho = <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Veículo</TableHead><TableHead>Tipo</TableHead><TableHead>Planos / serviço</TableHead><TableHead>Km</TableHead><TableHead>Abertura</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>;
  const linha = (o: OsRow) => (
    <TableRow key={o.id} className="cursor-pointer" onClick={() => setSel(o)}>
      <TableCell className="font-semibold">{o.numero}</TableCell>
      <TableCell>{vMap.get(o.veiculo_id)?.placa ?? "—"}{(o.tag_cliente ?? vMap.get(o.veiculo_id)?.tag_cliente) && <div className="text-xs font-medium text-primary">TAG {o.tag_cliente ?? vMap.get(o.veiculo_id)?.tag_cliente}</div>}{vMap.get(o.veiculo_id)?.modelo && <div className="text-xs text-muted-foreground">{vMap.get(o.veiculo_id)?.modelo}</div>}</TableCell>
      <TableCell><Badge variant={o.tipo === "corretiva" ? "destructive" : "secondary"}>{TIPO_OS[o.tipo] ?? o.tipo}</Badge>
        {o.tipo === "corretiva" && (o.prioridade === "urgente" || o.prioridade === "alta") && <div className="mt-1 text-xs text-destructive">{PRIORIDADE_LABEL[o.prioridade]}</div>}</TableCell>
      <TableCell className="max-w-xs text-sm">{o.tipo === "corretiva"
        ? <><span className="font-medium">{o.categoria ?? "Corretiva"}</span>{o.descricao && <div className="line-clamp-1 text-xs text-muted-foreground">{textoNorauto(o.descricao)}</div>}</>
        : o.planos.join(" + ")}
        {o.status === "concluida" && o.proximas?.length ? <div className="text-xs text-muted-foreground">Próxima: {o.proximas.map((a) => `${a.codigo} ${agendamentoLabel(a)}`).join(" · ")}</div> : null}</TableCell>
      <TableCell className="text-sm">{fmtKm(o.km_fechamento ?? o.km_abertura)}</TableCell>
      <TableCell className="text-sm">{new Date(o.aberta_em).toLocaleDateString("pt-BR")}
        {["aberta", "em_execucao"].includes(o.status) && <span className={`ml-1 text-xs ${diasEmAberto(o.aberta_em) > 15 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>({diasEmAberto(o.aberta_em)} d)</span>}
        {o.data_agendada && <div className="text-xs text-muted-foreground">Agendada: {o.data_agendada.split("-").reverse().join("/")}</div>}
        {o.fornecedor && <div className="text-xs text-muted-foreground">{o.fornecedor}</div>}</TableCell>
      <TableCell><Status dominio="os" valor={o.status} /></TableCell>
    </TableRow>
  );
  const vazio = <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Nenhuma O.S. aqui. Abra pelo painel da frota.</TableCell></TableRow>;

  return (
    <Card className="p-4 space-y-3">
      <LavagensLote ordens={ordens.data ?? []} veiculos={veiculos.data ?? []} />
      <div className="flex flex-wrap items-center gap-2">
        {[["todos", "Preventivas e corretivas"], ["preventiva", "Preventivas"], ["corretiva", "Corretivas"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={tipo === k ? "secondary" : "ghost"} onClick={() => setTipo(k)}>{l}</Button>
        ))}
        <span className="mx-1 h-6 border-l" />
        {[["abertas", "Abertas"], ["concluida", "Concluídas"], ["cancelada", "Canceladas"], ["todas", "Todas"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={status === k ? "default" : "outline"} onClick={() => setStatus(k)}>{l}</Button>
        ))}
        <Input className="h-8 w-48" placeholder="Filtrar pela placa ou TAG" value={placa} onChange={(e) => setPlaca(e.target.value)} />
        <label className="flex items-center gap-1 text-xs text-muted-foreground">Aberta de
          <Input type="date" className="h-8 w-36" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} aria-label="Data inicial" /></label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">até
          <Input type="date" className="h-8 w-36" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} aria-label="Data final" /></label>
        <div className="ml-auto flex flex-wrap gap-2">
          <CadastrosOsBotao />
          <div className="flex rounded-md border p-0.5">
            <Button size="sm" variant={visao === "contrato" ? "secondary" : "ghost"} className="h-7" onClick={() => setVisao("contrato")}><Layers className="mr-1 h-4 w-4" />Por contrato</Button>
            <Button size="sm" variant={visao === "lista" ? "secondary" : "ghost"} className="h-7" onClick={() => setVisao("lista")}><List className="mr-1 h-4 w-4" />Lista</Button>
          </div>
          <Button size="sm" variant="outline" disabled={!!exportando || ordens.isLoading} onClick={() => exportar("pdf")}>
            {exportando === "pdf" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}PDF</Button>
          <Button size="sm" variant="outline" disabled={!!exportando || ordens.isLoading} onClick={() => exportar("xlsx")}>
            {exportando === "xlsx" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1 h-4 w-4" />}Excel</Button>
        </div>
      </div>
      {visao === "lista" ? (
        <><Table>{cabecalho}<TableBody>{pagLista.itens.map(linha)}{!lista.length && vazio}</TableBody></Table><Paginacao {...pagLista} /></>
      ) : (
        <div className="space-y-4">
          {!grupos.length && <EstadoVazio texto="Nenhuma O.S. aqui. Abra pelo painel da frota." />}
          {grupos.map((g) => (
            <section key={g.contractId ?? "sem"} className="overflow-hidden rounded-lg border">
              <header className="flex flex-wrap items-center gap-3 border-b bg-muted/40 px-3 py-2">
                {g.contractId ? <ClientLogo cnpj={g.cnpj} nome={g.nome} className="h-9 max-w-[110px]" /> : <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-muted text-xs font-bold text-muted-foreground">—</span>}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{g.nome}</div>
                  <div className="text-xs text-muted-foreground">{g.numero ? `Contrato ${g.numero}` : "O.S. abertas sem contrato no veículo"}</div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <Badge variant="default">{g.ordens.length} O.S.</Badge>
                  {g.preventivas > 0 && <Badge variant="secondary">{g.preventivas} preventiva(s)</Badge>}
                  {g.corretivas > 0 && <Badge variant="destructive">{g.corretivas} corretiva(s)</Badge>}
                  {status === "abertas" && <Badge variant="outline">mais antiga: {g.maisAntigaDias} d</Badge>}
                </div>
              </header>
              <Table>{cabecalho}<TableBody>{g.ordens.map(linha)}</TableBody></Table>
            </section>
          ))}
        </div>
      )}
      <OsDialog os={sel ? (ordens.data ?? []).find((o) => o.id === sel.id) ?? sel : null} veiculo={sel ? vMap.get(sel.veiculo_id) ?? null : null} planos={planos.data ?? []} ordens={ordens.data ?? []} onClose={() => setSel(null)} />
    </Card>
  );
}

function OsDialog({ os, veiculo, planos, ordens, onClose }: { os: OsRow | null; veiculo: VeiculoRow | null; planos: PlanoRow[]; ordens: OsRow[]; onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const aprender = useAprenderCadastros();
  const itens = useQuery({
    queryKey: ["manut-os-itens", os?.id],
    enabled: !!os,
    queryFn: async () => {
      if (!os) return [];
      const { data, error } = await supabase.from("manut_os_itens").select("*").eq("os_id", os.id).order("ordem");
      if (error) throw error;
      return (data ?? []) as ItemOs[];
    },
  });
  const [f, setF] = useState({ km: "", mecanico: "", lider: "", obs: "", tag: "" });
  const [novoServ, setNovoServ] = useState("");
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [gerando, setGerando] = useState(false);
  const [gerandoLaudo, setGerandoLaudo] = useState(false);
  const anexos = useAnexosOs(os?.id);
  const cor = useCorretivaOs(os?.id, !!os);
  const assinaturas = useAssinaturasOs(os?.id);
  const fiscal = useFiscalOs(os?.id);
  const contratoManut = useContratoManut(os?.contract_id ?? null);
  const filiais = useFiliais();
  const atestado = useAtestadoOs(os?.id);
  const [medicoes, setMedicoes] = useState<Record<string, string>>({});
  useEffect(() => { setNovoServ(""); setEditando(false); setRascunho({}); if (os) setF({ km: String(os.km_fechamento ?? ""), mecanico: os.mecanico ?? "", lider: os.lider ?? "", obs: os.observacoes ?? "", tag: os.tag_cliente ?? veiculo?.tag_cliente ?? "" });
  // Só ao trocar de O.S.: atualizações da lista não apagam o que está sendo digitado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os?.id]);
  // Mecânico que assinou pelo link preenche o encerramento quando o campo ficou vazio (sem "—" com assinatura feita).
  const assinMec = assinaturaAtual(assinaturas.data ?? [], "mecanico");
  useEffect(() => {
    const nome = assinMec?.assinado_em ? assinMec.assinado_nome ?? assinMec.nome : null;
    if (nome) setF((x) => (x.mecanico.trim() ? x : { ...x, mecanico: nome }));
  }, [assinMec?.assinado_em, assinMec?.assinado_nome, assinMec?.nome]);
  // Líder da oficina que assinou pelo link (preventiva) preenche o campo líder quando ficou vazio.
  const assinLider = assinaturaAtual(assinaturas.data ?? [], "lider");
  useEffect(() => {
    const nome = assinLider?.assinado_em ? assinLider.assinado_nome ?? assinLider.nome : null;
    if (nome) setF((x) => (x.lider.trim() ? x : { ...x, lider: nome }));
  }, [assinLider?.assinado_em, assinLider?.assinado_nome, assinLider?.nome]);
  if (!os) return null;
  const fechada = os.status === "concluida" || os.status === "cancelada";
  // Contrato gravado na abertura da O.S.; O.S. sem contrato usa o atual do veículo só para o logo.
  const contrato = (contratos.data ?? []).find((c) => c.id === (os.contract_id ?? veiculo?.contract_id));
  const lista = itens.data ?? [];
  const feitos = lista.filter((i) => !itemSemEvidencia(i)).length;
  const redundantes = itensRedundantes(lista);
  const gruposOc = gruposOrdemCompra(anexos.itens.data ?? [], anexos.orcamentos.data ?? [], { desconto: os.oc_desconto, frete: os.oc_frete });
  const ocTotais = gruposOc.totais;
  // Valor da OC de cada fornecedor: a soma das notas precisa bater para validar o custo final (mesma regra do banco).
  const ocDoOrc = (o: { id: string; fornecedor: string; cnpj: string | null; valor_pecas: number; valor_servicos: number; valor_total: number }) => {
    const g = gruposOc.grupos.find((x) => x.orc?.id === o.id);
    return g && g.itens.length ? { fornecedor: o.fornecedor, cnpj: o.cnpj, valor_pecas: g.pecas, valor_servicos: g.servicos, valor_total: g.total }
      : { fornecedor: o.fornecedor, cnpj: o.cnpj, valor_pecas: o.valor_pecas, valor_servicos: o.valor_servicos, valor_total: o.valor_total };
  };
  const pendConf = pendenciasConformidade({
    natureza: os.natureza_despesa ?? null, responsavel_pagamento: os.responsavel_pagamento ?? null, base_contratual: os.base_contratual ?? null,
    local_execucao: os.local_execucao ?? null, autorizacao_por: os.autorizacao_por ?? null, autorizacao_em: os.autorizacao_em ?? null,
    temDocAutorizacao: (cor.documentos.data ?? []).some((d) => d.tipo === "autorizacao_locador"),
    limite_alcada: os.limite_alcada ?? null, alcada_aprovado_por: os.alcada_aprovado_por ?? null, totalAprovado: ocTotais.total,
    aceite_parecer: os.aceite_parecer ?? null, aceite_obs: os.aceite_obs ?? null, mecanico: f.mecanico, lider: f.lider,
    itens: lista, orcamentosAprovados: (anexos.orcamentos.data ?? []).filter((o) => o.escolhido).map((o) => ({ id: o.id, fornecedor: o.fornecedor, garantia_pecas_dias: o.garantia_pecas_dias, garantia_servicos_dias: o.garantia_servicos_dias, temOc: !!o.oc_numero, oc: ocDoOrc(o) })),
    fiscal: fiscal.data ?? [], pecas: (anexos.itens.data ?? []).filter((i) => i.tipo === "peca").map((i) => ({ descricao: i.descricao, numero_serie: i.numero_serie ?? null, lote: i.lote ?? null })),
  });
  // Atestado de freio, rodas e direção: toda O.S. (exceto preventiva só de lavagem); o banco confere o mesmo na conclusão.
  const exigeAt = exigeAtestado(os, planos);
  const lavagem = eOsLavagem(os);
  const pendLav = lavagem ? pendenciasLavagem((anexos.fotos.data ?? []) as never) : [];
  const pendAt = exigeAt ? pendenciasAtestado(atestado.data ?? null) : [];
  const corretiva = os.tipo === "corretiva";
  const pendCor = corretiva ? pendenciasCorretiva({
    sinistro: !!os.sinistro, sinistro_bo: os.sinistro_bo ?? null, documentos: cor.documentos.data ?? [], entrada: cor.entrada, saida: cor.saida,
    itens: anexos.itens.data ?? [], laudos: cor.laudos.data ?? [], fotos: anexos.fotos.data ?? [],
  }) : [];
  const dadosCorretiva = corretiva ? {
    sinistro: os.sinistro ? { bo: os.sinistro_bo ?? null, data: os.sinistro_data ?? null, local: os.sinistro_local ?? null, condutor: os.sinistro_condutor ?? null,
      terceiros: !!os.sinistro_terceiros, seguradora: os.sinistro_seguradora ?? null, numero: os.sinistro_numero ?? null, relato: os.sinistro_relato ?? null } : null,
    documentos: (cor.documentos.data ?? []).map((x) => ({ id: x.id, tipo: x.tipo, nome: x.arquivo_nome, created_at: x.created_at })),
    entrada: cor.entrada, saida: cor.saida, laudos: cor.laudos.data ?? [],
  } : null;
  // Plano do veículo e próxima preventiva (mesmos itens desta O.S.), mostrados acima das assinaturas e no PDF.
  const historicoVeiculo = ordens.filter((o) => o.veiculo_id === os.veiculo_id && o.id !== os.id);
  const proxima = veiculo ? proximaPreventivaDaOs(planos, veiculo, historicoVeiculo, os, lista, { km: Number(f.km) || null }) : null;
  const kmBase = Math.max(Number(f.km) || 0, os.km_fechamento ?? 0, os.km_abertura ?? 0);
  const linhasPlano = veiculo && proxima
    ? planoDoVeiculo(planos, veiculo, historicoVeiculo, { planos: os.planos, km: kmBase, data: (os.concluida_em ?? new Date().toISOString()).slice(0, 10) }, proxima.agendamentos)
    : [];

  const marcar = async (i: ItemOs, p: { resultado?: string | null; medicao?: string | null }) => {
    const resultado = p.resultado !== undefined ? p.resultado : i.resultado;
    const { error } = await supabase.from("manut_os_itens").update({ ...p, resultado: resultado as never, feito: !!resultado }).eq("id", i.id);
    if (error) return toast.error(error.message);
    if (os.status === "aberta") await supabase.from("manut_os").update({ status: "em_execucao" }).eq("id", os.id);
    qc.invalidateQueries({ queryKey: ["manut-os-itens", os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os"] });
  };
  const salvar = async (novo?: "concluida" | "cancelada") => {
    if (novo === "concluida") {
      if (!Number(f.km)) return toast.error("Informe o hodômetro no encerramento da O.S.");
      if (veiculo && Number(f.km) < (os.km_abertura ?? 0)) return toast.error("Hodômetro menor que o da abertura.");
      const pend = [...pendCor, ...pendConf, ...pendAt, ...pendLav];
      if (pend.length) return toast.error("O.S. incompleta — não dá para concluir ainda.", { description: pend.join("; "), duration: 12000 });
    }
    // Preventiva concluída: agenda a próxima de cada plano (km e/ou prazo) já contando esta O.S.
    const proximas = novo === "concluida" && os.tipo === "preventiva" && veiculo
      ? agendarProximas(planos, veiculo, ordens.filter((o) => o.veiculo_id === os.veiculo_id && o.id !== os.id), {
          planos: os.planos, km_fechamento: Number(f.km), concluida_em: new Date().toISOString(),
        })
      : null;
    const { error } = await supabase.from("manut_os").update({
      km_fechamento: Number(f.km) || null, mecanico: f.mecanico || null, lider: f.lider || null, observacoes: f.obs || null, tag_cliente: normTag(f.tag),
      ...(novo ? { status: novo } : {}),
      ...(proximas ? { proximas } : {}),
    }).eq("id", os.id);
    if (error) return toast.error(error.message);
    // Veículo sem TAG: a TAG informada na O.S. passa a valer no cadastro do veículo.
    if (veiculo && normTag(f.tag) && !normTag(veiculo.tag_cliente)) { const r = await supabase.from("manut_veiculos").update({ tag_cliente: normTag(f.tag) }).eq("id", veiculo.id); if (!r.error) invalidarVeiculos(qc); }
    void aprender([{ tipo: "mecanico", nome: f.mecanico }, { tipo: "lider", nome: f.lider }]);
    if (proximas?.length) {
      toast.success(`O.S. concluída. Próxima preventiva agendada${proxima?.itens.length ? ` com os mesmos ${proxima.itens.length} itens` : ""}.`, {
        description: proximas.map((a) => `${a.codigo}: ${agendamentoLabel(a)}`).join(" · "), duration: 10000,
      });
    } else toast.success(novo === "concluida" ? "O.S. concluída e hodômetro atualizado." : novo === "cancelada" ? "O.S. cancelada." : "Salvo.");
    qc.invalidateQueries({ queryKey: ["manut-os"] });
    invalidarVeiculos(qc);
    if (novo) onClose();
  };

  const assinaturasFeitas = (["mecanico", "lider", "assistente", "responsavel"] as const).map((p) => assinaturaAtual(assinaturas.data ?? [], p)).filter((a) => !!a?.assinado_em).map((a) => ({
    papel: a!.papel as PapelAssinatura, nome: a!.assinado_nome ?? a!.nome, documento: a!.assinado_documento, assinado_em: a!.assinado_em!,
    png: a!.assinatura_png, codigo: codigoAssinatura(a!.conteudo_hash), ip: a!.ip }));

  // Documentos para impressão (plano de preventiva, atestado de freio, plano de manutenção do veículo) com as assinaturas da O.S.
  const montarDocumentos = (): DadosDocumentosOs => {
    const dataOs = (os.concluida_em ?? new Date().toISOString()).slice(0, 10);
    const histCron = os.tipo === "preventiva" && os.status !== "cancelada"
      ? [...historicoVeiculo, { ...os, status: "concluida", km_fechamento: kmBase, concluida_em: dataOs }] : historicoVeiculo;
    return {
      os: { numero: os.numero, tipo: os.tipo, planos: os.planos, aberta_em: os.aberta_em, concluida_em: os.concluida_em, data_agendada: os.data_agendada ?? null,
        km_abertura: os.km_abertura, km_fechamento: os.km_fechamento ?? (Number(f.km) || null),
        mecanico: os.mecanico || f.mecanico || assinMec?.assinado_nome || null, lider: os.lider || f.lider || null, observacoes: os.observacoes ?? (f.obs || null), fornecedor: os.fornecedor ?? null },
      veiculo: veiculo ? { placa: veiculo.placa, modelo: veiculo.modelo, montadora: veiculo.montadora ?? null, ano_modelo: veiculo.ano_modelo ?? null, chassi: veiculo.chassi ?? null,
        tipo: veiculo.tipo, tag: os.tag_cliente ?? veiculo.tag_cliente ?? null, km_atual: Math.max(veiculo.km_atual, kmBase) } : null,
      contrato: os.contract_id && contrato ? { id: contrato.id, cnpj: contrato.cnpj ?? null, contratada: contrato.contratada ?? null, numero_contrato: contrato.numero_contrato ?? null,
        unidade: contratoManut.data?.unidade_negocio ?? null } : null,
      preventiva: os.tipo === "preventiva" ? { grupos: planoPreventivaDaOs(lista, planos), kmProgramado: veiculo ? kmProgramado(planos, veiculo, historicoVeiculo, os.planos) : null } : null,
      atestado: atestado.data ?? null,
      manutencao: veiculo ? {
        cronograma: cronogramaManutencao(planos, { ...veiculo, km_atual: Math.max(veiculo.km_atual, kmBase) }, histCron, { agendamentos: proxima?.agendamentos ?? [] }),
        linhas: linhasPlano.length ? linhasPlano : planoDoVeiculo(planos, veiculo, historicoVeiculo, null),
        historico: ordens.filter((o) => o.veiculo_id === os.veiculo_id).sort((a, b) => b.aberta_em.localeCompare(a.aberta_em)).map((o) => ({
          numero: o.numero, tipo: TIPO_OS[o.tipo] ?? o.tipo, aberta_em: o.aberta_em, concluida_em: o.concluida_em, km: o.km_fechamento ?? o.km_abertura,
          servico: o.tipo === "corretiva" ? [o.categoria ?? "Corretiva", o.descricao ? textoNorauto(o.descricao) : ""].filter(Boolean).join(" — ") : o.planos.join(" + "),
          fornecedor: o.fornecedor ?? null, status: STATUS_OS[o.status] ?? o.status })),
        proxima,
      } : null,
      assinaturas: assinaturasFeitas,
    };
  };

  const baixarPdf = async (modo: "os" | "laudo" = "os") => {
    (modo === "laudo" ? setGerandoLaudo : setGerando)(true);
    try {
      const base = {
        os: { ...os, fornecedor: os.fornecedor ?? null, fornecedor_telefone: os.fornecedor_telefone ?? null, data_agendada: os.data_agendada ?? null,
          descricao: os.descricao ? textoNorauto(os.descricao) : null, km_fechamento: os.km_fechamento ?? (Number(f.km) || null),
          mecanico: os.mecanico || f.mecanico || assinMec?.assinado_nome || null, lider: os.lider || f.lider || null, observacoes: os.observacoes ?? (f.obs || null),
          oc_numero: os.oc_numero ?? null, oc_emitida_em: os.oc_emitida_em ?? null, orcamento_justificativa: os.orcamento_justificativa ?? null,
          oc_desconto: os.oc_desconto ?? 0, oc_frete: os.oc_frete ?? 0 },
        veiculo: veiculo ? { placa: veiculo.placa, modelo: veiculo.modelo, tag: os.tag_cliente ?? veiculo.tag_cliente ?? null } : null,
        identificacao: identificacaoAtivo(os, veiculo, contratoManut.data ?? null, (filiais.data ?? []).find((x) => x.id === veiculo?.filial_id)?.nome ?? null),
        responsabilidade: {
          natureza: os.natureza_despesa ? NATUREZA_LABEL[os.natureza_despesa as keyof typeof NATUREZA_LABEL] ?? os.natureza_despesa : null,
          pagador: os.responsavel_pagamento ? RESPONSAVEL_LABEL[os.responsavel_pagamento as keyof typeof RESPONSAVEL_LABEL] ?? os.responsavel_pagamento : null,
          base: os.base_contratual ?? null, local: os.local_execucao ? LOCAL_LABEL[os.local_execucao as keyof typeof LOCAL_LABEL] ?? os.local_execucao : null,
          autorizacao: os.autorizacao_por ? `${os.autorizacao_por}${os.autorizacao_em ? ` em ${os.autorizacao_em.split("-").reverse().join("/")}` : ""}` : null,
          limite: os.limite_alcada ?? null, alcadaPor: os.alcada_aprovado_por ?? null, total: ocTotais.total,
        },
        aceite: os.aceite_parecer ? { parecer: PARECER_LABEL[os.aceite_parecer as keyof typeof PARECER_LABEL] ?? os.aceite_parecer, obs: os.aceite_obs ?? null, por: os.aceite_por ?? null, em: os.aceite_em ?? null } : null,
        fiscal: fiscal.data ?? [],
        custoFinal: os.custo_final != null && os.custo_final_oc != null ? { nf: Number(os.custo_final), oc: Number(os.custo_final_oc), validado_em: os.custo_final_validado_em ?? null } : null,
        situacao: situacaoExecucao(os, [...pendCor, ...pendConf, ...pendAt]),
        contrato: os.contract_id && contrato ? { id: contrato.id, cnpj: contrato.cnpj ?? null, contratada: contrato.contratada ?? null, numero_contrato: contrato.numero_contrato ?? null } : null,
        checklist: lista.map((i) => ({ plano_codigo: i.plano_codigo, codigo: i.codigo, descricao: textoNorauto(i.descricao), feito: i.feito,
          resultado: i.resultado ? RESULTADO_LABEL[i.resultado as Resultado] ?? i.resultado : null, medicao: i.medicao ?? i.observacao ?? null })),
        rotulos: { tipo: TIPO_OS[os.tipo] ?? os.tipo, status: STATUS_OS[os.status] ?? os.status, causa: os.causa ? CAUSAS_CORRETIVA[os.causa] ?? os.causa : null, prioridade: PRIORIDADE_LABEL[os.prioridade] ?? os.prioridade },
        assinaturas: assinaturasFeitas,
        atestado: exigeAt || atestado.data ? atestado.data ?? null : undefined,
        proxima: proxima ? { ...proxima, linhas: linhasPlano } : null,
        corretiva: dadosCorretiva,
        // Plano de preventiva, atestado e plano de manutenção do veículo vêm logo após a O.S., um por página, com as mesmas assinaturas.
        documentos: modo === "os" ? { dados: montarDocumentos(), quais: documentosDaOs(os.tipo, exigeAt || !!atestado.data) } : null,
      };
      const r = modo === "laudo"
        ? await gerarPdfLaudoAvarias(base, anexos.orcamentos.data ?? [], anexos.itens.data ?? [], anexos.fotos.data ?? [], cor.documentos.data ?? [])
        : await gerarPdfOsCompleta(base, anexos.orcamentos.data ?? [], anexos.itens.data ?? [], anexos.fotos.data ?? [], anexos.historico.data ?? [], [...(cor.documentos.data ?? []),
          ...(fiscal.data ?? []).flatMap((x) => [
            ...(x.nf_arquivo_path ? [{ id: `nf:${x.orcamento_id ?? x.id}`, os_id: os.id, tipo: "nota_fiscal", arquivo_path: x.nf_arquivo_path, arquivo_nome: `${x.fornecedor} — NF ${x.nf_numero ?? ""}`, observacao: null, created_at: x.nf_emissao ?? "" }] : []),
            ...(x.nf2_arquivo_path ? [{ id: `nf2:${x.orcamento_id ?? x.id}`, os_id: os.id, tipo: "nota_fiscal", arquivo_path: x.nf2_arquivo_path, arquivo_nome: `${x.fornecedor} — NF ${x.nf2_numero ?? ""}`, observacao: null, created_at: x.nf2_emissao ?? "" }] : []),
            ...(x.comprovante_path ? [{ id: `cp:${x.orcamento_id ?? x.id}`, os_id: os.id, tipo: "comprovante_pagamento", arquivo_path: x.comprovante_path, arquivo_nome: `${x.fornecedor}`, observacao: null, created_at: x.pagamento_data ?? "" }] : []),
          ])]);
      const url = URL.createObjectURL(r.blob);
      const a = document.createElement("a"); a.href = url; a.download = `${modo === "laudo" ? "Relatorio-tecnico-avarias" : "OS"}-${os.numero}-${veiculo?.placa ?? ""}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success(`${modo === "laudo" ? "Relatório técnico de avarias" : "PDF"} da O.S. ${os.numero} gerado${r.anexados ? ` com ${r.anexados} anexo(s) em PDF` : ""}.`, r.falhas.length ? { description: `Não foi possível incluir: ${r.falhas.join(", ")}` } : undefined);
    } catch (e) {
      toast.error(e instanceof Error ? `Falha ao gerar o PDF: ${e.message}` : "Falha ao gerar o PDF.");
    } finally { (modo === "laudo" ? setGerandoLaudo : setGerando)(false); }
  };

  const incluirServico = async () => {
    const d = corrigirGrafia(novoServ.trim());
    if (!d) return;
    const prox = lista.length ? Math.max(...lista.map((i) => i.ordem)) + 1 : 0;
    const extras = lista.filter((i) => !i.plano_codigo).length;
    const codigo = os.tipo === "corretiva" ? String(extras + 1) : `A${extras + 1}`;
    const { error } = await supabase.from("manut_os_itens").insert({ os_id: os.id, plano_codigo: null, ordem: prox, codigo, descricao: d, acao: os.tipo === "corretiva" ? "corrigir" : "verificar" });
    if (error) return toast.error(error.message);
    setNovoServ("");
    toast.success("Item incluído na O.S.");
    qc.invalidateQueries({ queryKey: ["manut-os-itens", os.id] });
  };
  const salvarItem = async (i: ItemOs) => {
    const d = corrigirGrafia((rascunho[i.id] ?? i.descricao).trim());
    if (!d) return toast.error("O item precisa de uma descrição. Para tirar o item, use excluir.");
    if (d === i.descricao) { setRascunho(({ [i.id]: _, ...r }) => r); return; }
    const { error } = await supabase.from("manut_os_itens").update({ descricao: d }).eq("id", i.id);
    if (error) return toast.error(error.message);
    setRascunho(({ [i.id]: _, ...r }) => r);
    toast.success("Item atualizado.");
    qc.invalidateQueries({ queryKey: ["manut-os-itens", os.id] });
  };
  const excluirItem = async (i: ItemOs) => {
    if (!(await confirmar(`Excluir o item ${i.codigo ?? ""} da O.S. ${os.numero}?\n\n${textoNorauto(i.descricao)}`))) return;
    const { error } = await supabase.from("manut_os_itens").delete().eq("id", i.id);
    if (error) return toast.error(error.message);
    toast.success("Item excluído da O.S.");
    qc.invalidateQueries({ queryKey: ["manut-os-itens", os.id] });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="grid-cols-[minmax(0,1fr)] max-h-dialog max-w-5xl sm:max-w-5xl overflow-y-auto print:max-h-none print:max-w-none print:border-0 print:shadow-none">
        <ReportLogosHeader sempreVisivel cnpj={contrato?.cnpj} nome={contrato?.contratada} titulo={`Ordem de serviço nº ${os.numero}`}
          subtitulo={`${veiculo?.placa ?? ""}${(os.tag_cliente ?? veiculo?.tag_cliente) ? ` · TAG ${os.tag_cliente ?? veiculo?.tag_cliente}` : ""} ${veiculo?.modelo ?? ""} · ${os.tipo === "corretiva" ? `Corretiva${os.categoria ? ` — ${os.categoria}` : ""}` : `Preventiva ${os.planos.join(" + ")}`} · ${STATUS_OS[os.status]}`} />
        <DialogHeader className="print:hidden"><DialogTitle className="sr-only">O.S. {os.numero}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div><span className="text-muted-foreground">Abertura:</span> {new Date(os.aberta_em).toLocaleDateString("pt-BR")}</div>
          <div><span className="text-muted-foreground">Km abertura:</span> {fmtKm(os.km_abertura)}</div>
          <div><span className="text-muted-foreground">Checklist com evidência:</span> {feitos}/{lista.length}</div>
          <div><span className="text-muted-foreground">Agendada para:</span> {os.data_agendada ? os.data_agendada.split("-").reverse().join("/") : "—"}</div>
          <div><span className="text-muted-foreground">Contrato:</span> {os.contract_id && contrato ? `${contrato.contratada} · ${contrato.numero_contrato}` : "Sem contrato"}</div>
          <div><span className="text-muted-foreground">TAG do cliente:</span> {os.tag_cliente ?? veiculo?.tag_cliente ?? "—"}</div>
          <div className="col-span-2"><span className="text-muted-foreground">Fornecedor:</span> {os.fornecedor ?? "—"}{os.fornecedor_telefone ? ` · ${os.fornecedor_telefone}` : ""}</div>
          <div className="col-span-3"><span className="text-muted-foreground">Situação:</span> <b className={!fechada && !pendCor.length && !pendConf.length && !pendAt.length ? "text-success" : ""}>{situacaoExecucao(os, [...pendCor, ...pendConf, ...pendAt])}</b></div>
        </div>
        <ConformidadeOs os={os} veiculo={veiculo} contrato={contratoManut.data ?? null} docs={cor.documentos.data ?? []} fechada={fechada} totalAprovado={ocTotais.total} />
        {os.tipo === "corretiva" && (
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div><span className="text-muted-foreground">Sistema:</span> {os.categoria ?? "—"}</div>
            <div><span className="text-muted-foreground">Causa:</span> {os.causa ? CAUSAS_CORRETIVA[os.causa] ?? os.causa : "—"}</div>
            <div><span className="text-muted-foreground">Prioridade:</span> {PRIORIDADE_LABEL[os.prioridade] ?? os.prioridade}</div>
          </div>
        )}
        {os.descricao && <p className="text-sm"><b>{os.tipo === "corretiva" ? "Problema relatado:" : "Observação:"}</b> {textoNorauto(os.descricao)}</p>}
        {corretiva && <>
          <SinistroDocumentos os={os} fechada={fechada} docs={cor.documentos.data ?? []} />
          <ChecklistVeiculo os={os} momento="entrada" atual={cor.entrada} entrada={cor.entrada} fechada={fechada} kmSugerido={os.km_abertura} responsavelSugerido={os.lider ?? ""} />
        </>}
        <div className="space-y-1">
          {!fechada && (
            <div className="flex items-center justify-between gap-2 print:hidden">
              <span className="text-xs text-muted-foreground">{editando ? "Altere o texto e confirme, ou exclua itens que não se aplicam a esta O.S." : "Itens da O.S."}</span>
              <Button size="sm" variant={editando ? "secondary" : "outline"} className="h-7" onClick={() => { setEditando(!editando); setRascunho({}); }}>
                {editando ? <><Check className="mr-1 h-4 w-4" />Concluir edição</> : <><Pencil className="mr-1 h-4 w-4" />Editar itens</>}
              </Button>
            </div>
          )}
          {lista.map((i, idx) => (
            <div key={i.id}>
              {(idx === 0 || lista[idx - 1].plano_codigo !== i.plano_codigo) && <div className="mt-2 text-xs font-bold uppercase text-primary">{i.plano_codigo ?? (os.tipo === "corretiva" ? "Serviços corretivos" : "Itens adicionais")}</div>}
              {editando && !fechada ? (
                <div className="flex items-center gap-2 py-0.5 text-sm">
                  <span className="w-8 shrink-0 text-muted-foreground">{i.codigo}</span>
                  <Input className="h-8" value={rascunho[i.id] ?? textoNorauto(i.descricao)} aria-label={`Descrição do item ${i.codigo ?? ""}`}
                    onChange={(e) => setRascunho({ ...rascunho, [i.id]: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") salvarItem(i); if (e.key === "Escape") setRascunho(({ [i.id]: _, ...r }) => r); }} />
                  {rascunho[i.id] !== undefined && rascunho[i.id] !== textoNorauto(i.descricao) && <>
                    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" title="Salvar" onClick={() => salvarItem(i)}><Check className="h-4 w-4 text-primary" /></Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" title="Desfazer" onClick={() => setRascunho(({ [i.id]: _, ...r }) => r)}><X className="h-4 w-4" /></Button>
                  </>}
                  <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" title="Excluir item" aria-label={`Excluir item ${i.codigo ?? ""}`} onClick={() => excluirItem(i)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 items-center gap-1 py-0.5 text-sm md:grid-cols-[1fr_170px_260px]">
                  <div className="flex items-start gap-2"><span className="w-8 shrink-0 text-muted-foreground">{i.codigo}</span><span>{textoNorauto(i.descricao)}</span></div>
                  <Select disabled={fechada} value={i.resultado ?? undefined} onValueChange={(v) => marcar(i, { resultado: v })}>
                    <SelectTrigger className={`h-8 ${!i.resultado ? "border-destructive/60" : ""}`} aria-label={`Resultado do item ${i.codigo ?? ""}`}><SelectValue placeholder="Resultado" /></SelectTrigger>
                    <SelectContent>{Object.entries(RESULTADO_LABEL).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input className={`h-8 ${i.resultado && itemSemEvidencia(i) ? "border-destructive/60" : ""}`} disabled={fechada} aria-label={`Medição ou evidência do item ${i.codigo ?? ""}`}
                    placeholder={i.resultado === "nao_aplicavel" ? "Motivo (opcional)" : sugestaoMedicao(i.descricao)}
                    value={medicoes[i.id] ?? i.medicao ?? ""} onChange={(e) => setMedicoes({ ...medicoes, [i.id]: e.target.value })}
                    onBlur={(e) => { const v = e.target.value.trim(); setMedicoes(({ [i.id]: _, ...r }) => r); if (v !== (i.medicao ?? "")) void marcar(i, { medicao: v || null }); }} />
                </div>
              )}
            </div>
          ))}
          {!lista.length && <EstadoVazio texto="Nenhum item listado ainda." />}
          {!fechada && redundantes.length > 0 && (
            <div className="rounded-md border border-warning/50 bg-warning/10 p-2 text-xs print:hidden">
              <p className="mb-1 flex items-center gap-1 font-semibold"><AlertTriangle className="h-4 w-4 text-warning" />Itens que parecem descrever o mesmo serviço:</p>
              {redundantes.map(([a, b]) => (
                <div key={`${a.id}-${b.id}`} className="flex flex-wrap items-center gap-2">
                  <span>{a.codigo} “{textoNorauto(a.descricao)}” × {b.codigo} “{textoNorauto(b.descricao)}”</span>
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => excluirItem(b)}><Trash2 className="mr-1 h-3 w-3" />Excluir {b.codigo}</Button>
                </div>
              ))}
            </div>
          )}
          {!fechada && (os.tipo === "corretiva" || editando) && (
            <div className="flex gap-2 pt-1 print:hidden">
              <Input value={novoServ} onChange={(e) => setNovoServ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && incluirServico()}
                placeholder={os.tipo === "corretiva" ? "Incluir serviço executado (ex.: troca da bomba d'água)" : "Incluir novo item (ex.: trocar palheta do limpador)"} />
              <Button size="sm" variant="outline" disabled={!novoServ.trim()} onClick={incluirServico}><Plus className="mr-1 h-4 w-4" />Incluir</Button>
            </div>
          )}
        </div>
        <ReusoOrcamentoOs os={os} modelo={veiculo?.modelo ?? null} fechada={fechada} />
        {lavagem && <OsLavagemFotos os={os} fotos={(anexos.fotos.data ?? []) as never} fechada={fechada} />}
        <OsCompra os={os} fechada={fechada} />
        <FiscalGarantiaOs os={os} orcs={anexos.orcamentos.data ?? []} fiscal={fiscal.data ?? []} fechada={fechada} cancelada={os.status === "cancelada"} />
        {corretiva && <LaudoAvarias os={os} fechada={fechada} itens={anexos.itens.data ?? []} fotos={anexos.fotos.data ?? []} laudos={cor.laudos.data ?? []} />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div><Label>Hodômetro no encerramento</Label><Input type="number" disabled={fechada} value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></div>
          <div><Label>Mecânico executor{!fechada && <GerenciarCadastroBotao tipo="mecanico" />}</Label><Input disabled={fechada} list="cad-os-mecanico" value={f.mecanico} onChange={(e) => setF({ ...f, mecanico: e.target.value })} /></div>
          <div><Label>Líder de oficina{!fechada && <GerenciarCadastroBotao tipo="lider" />}</Label><Input disabled={fechada} list="cad-os-lider" value={f.lider} onChange={(e) => setF({ ...f, lider: e.target.value })} /></div>
          <CadastroOsDatalist id="cad-os-mecanico" tipo="mecanico" />
          <CadastroOsDatalist id="cad-os-lider" tipo="lider" />
          <div><Label>TAG do cliente</Label><Input disabled={fechada} maxLength={TAG_MAX} value={f.tag} placeholder="Identificação no cliente" onChange={(e) => setF({ ...f, tag: e.target.value.toUpperCase() })} /></div>
          <div className="sm:col-span-3"><div className="flex items-center justify-between gap-2"><Label>Observações</Label><BotaoIaOs osId={os.id} campo="observacoes" disabled={fechada} atual={f.obs} extra={[f.km && `Hodômetro no encerramento: ${f.km}`, f.mecanico && `Mecânico: ${f.mecanico}`, f.lider && `Líder: ${f.lider}`].filter(Boolean).join("\n")} onTexto={(t) => setF((p) => ({ ...p, obs: t }))} /></div><Textarea disabled={fechada} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></div>
        </div>
        {corretiva && <>
          <ChecklistVeiculo os={os} momento="saida" atual={cor.saida} entrada={cor.entrada} fechada={fechada} kmSugerido={Number(f.km) || os.km_abertura} responsavelSugerido={f.lider || os.lider || ""} />
        </>}
        <AtestadoFreioOs os={os} atestado={atestado.data ?? null} exige={exigeAt} fechada={fechada} tipoVeiculo={veiculo?.tipo ?? null}
          kmSugerido={Number(f.km) || os.km_fechamento || os.km_abertura} responsavelSugerido={f.mecanico || os.mecanico || ""} />
        <AceiteTecnicoOs os={os} fechada={fechada} sugestaoNome={f.lider || os.lider || ""} />
        {!fechada && <PendenciasCorretiva pendencias={[...pendCor, ...pendConf, ...pendAt]} corretiva={corretiva} />}
        <ProximaPreventivaOs linhas={linhasPlano} proxima={proxima} numeroOs={os.numero} />
        <OsAssinaturas os={os} placa={veiculo?.placa ?? null} cancelada={os.status === "cancelada"} sugestoes={{ mecanico: f.mecanico || os.mecanico || "", lider: f.lider || os.lider || "" }} />
        {os.concluida_em && <p className="text-xs text-muted-foreground">Concluída em {new Date(os.concluida_em).toLocaleString("pt-BR")}.</p>}
        <div className="flex flex-wrap justify-end gap-2 print:hidden">
          <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
          {corretiva && <Button variant="outline" disabled={gerandoLaudo} onClick={() => baixarPdf("laudo")}>{gerandoLaudo ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}Relatório técnico de avarias</Button>}
          <DocumentosImpressao preventiva={os.tipo === "preventiva"} montar={montarDocumentos} numero={os.numero} placa={veiculo?.placa ?? null} />
          <Button variant="outline" disabled={gerando} onClick={() => baixarPdf()}>{gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}PDF da O.S. completa</Button>
          {!fechada && <>
            <Button variant="ghost" onClick={() => salvar("cancelada")}>Cancelar O.S.</Button>
            <Button variant="outline" onClick={() => salvar()}>Salvar</Button>
            <Button onClick={() => salvar("concluida")}>Concluir O.S.</Button>
          </>}
        </div>
      </PainelLateralContent>
    </Dialog>
  );
}
