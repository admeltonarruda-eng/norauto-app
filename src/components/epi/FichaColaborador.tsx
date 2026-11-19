import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, BarChart3, ArrowLeft, Copy, ExternalLink, FileDown, FileUp, Loader2, MessageCircle, Printer, Plus, Search, Send, Trash2, Undo2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClientLogo } from "@/components/ClientLogo";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useFilial } from "@/hooks/use-filial";
import { hojeIso } from "@/lib/billing-status";
import { norm } from "@/lib/sgg-import";
import { linkWhatsapp } from "@/lib/os-assinatura";
import {
  CATEGORIA_LABEL, MOTIVO_LABEL, PRAZO_LINK_EPI_DIAS, SITUACAO_ASSINATURA_LABEL, SITUACAO_CA_LABEL, TAMANHOS_SUGERIDOS, TAMANHO_TIPO_LABEL,
  chaveEstoque, emUso, tomadorDe, SEM_TOMADOR, estaAssinada, mensagemConviteEpi, saldoEstoque, situacaoAssinaturaEntrega, situacaoCa, situacaoLink, situacaoTroca, tamanhoDoColaborador, trocaPrevista, urlAssinaturaEpi,
  type Categoria, type ItemEpi, type Motivo, type SituacaoTroca, type Tamanhos,
} from "@/lib/epi";
import { fmtData, useContratos } from "@/components/sgg/shared";
import {
  useAssinaturasEpi, useColabsEpi, useEntregasEpi, useInvalidarEpi, useItensEpi, useMovimentosEpi, useTamanhosEpi,
  type AssinaturaRow, type ColabEpi, type EntregaRow,
} from "./dados";
import { ImportarFichaAntiga } from "./ImportarFichaAntiga";
import { abrirArquivo, abrirFichaPdf, baixarFichasTomador } from "./abrir-ficha-pdf";
import { useQuery } from "@tanstack/react-query";

export const TROCA_CLS: Record<SituacaoTroca, string> = {
  vencida: "bg-destructive text-destructive-foreground",
  proxima: "bg-warning text-warning-foreground",
  ok: "bg-success text-success-foreground",
  sem_prazo: "bg-muted text-muted-foreground",
};

/** Lista de colaboradores + ficha do escolhido (EPI ou uniformes). */
export function Fichas({ categoria, colabInicial }: { categoria: Categoria; colabInicial?: string }) {
  const hoje = hojeIso();
  const colabs = useColabsEpi();
  const entregas = useEntregasEpi();
  const assinaturas = useAssinaturasEpi();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("ativos");
  const [sel, setSel] = useState<string | null>(colabInicial ?? null);
  const [importar, setImportar] = useState(false);
  const [tomador, setTomador] = useState("todos");
  const { todas: filiaisTodas } = useFilial();
  const itensQ = useItensEpi();
  const [gerando, setGerando] = useState<string | null>(null);
  const tomadores = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of colabs.data ?? []) if (c.ativo) m.set(tomadorDe(c), (m.get(tomadorDe(c)) ?? 0) + 1);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [colabs.data]);
  const contratos = useContratos();
  // Logo/CNPJ do cliente: contrato do colaborador, senão o contrato cujo nome começa pelo tomador do cadastro.
  const cnpjCliente = useMemo(() => {
    const cs = contratos.data ?? [];
    const porId = new Map(cs.map((c) => [c.id, c]));
    const m = new Map<string, string | null>();
    for (const c of colabs.data ?? []) {
      const t = tomadorDe(c);
      if (m.get(t)) continue;
      const k = c.contract_id ? porId.get(c.contract_id) : undefined;
      const achado = k ?? cs.find((x) => norm(x.contratada ?? "").startsWith(norm(t)));
      m.set(t, achado?.cnpj ?? null);
    }
    return m;
  }, [contratos.data, colabs.data]);
  const filialNome = (id: string | null) => filiaisTodas.find((f) => f.id === id)?.nome ?? null;

  const porColab = useMemo(() => {
    const m = new Map<string, { vencidas: number; proximas: number; semAssinatura: number; itens: number }>();
    const lista = (entregas.data ?? []).filter((e) => e.categoria === categoria);
    for (const e of lista) {
      const r = m.get(e.colaborador_id) ?? { vencidas: 0, proximas: 0, semAssinatura: 0, itens: 0 };
      if (!estaAssinada(situacaoAssinaturaEntrega(e, assinaturas.data ?? []))) r.semAssinatura++;
      m.set(e.colaborador_id, r);
    }
    for (const e of emUso(lista)) {
      const r = m.get(e.colaborador_id)!;
      r.itens++;
      const s = situacaoTroca(e.troca_prevista, hoje);
      if (s === "vencida") r.vencidas++;
      if (s === "proxima") r.proximas++;
    }
    return m;
  }, [entregas.data, assinaturas.data, categoria, hoje]);

  const q = norm(busca);
  const visiveis = (colabs.data ?? []).filter((c) => {
    const r = porColab.get(c.id);
    return (filtro === "todos" || (filtro === "ativos" && c.ativo) || (filtro === "sem_ficha" && c.ativo && !r?.itens) || (filtro === "pendentes" && c.ativo && !!r && (r.vencidas > 0 || r.semAssinatura > 0)))
      && (tomador === "todos" || tomadorDe(c) === tomador)
      && (!q || norm(`${c.nome} ${c.cpf ?? ""} ${c.funcao ?? ""} ${c.matricula ?? ""}`).includes(q));
  });
  const atual = (colabs.data ?? []).find((c) => c.id === sel) ?? null;
  // Mesmo padrão dos QR codes e escalas: um grupo por cliente, "Sem tomador" por último.
  const grupos = useMemo(() => {
    const m = new Map<string, typeof visiveis>();
    for (const c of visiveis) { const t = tomadorDe(c); m.set(t, [...(m.get(t) ?? []), c]); }
    return [...m].sort((a, b) => (a[0] === SEM_TOMADOR ? 1 : 0) - (b[0] === SEM_TOMADOR ? 1 : 0) || a[0].localeCompare(b[0], "pt-BR"));
  }, [visiveis]);
  const gerarFichasTomador = async (cli: string = tomador) => {
    const alvo = (colabs.data ?? []).filter((c) => c.ativo && tomadorDe(c) === cli);
    if (!alvo.length) return toast.error("Nenhum colaborador ativo neste cliente.");
    if (!window.confirm(`Gerar num único PDF para imprimir o relatório de gestão e indicadores do cliente seguido do dossiê completo (EPI, uniformes e fichas antigas) dos ${alvo.length} colaborador(es) ativos de ${cli}? Pode levar alguns minutos.`)) return;
    try {
      setGerando("0/" + alvo.length);
      const { gerarRelatorioTomadorPdf } = await import("@/lib/epi-relatorio-tomador");
      const relatorio = await gerarRelatorioTomadorPdf({ colaboradores: colabs.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itensQ.data ?? [], hoje, tomadores: [cli], filialNome });
      const r = await baixarFichasTomador({ tomador: cli, colabs: alvo, relatorio, filialNome, progresso: (f, t) => setGerando(`${f}/${t}`) });
      toast.success(`${r.geradas} ficha(s) geradas.${r.falhas.length ? ` Falharam: ${r.falhas.join(", ")}.` : ""}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar as fichas."); }
    finally { setGerando(null); }
  };
  const gerarRelatorio = async () => {
    setGerando("relatorio");
    try {
      const { gerarRelatorioTomadorPdf } = await import("@/lib/epi-relatorio-tomador");
      const blob = await gerarRelatorioTomadorPdf({ colaboradores: colabs.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itensQ.data ?? [], hoje, tomadores: tomador === "todos" ? undefined : [tomador], filialNome });
      abrirArquivo(null, URL.createObjectURL(blob), `Relatorio controle EPI - ${tomador === "todos" ? "todos os clientes" : tomador}.pdf`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o relatório."); }
    finally { setGerando(null); }
  };
  const erro = colabs.error ?? entregas.error ?? assinaturas.error;
  if (erro) return <QueryErrorCard error={erro} onRetry={() => { colabs.refetch(); entregas.refetch(); assinaturas.refetch(); }} />;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* No celular, com alguém escolhido, a lista some e a ficha aparece no lugar (com botão para voltar). */}
      <Card className={`min-w-0 max-h-[calc(100vh-14rem)] flex-col p-3 ${atual ? "hidden lg:flex" : "flex"}`}>
        <Button size="sm" variant="outline" className="mb-2" onClick={() => setImportar(true)}><FileUp className="mr-1 h-4 w-4" />Anexar ficha antiga</Button>
        {importar && <ImportarFichaAntiga onClose={() => setImportar(false)} />}
        <div className="relative mb-2">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar colaborador" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Select value={tomador} onValueChange={setTomador}>
          <SelectTrigger className="mb-2" aria-label="Cliente"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os clientes</SelectItem>
            {tomadores.map(([t, n]) => <SelectItem key={t} value={t}>{t} ({n})</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="mb-2 grid grid-cols-2 gap-2">
          <Button size="sm" variant="outline" disabled={tomador === "todos" || !!gerando} onClick={() => gerarFichasTomador()} title={tomador === "todos" ? "Escolha um cliente ou use o botão de impressão de cada cliente" : undefined}>
            {gerando && gerando !== "relatorio" ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" />{gerando}</> : <><FileDown className="mr-1 h-4 w-4" />Fichas do cliente</>}
          </Button>
          <Button size="sm" variant="outline" disabled={!!gerando} onClick={gerarRelatorio}>
            {gerando === "relatorio" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <BarChart3 className="mr-1 h-4 w-4" />}Relatório
          </Button>
        </div>
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="mb-2"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ativos">Ativos</SelectItem>
            <SelectItem value="pendentes">Com troca vencida ou sem assinatura</SelectItem>
            <SelectItem value="sem_ficha">Sem nenhuma entrega</SelectItem>
            <SelectItem value="todos">Todos</SelectItem>
          </SelectContent>
        </Select>
        <ul className="-mx-1 flex-1 overflow-y-auto">
          {colabs.isLoading && <li className="p-2 text-sm text-muted-foreground">Carregando…</li>}
          {grupos.map(([cli, ls]) => (
            <li key={cli} className="py-1">
              <div className="sticky top-0 z-10 mb-1 flex items-center gap-2 rounded-md border bg-card p-1.5">
                {cli !== SEM_TOMADOR && <ClientLogo cnpj={cnpjCliente.get(cli)} nome={cli} className="h-6" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{cli}</div>
                  <div className="text-[11px] text-muted-foreground">{ls.length} colaborador(es)</div>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={`Imprimir fichas de ${cli}`} title="Imprimir as fichas de todos os colaboradores deste cliente" disabled={!!gerando} onClick={() => gerarFichasTomador(cli)}><Printer className="h-4 w-4" /></Button>
              </div>
              <ul className="divide-y">
              {ls.map((c) => {
                const r = porColab.get(c.id);
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => setSel(c.id)} className={`w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${sel === c.id ? "bg-primary/10" : ""}`}>
                      <span className="block truncate font-medium">{c.nome}</span>
                      <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                        {c.funcao ?? "—"}
                        {!r?.itens && c.ativo && <Badge variant="outline" className="h-4 px-1 text-[10px]">sem entrega</Badge>}
                        {!!r?.vencidas && <Badge className="h-4 bg-destructive px-1 text-[10px] text-destructive-foreground">{r.vencidas} troca vencida</Badge>}
                        {!!r?.proximas && <Badge className="h-4 bg-warning px-1 text-[10px] text-warning-foreground">{r.proximas} a trocar</Badge>}
                        {!!r?.semAssinatura && <Badge variant="outline" className="h-4 border-destructive/40 px-1 text-[10px] text-destructive">{r.semAssinatura} sem assinatura</Badge>}
                      </span>
                    </button>
                  </li>
                );
              })}
              </ul>
            </li>
          ))}
          {!colabs.isLoading && !visiveis.length && <li className="p-2 text-sm text-muted-foreground">Nenhum colaborador.</li>}
        </ul>
        <p className="pt-2 text-xs text-muted-foreground">{visiveis.length} colaborador(es)</p>
      </Card>
      {atual ? (
        <div className="min-w-0 space-y-2">
          <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setSel(null)}><ArrowLeft className="mr-1 h-4 w-4" />Voltar à lista</Button>
          <Ficha key={atual.id} colab={atual} categoria={categoria} />
        </div>
      ) : (
        <Card className="hidden place-items-center p-10 text-sm text-muted-foreground lg:grid">Escolha um colaborador para ver a ficha de {categoria === "epi" ? "EPI" : "uniformes"}.</Card>
      )}
    </div>
  );
}

function Ficha({ colab, categoria }: { colab: ColabEpi; categoria: Categoria }) {
  const hoje = hojeIso();
  const itens = useItensEpi();
  const entregasQ = useEntregasEpi();
  const assinaturasQ = useAssinaturasEpi();
  const tamanhosQ = useTamanhosEpi();
  const invalidar = useInvalidarEpi();
  const { todas: filiais } = useFilial();
  const [nova, setNova] = useState(false);
  const [devolver, setDevolver] = useState<EntregaRow | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const minhas = useMemo(() => (entregasQ.data ?? []).filter((e) => e.colaborador_id === colab.id), [entregasQ.data, colab.id]);
  const daCategoria = minhas.filter((e) => e.categoria === categoria).sort((a, b) => b.entregue_em.localeCompare(a.entregue_em) || b.created_at.localeCompare(a.created_at));
  const assinaturas = useMemo(() => (assinaturasQ.data ?? []).filter((a) => a.colaborador_id === colab.id), [assinaturasQ.data, colab.id]);
  const emUsoIds = new Set(emUso(daCategoria).map((e) => e.id));
  const itemPorId = new Map((itens.data ?? []).map((i) => [i.id, i]));
  const tam = tamanhosQ.data?.get(colab.id) ?? null;
  const filialNome = filiais.find((f) => f.id === colab.filial_id)?.nome ?? null;
  const pendentes = minhas.filter((e) => !estaAssinada(situacaoAssinaturaEntrega(e, assinaturas)));
  const [importar, setImportar] = useState(false);

  const anular = async (e: EntregaRow) => {
    const motivo = window.prompt(`Anular a entrega de ${e.item_nome} em ${fmtData(e.entregue_em)} (veio da ficha em papel)? Ela continua no histórico, marcada como anulada. Informe o motivo:`);
    if (!motivo?.trim()) return;
    const { error } = await supabase.from("epi_entregas").update({ anulada_em: new Date().toISOString(), anulada_motivo: motivo.trim() }).eq("id", e.id);
    if (error) return toast.error(error.message);
    toast.success("Entrega anulada e registrada na auditoria. Lance a entrega correta, se for o caso.");
    invalidar();
  };
  const apagar = async (e: EntregaRow) => {
    if (!window.confirm(`Apagar a entrega de ${e.item_nome} em ${fmtData(e.entregue_em)}? ${e.origem === "ficha_papel" ? "Ela veio da ficha antiga e não mexe no estoque." : "A quantidade volta para o estoque."}`)) return;
    const { error } = await supabase.from("epi_entregas").delete().eq("id", e.id);
    if (error) return toast.error(error.message);
    toast.success("Entrega apagada e estoque devolvido.");
    invalidar();
  };

  const imprimir = async () => {
    setGerandoPdf(true);
    try { await abrirFichaPdf({ colab, categoria, filial: filialNome }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar a ficha."); }
    finally { setGerandoPdf(false); }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{colab.nome}</h2>
            <p className="text-sm text-muted-foreground">
              {[colab.funcao, colab.matricula ? `Matrícula ${colab.matricula}` : null, colab.cpf ? `CPF ${colab.cpf}` : null, filialNome].filter(Boolean).join(" · ")}
            </p>
            {!colab.ativo && <Badge variant="secondary" className="mt-1">Inativo</Badge>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setNova(true)} disabled={!colab.ativo}><Plus className="mr-1 h-4 w-4" />Registrar entrega</Button>
            <Button size="sm" variant="outline" onClick={imprimir} disabled={gerandoPdf}>
              {gerandoPdf ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}Dossiê em PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => setImportar(true)}><FileUp className="mr-1 h-4 w-4" />Anexar ficha antiga</Button>
          </div>
        </div>
        <TamanhosColab colabId={colab.id} tam={tam} />
      </Card>

      <FichasAnteriores colabId={colab.id} />
      {importar && <ImportarFichaAntiga colabFixo={colab} onClose={() => setImportar(false)} />}

      <PainelAssinatura colab={colab} pendentes={pendentes} assinaturas={assinaturas} />

      <Card className="p-0">
        <div className="border-b px-4 py-2 text-sm font-semibold">Entregas de {categoria === "epi" ? "EPI" : "uniforme"} ({daCategoria.length})</div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Entrega</TableHead><TableHead>Item</TableHead>{categoria === "epi" && <TableHead>CA</TableHead>}
                <TableHead className="text-right">Qtd</TableHead><TableHead>Tam.</TableHead><TableHead>Motivo</TableHead>
                <TableHead>Troca</TableHead><TableHead>Assinatura</TableHead><TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {daCategoria.map((e) => {
                const sa = situacaoAssinaturaEntrega(e, assinaturas);
                const st = situacaoTroca(e.troca_prevista, hoje);
                const item = itemPorId.get(e.item_id);
                const ca = item ? situacaoCa(item, hoje) : null;
                return (
                  <TableRow key={e.id} className={e.anulada_em ? "text-muted-foreground line-through decoration-destructive/60" : emUsoIds.has(e.id) ? "" : "text-muted-foreground"}>
                    <TableCell className="whitespace-nowrap">{fmtData(e.entregue_em)}</TableCell>
                    <TableCell>{e.item_nome}{e.responsavel_entrega && <span className="block text-xs text-muted-foreground no-underline">Entregue por {e.responsavel_entrega}</span>}{e.anulada_em ? <span className="block text-xs text-destructive">Anulada em {fmtData(e.anulada_em)} — {e.anulada_motivo}</span> : !emUsoIds.has(e.id) && <span className="block text-xs">{e.devolvido_em ? `Devolvido ${fmtData(e.devolvido_em)}${e.devolucao_motivo ? ` — ${e.devolucao_motivo}` : ""}` : "Substituído"}</span>}</TableCell>
                    {categoria === "epi" && (
                      <TableCell className="whitespace-nowrap">
                        {e.ca_numero ?? <span className="text-destructive">sem CA</span>}
                        {emUsoIds.has(e.id) && (ca === "vencido" || ca === "a_vencer") && <span className="block text-xs text-destructive">{SITUACAO_CA_LABEL[ca]}</span>}
                      </TableCell>
                    )}
                    <TableCell className="text-right">{e.quantidade}</TableCell>
                    <TableCell>{e.tamanho || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{MOTIVO_LABEL[e.motivo as Motivo] ?? e.motivo}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {fmtData(e.troca_prevista)}
                      {emUsoIds.has(e.id) && st !== "ok" && st !== "sem_prazo" && <Badge className={`ml-1 ${TROCA_CLS[st]}`}>{st === "vencida" ? "vencida" : "trocar"}</Badge>}
                    </TableCell>
                    <TableCell>
                      <Badge variant={sa === "assinada" ? "default" : "outline"} className={sa === "assinada" ? "bg-success text-success-foreground" : sa === "papel" ? "border-success/40 text-success" : sa === "pendente" ? "border-destructive/40 text-destructive" : ""}>{SITUACAO_ASSINATURA_LABEL[sa]}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {!e.devolvido_em && !e.anulada_em && <Button size="icon" variant="ghost" className="h-7 w-7" title="Registrar devolução" onClick={() => setDevolver(e)}><Undo2 className="h-4 w-4" /></Button>}
                      {e.origem === "ficha_papel" && !e.anulada_em && <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Anular (correção)" onClick={() => anular(e)}><XCircle className="h-4 w-4" /></Button>}
                      {sa !== "assinada" && sa !== "papel" && <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Apagar entrega" onClick={() => apagar(e)}><Trash2 className="h-4 w-4" /></Button>}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!daCategoria.length && <TableRow><TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">Nenhuma entrega registrada.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      {nova && <NovaEntrega colab={colab} categoria={categoria} tam={tam} entregas={minhas} onClose={() => setNova(false)} />}
      {devolver && <Devolucao entrega={devolver} onClose={() => setDevolver(null)} />}
    </div>
  );
}

function FichasAnteriores({ colabId }: { colabId: string }) {
  const invalidar = useInvalidarEpi();
  const q = useQuery({
    queryKey: ["epi-fichas-importadas", colabId],
    queryFn: async () => {
      const { data, error } = await supabase.from("epi_fichas_importadas").select("id,arquivo_nome,arquivo_path,data_ficha,itens_importados,created_at").eq("colaborador_id", colabId).order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const abrir = async (path: string) => {
    const janela = window.open("", "_blank");
    const { data, error } = await supabase.storage.from("sgg-documentos").createSignedUrl(path, 600);
    if (error) { janela?.close(); return toast.error(error.message); }
    abrirArquivo(janela, data.signedUrl, path.split("/").pop() ?? "ficha");
  };
  const audit = useQuery({
    queryKey: ["epi-fichas-importadas", colabId, "auditoria"],
    queryFn: async () => {
      const { data, error } = await supabase.from("epi_auditoria").select("id,acao,detalhe,usuario,criado_em").eq("colaborador_id", colabId).order("criado_em", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  if (!q.data?.length) return null;
  const ACAO: Record<string, string> = { ficha_anexada: "Ficha anexada", entrega_importada: "Entrega importada", entrega_anulada: "Entrega anulada", devolucao: "Devolução" };
  return (
    <Card className="p-3 text-sm">
      <p className="mb-1 font-semibold">Fichas antigas anexadas ({q.data.length})</p>
      <ul className="divide-y">
        {q.data.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span>{f.arquivo_nome} <span className="text-xs text-muted-foreground">· {f.data_ficha ? `ficha de ${fmtData(f.data_ficha)} · ` : ""}{f.itens_importados} entrega(s) · anexada em {fmtData(f.created_at)}</span></span>
            <span className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => abrir(f.arquivo_path)}><ExternalLink className="mr-1 h-4 w-4" />Original</Button>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">Os originais têm assinatura física: ficam só para consulta, sem editar nem excluir. Para corrigir uma linha, anule-a com motivo e lance a correta.</p>
      {!!audit.data?.length && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium">Trilha de auditoria ({audit.data.length})</summary>
          <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto text-xs">
            {audit.data.map((a) => <li key={a.id}><span className="text-muted-foreground">{new Date(a.criado_em).toLocaleString("pt-BR")}</span> · {ACAO[a.acao] ?? a.acao} · {a.detalhe}{a.usuario ? ` · usuário ${a.usuario.slice(0, 8)}` : ""}</li>)}
          </ul>
        </details>
      )}
    </Card>
  );
}

function TamanhosColab({ colabId, tam }: { colabId: string; tam: Tamanhos | null }) {
  const invalidar = useInvalidarEpi();
  const salvar = async (campo: keyof Tamanhos, valor: string) => {
    const { error } = await supabase.from("epi_tamanhos").upsert({ colaborador_id: colabId, ...({ [campo]: valor || null } as Pick<Tamanhos, typeof campo>), updated_at: new Date().toISOString() }, { onConflict: "colaborador_id" });
    if (error) return toast.error(error.message);
    toast.success("Tamanho salvo.");
    invalidar();
  };
  const campos: (keyof Tamanhos)[] = ["camisa", "calca", "calcado", "luva"];
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {campos.map((c) => (
        <div key={c}>
          <Label className="text-xs text-muted-foreground">{TAMANHO_TIPO_LABEL[c]}</Label>
          <Select value={tam?.[c] ?? ""} onValueChange={(v) => salvar(c, v === "_" ? "" : v)}>
            <SelectTrigger className="h-8" aria-label={`Tamanho ${TAMANHO_TIPO_LABEL[c]}`}><SelectValue placeholder="Não informado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="_">Não informado</SelectItem>
              {TAMANHOS_SUGERIDOS[c].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  );
}

function PainelAssinatura({ colab, pendentes, assinaturas }: { colab: ColabEpi; pendentes: EntregaRow[]; assinaturas: AssinaturaRow[] }) {
  const invalidar = useInvalidarEpi();
  const [contato, setContato] = useState(colab.telefone ?? "");
  const [gerando, setGerando] = useState(false);
  const ativa = assinaturas.filter((a) => !a.revogado_em && !a.assinado_em).sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0] ?? null;
  const sit = ativa ? situacaoLink(ativa) : null;
  const assinadas = assinaturas.filter((a) => a.assinado_em && !a.revogado_em);
  const cobreTudo = !!ativa && sit === "pendente" && pendentes.every((e) => ativa.entregas.includes(e.id));

  const gerar = async () => {
    setGerando(true);
    const { error } = await supabase.rpc("epi_link_assinatura", { _colaborador_id: colab.id, _contato: contato.trim() || undefined, _dias: PRAZO_LINK_EPI_DIAS });
    setGerando(false);
    if (error) return toast.error(error.message);
    toast.success("Link gerado. Envie pelo WhatsApp.");
    invalidar();
  };
  const cancelar = async () => {
    if (!ativa || !window.confirm("Cancelar este link? Ele deixa de funcionar.")) return;
    const { error } = await supabase.from("epi_assinaturas").update({ revogado_em: new Date().toISOString() }).eq("id", ativa.id);
    if (error) return toast.error(error.message);
    toast.success("Link cancelado.");
    invalidar();
  };
  const url = ativa ? urlAssinaturaEpi(ativa.token) : "";
  const msg = ativa ? mensagemConviteEpi({ nome: colab.nome, url, expira_em: ativa.expira_em, itens: ativa.entregas.length }) : "";
  const copiar = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("Link copiado."); } catch { window.prompt("Copie o link:", url); }
  };

  if (!pendentes.length && !ativa) {
    return assinadas.length ? (
      <Card className="flex items-center gap-2 border-success/40 bg-success/5 p-3 text-sm">
        <Badge className="bg-success text-success-foreground">Tudo assinado</Badge>
        Última assinatura em {new Date(assinadas[assinadas.length - 1].assinado_em!).toLocaleString("pt-BR")}.
      </Card>
    ) : null;
  }
  return (
    <Card className="space-y-2 border-primary/30 bg-primary/5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Assinatura do colaborador por link (WhatsApp)</span>
        {pendentes.length > 0 && <Badge variant="outline" className="border-destructive/40 text-destructive">{pendentes.length} entrega(s) sem assinatura</Badge>}
      </div>
      {ativa && sit === "pendente" ? (
        <div className="space-y-2">
          <p className="text-muted-foreground">Link enviado para {ativa.entregas.length} item(ns), válido até {new Date(ativa.expira_em).toLocaleDateString("pt-BR")}. O colaborador abre no celular, confere e assina com o dedo.</p>
          {!cobreTudo && <p className="flex items-center gap-1 text-warning-foreground"><AlertTriangle className="h-4 w-4" />Há entregas novas fora deste link — gere um novo link para incluir tudo.</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild><a href={linkWhatsapp(ativa.contato ?? contato, msg)} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-4 w-4" />Enviar no WhatsApp</a></Button>
            <Button size="sm" variant="outline" onClick={copiar}><Copy className="mr-1 h-4 w-4" />Copiar link</Button>
            {!cobreTudo && <Button size="sm" variant="outline" onClick={gerar} disabled={gerando}><Send className="mr-1 h-4 w-4" />Novo link com tudo</Button>}
            <Button size="sm" variant="ghost" className="text-destructive" onClick={cancelar}><XCircle className="mr-1 h-4 w-4" />Cancelar link</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Label htmlFor="tel" className="text-xs">WhatsApp do colaborador (com DDD)</Label>
            <Input id="tel" className="h-8" value={contato} onChange={(e) => setContato(e.target.value)} placeholder="(91) 98888-7777" />
          </div>
          <Button size="sm" onClick={gerar} disabled={gerando || !pendentes.length}>
            {gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}Gerar link de assinatura
          </Button>
          {sit === "expirado" && <span className="text-xs text-destructive">O link anterior venceu.</span>}
        </div>
      )}
    </Card>
  );
}

type Linha = { item_id: string; quantidade: number; tamanho: string };

function NovaEntrega({ colab, categoria, tam, entregas, onClose }: { colab: ColabEpi; categoria: Categoria; tam: Tamanhos | null; entregas: EntregaRow[]; onClose: () => void }) {
  const hoje = hojeIso();
  const itensQ = useItensEpi();
  const movs = useMovimentosEpi();
  const invalidar = useInvalidarEpi();
  const [data, setData] = useState(hoje);
  const [motivo, setMotivo] = useState<Motivo>("primeira");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [responsavel, setResponsavel] = useState("");
  useEffect(() => { supabase.auth.getUser().then(({ data }) => { const u = data.user; setResponsavel((r) => r || String(u?.user_metadata?.full_name ?? u?.user_metadata?.nome ?? u?.email ?? "")); }); }, []);
  const itens = (itensQ.data ?? []).filter((i) => i.ativo && i.categoria === categoria);
  const porId = new Map(itens.map((i) => [i.id, i]));
  const saldo = useMemo(() => saldoEstoque(movs.data ?? []), [movs.data]);
  const uso = new Map(emUso(entregas).map((e) => [e.item_id, e]));

  const adicionar = (id: string) => {
    const i = porId.get(id);
    if (!i || linhas.some((l) => l.item_id === id)) return;
    setLinhas([...linhas, { item_id: id, quantidade: i.qtd_padrao, tamanho: tamanhoDoColaborador(tam, i.tamanho_tipo) }]);
  };
  const mudar = (k: number, p: Partial<Linha>) => setLinhas(linhas.map((l, j) => (j === k ? { ...l, ...p } : l)));

  const avisos = (l: Linha, i: ItemEpi) => {
    const a: string[] = [];
    const ca = situacaoCa(i, data);
    if (ca === "vencido" || ca === "sem_ca") a.push(SITUACAO_CA_LABEL[ca]);
    if (colab.filial_id) {
      const s = saldo.get(chaveEstoque(colab.filial_id, i.id, l.tamanho)) ?? 0;
      if (s < l.quantidade) a.push(`Estoque da filial: ${s} — ficará ${s - l.quantidade}`);
    }
    const anterior = uso.get(i.id);
    if (anterior && motivo === "troca_prazo" && anterior.troca_prevista && anterior.troca_prevista > data) a.push(`Troca antecipada: previsto para ${fmtData(anterior.troca_prevista)}`);
    if (i.tamanho_tipo !== "unico" && !l.tamanho) a.push("Informe o tamanho");
    return a;
  };

  const salvar = async () => {
    if (!linhas.length) return toast.error("Inclua ao menos um item.");
    const semTam = linhas.find((l) => porId.get(l.item_id)?.tamanho_tipo !== "unico" && !l.tamanho.trim());
    if (semTam) return toast.error(`Informe o tamanho de ${porId.get(semTam.item_id)?.nome}.`);
    setSalvando(true);
    const { error } = await supabase.from("epi_entregas").insert(linhas.map((l) => ({
      colaborador_id: colab.id, item_id: l.item_id, quantidade: l.quantidade, tamanho: l.tamanho.trim(), entregue_em: data, motivo, responsavel_entrega: responsavel.trim() || null,
    })));
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`${linhas.length} item(ns) entregue(s). Baixa feita no estoque — agora gere o link de assinatura.`);
    invalidar();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-6">Registrar entrega de {CATEGORIA_LABEL[categoria]} — {colab.nome}</DialogTitle>
          <DialogDescription>Registre o que foi entregue fisicamente. Depois, envie o link para o colaborador assinar.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>Data da entrega</Label><Input type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value)} /></div>
          <div className="sm:col-span-2"><Label>Responsável pela entrega</Label><Input value={responsavel} onChange={(e) => setResponsavel(e.target.value)} /></div>
          <div>
            <Label>Motivo</Label>
            <Select value={motivo} onValueChange={(v) => setMotivo(v as Motivo)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(MOTIVO_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <Label>Adicionar item</Label>
          <Select value="" onValueChange={adicionar}>
            <SelectTrigger aria-label="Adicionar item"><SelectValue placeholder={itens.length ? "Escolha o item" : "Cadastre itens em Itens e prazos"} /></SelectTrigger>
            <SelectContent>
              {itens.map((i) => (
                <SelectItem key={i.id} value={i.id} disabled={linhas.some((l) => l.item_id === i.id)}>
                  {i.nome}{i.troca_dias ? ` · troca a cada ${i.troca_dias} dias` : ""}{uso.get(i.id) ? ` · em uso desde ${fmtData(uso.get(i.id)!.entregue_em)}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ul className="space-y-2">
          {linhas.map((l, k) => {
            const i = porId.get(l.item_id)!;
            const av = avisos(l, i);
            const tamanhos = TAMANHOS_SUGERIDOS[i.tamanho_tipo];
            return (
              <li key={l.item_id} className="rounded-md border p-2">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-40 flex-1">
                    <p className="text-sm font-medium">{i.nome}</p>
                    <p className="text-xs text-muted-foreground">{i.ca_numero ? `CA ${i.ca_numero} · ` : ""}{i.troca_dias ? `troca prevista ${fmtData(trocaPrevista(data, i.troca_dias))}` : "sem prazo de troca"}</p>
                  </div>
                  <div className="w-20"><Label className="text-xs">Qtd</Label><Input type="number" min={1} max={50} className="h-8" value={l.quantidade} onChange={(e) => mudar(k, { quantidade: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} /></div>
                  {i.tamanho_tipo !== "unico" && (
                    <div className="w-28">
                      <Label className="text-xs">Tamanho</Label>
                      <Select value={l.tamanho} onValueChange={(v) => mudar(k, { tamanho: v })}>
                        <SelectTrigger className="h-8"><SelectValue placeholder="—" /></SelectTrigger>
                        <SelectContent>{tamanhos.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  )}
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setLinhas(linhas.filter((_, j) => j !== k))}><Trash2 className="h-4 w-4" /></Button>
                </div>
                {av.length > 0 && <p className="mt-1 flex items-start gap-1 text-xs text-warning-foreground"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{av.join(" · ")}</p>}
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando || !linhas.length}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Registrar entrega</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Devolucao({ entrega, onClose }: { entrega: EntregaRow; onClose: () => void }) {
  const invalidar = useInvalidarEpi();
  const [data, setData] = useState(hojeIso());
  const [motivo, setMotivo] = useState("Desgaste — descartado");
  const salvar = async () => {
    const { error } = await supabase.from("epi_entregas").update({ devolvido_em: data, devolucao_motivo: motivo.trim() || null }).eq("id", entrega.id);
    if (error) return toast.error(error.message);
    toast.success("Devolução registrada.");
    invalidar();
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Devolução — {entrega.item_nome}</DialogTitle>
          <DialogDescription>Entregue em {fmtData(entrega.entregue_em)}. A peça devolvida não volta ao estoque (EPI usado é descartado).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div><Label>Data da devolução</Label><Input type="date" value={data} min={entrega.entregue_em} onChange={(e) => setData(e.target.value)} /></div>
          <div><Label>Motivo / destino</Label><Input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Registrar devolução</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LinkFicha({ colabId, categoria, children }: { colabId: string; categoria: Categoria; children: React.ReactNode }) {
  return <Link to={categoria === "epi" ? "/epi/fichas" : "/epi/uniformes"} search={{ colab: colabId }} className="text-primary hover:underline">{children}</Link>;
}
