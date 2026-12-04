import { produtoPadrao } from "@/lib/produto-padrao";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { usePermissoes } from "@/hooks/use-permissoes";
import { PODE_SGG } from "@/components/sgg/shared";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { buscarTodas } from "@/lib/buscar-todas";
import { TravaFluxo, respostaImportacao, rejeicaoConfirmada, LIMITE_ITENS } from "./fatura-posto-fluxo";
import { criteriosFatura } from "@/lib/fatura-posto-criterios";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { confirmar as pedirConfirmacao } from "@/components/Confirmar";
import { baixarComprovante, type FaturaRef } from "@/lib/comprovante-validacao";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFiliais, useFilial } from "@/hooks/use-filial";
import { readBmFile } from "@/lib/bm-file-reader";
import { lerFaturaPostoCascao, type FaturaPostoCascao } from "@/lib/fatura-posto-cascao";
import { lerFaturaPosto } from "@/lib/fatura-posto.functions";
import { autoCorrigirPlacasAgora } from "@/lib/placa-autocorrecao.functions";
import { placaCorrigida } from "@/lib/placa";
import {
  conciliarFatura, ehCombustivel, faltaParaBater, kmParaLancar, lerExtratoTexto, normPlaca, resumoConciliacao, soNoSistema,
  type Existente, type Extrato, type ItemConciliado, type SituacaoFatura,
} from "@/lib/fatura-posto";
import { invalidarVeiculos, kmMaximoPorVeiculo, subirKmVeiculo } from "@/lib/veiculos-cache";
import { NotaFiscalBadge, NotaFiscalDialog } from "@/components/abastecimento/NotaFiscalFatura";

export type PostoRef = { id: string; nome: string; tipo: string; filial_id: string | null; cnpj: string | null; combustivel: string; preco_litro: number | null };
type VeiculoRef = { id: string; placa: string; filial_id: string | null };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (n: number, d = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
const fd = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const dig = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const addDia = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

export const SITUACAO: Record<SituacaoFatura, { label: string; v: "outline" | "secondary" | "destructive" | "default" }> = {
  confere: { label: "Confere", v: "outline" },
  divergente: { label: "Divergente", v: "destructive" },
  novo: { label: "Falta no sistema", v: "default" },
  sem_veiculo: { label: "Placa fora da frota", v: "secondary" },
  incompleta: { label: "Incompleta", v: "secondary" },
  duplicada_fatura: { label: "Repetida na fatura", v: "secondary" },
};

async function carregarExistentes(min: string, max: string) {
  const out: Existente[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("frota_abastecimentos")
      .select("id,placa,data,litros,valor_total,km,combustivel,nf_numero,posto,posto_id,origem")
      .gte("data", addDia(min, -1)).lte("data", addDia(max, 1)).order("id").range(from, from + 999);
    if (error) throw new Error(`Não foi possível ler os lançamentos existentes: ${error.message}`);
    out.push(...(data ?? []).map((x) => ({ ...x, litros: Number(x.litros), valor_total: Number(x.valor_total) })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function invalidarFatura(qc: ReturnType<typeof useQueryClient>) {
  await Promise.allSettled([
    "frota-abastecimentos", "abast-alertas", "faturas-posto", "faturas-posto-resumo",
    "frota-posto-medicao", "visao-geral-sistema", "telemetria", "aprovacao-posto",
    "historico-correcao-placas", "abast-sem-veiculo", "sugestoes-produto", "minhas-tarefas",
  ].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

const moda = <T,>(arr: T[]) => {
  const m = new Map<T, number>();
  for (const x of arr) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** Importa a fatura/extrato do posto (PDF, Excel ou CSV): compara com os lançamentos, lança só o que falta,
 *  abre alertas das divergências e atualiza o hodômetro. Nada é gravado antes da confirmação. */
export function ImportarFaturaPosto({ postos, veiculos, postoFixo, onTotais, rotulo = "Importar fatura/extrato do posto" }: {
  postos: PostoRef[]; veiculos: VeiculoRef[]; postoFixo?: PostoRef;
  onTotais?: (t: { litros: number | null; valor: number | null; nf: string | null }) => void; rotulo?: string;
}) {
  const qc = useQueryClient();
  const { ready, pode } = usePermissoes();
  const { rolesLoading, isAnyRole } = useAuth();
  const autorizado = ready && !rolesLoading && pode("abastecimento", "editar") && isAnyRole([...PODE_SGG]);
  const acesso = useRef(autorizado); acesso.current = autorizado;
  const { user } = useAuth();
  const fluxo = useRef(new TravaFluxo());
  useEffect(() => () => { fluxo.current.cancelar(); }, []);
  const [erroEtapa, setErroEtapa] = useState<string | null>(null);
  const [resultado, setResultado] = useState<"pendente" | "incerto" | "confirmado">("pendente");
  const resultadoAtual = useRef(resultado);
  const ler = useServerFn(lerFaturaPosto);
  const autoCorrigir = useServerFn(autoCorrigirPlacasAgora);
  const filiais = useFiliais();
  const { ativa, permitidas } = useFilial();
  const [aberto, setAberto] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [arquivo, setArquivo] = useState("");
  const [leitura, setLeitura] = useState<"automatica" | "ia">("automatica");
  const [ext, setExt] = useState<Extrato | null>(null);
  const [cascao, setCascao] = useState<FaturaPostoCascao | null>(null);
  const [existentes, setExistentes] = useState<Existente[]>([]);
  const [postoId, setPostoId] = useState("");
  const [filtro, setFiltro] = useState<SituacaoFatura | "todas" | "so_sistema">("todas");
  const [lancarNovos, setLancarNovos] = useState(true);
  const [criarAlertas, setCriarAlertas] = useState(true);
  const contexto = `${user?.id ?? "anon"}:${ativa?.id ?? "todas"}:${permitidas.map((f) => f.id).join(",")}:${autorizado}`;
  const contextoAtual = useRef(contexto); contextoAtual.current = contexto;
  const contextoPrevia = useRef<string | null>(null);
  useEffect(() => {
    if (!salvando) {
      fluxo.current.cancelar(); setLendo(false); setExt(null); setCascao(null); setExistentes([]);
    }
  }, [contexto]); // Uma prévia de outra filial/permissão não pode ser reaproveitada.


  const posto = postos.find((p) => p.id === postoId) ?? null;
  const itens = useMemo(() => (ext ? conciliarFatura(ext, veiculos, existentes, posto?.nome, postoId) : []), [ext, veiculos, existentes, posto?.nome, postoId]);
  const resumo = useMemo(() => resumoConciliacao(itens, ext?.total_valor ?? null), [itens, ext]);
  const falta = useMemo(() => faltaParaBater(itens, ext?.total_valor ?? null), [itens, ext]);
  const soSistema = useMemo(() => (ext ? soNoSistema(itens, existentes, { ...ext, posto_id: postoId || null }) : []), [ext, itens, existentes, postoId]);
  const filialFatura = posto?.filial_id ?? moda(itens.map((i) => i.filial_id).filter(Boolean) as string[]) ?? ativa?.id ?? permitidas[0]?.id ?? null;

  const [confirmaCriterios, setConfirmaCriterios] = useState(false);
  const criterios = useMemo(() => (ext ? criteriosFatura({
    ext, arquivo, posto, hoje: new Date().toISOString().slice(0, 10),
    historico: existentes.filter((e) => (postoId && e.posto_id === postoId) || (!!posto && e.posto === posto.nome)),
  }) : []), [ext, arquivo, posto, existentes, postoId]);

  useEffect(() => { setConfirmaCriterios(false); }, [posto, postoId]);

  const limpar = () => { setCascao(null); setErroEtapa(null); resultadoAtual.current = "pendente"; setResultado("pendente"); setConfirmaCriterios(false); setExt(null); setExistentes([]); setArquivo(""); setPostoId(""); setFiltro("todas"); };

  const lerArquivo = async (file?: File) => {
    if (!file || !acesso.current || fluxo.current.ocupado || resultadoAtual.current !== "pendente") return;
    if (!filiais.isSuccess || filiais.isFetching || filiais.isError) { setErroEtapa("Filiais: aguarde o carregamento sem erros antes de ler o arquivo."); return; }
    const token = fluxo.current.iniciar();
    if (token == null) return;
    const contextoLeitura = contextoAtual.current;
    const vigente = () => fluxo.current.atual(token) && acesso.current && contextoAtual.current === contextoLeitura;
    let etapa = "Leitura do arquivo";
    setLendo(true); limpar(); setArquivo(file.name);
    try {
      const c = await readBmFile(file, { completo: true });
      if (!vigente()) return;
      etapa = "Extração das linhas";
      // Modelo conhecido é verificado antes da IA: códigos sem legenda não podem virar combustível.
      const modeloCascao = c.text ? lerFaturaPostoCascao(c.text) : null;
      if (modeloCascao) { setCascao(modeloCascao); setLeitura("automatica"); return; }
      if (c.text && /IMPRESS[ÃA]O DE FATURAS [ÀA] RECEBER\s*\(PRAZO\)/i.test(c.text)) {
        throw new Error("Relatório de cobrança reconhecido, mas a tabela completa não foi validada. Envie o detalhamento por produto; a leitura automática não pode presumir códigos ou aceitar linhas parciais.");
      }
      const proprios = (filiais.data ?? []).map((f) => f.cnpj ?? "").filter(Boolean);
      let e = c.text && !c.exigeLeituraVisual ? lerExtratoTexto(c.text, proprios) : null;
      let modo: "automatica" | "ia" = "automatica";
      if (!e) {
        modo = "ia";
        const r = await ler({ data: { fileName: file.name, text: c.text, images: c.images } });
        e = { ...r, linhas: r.linhas.map((l) => ({ ...l, placa: l.placa ? normPlaca(l.placa) : null })) };
      }
      if (!vigente()) return;
      // Placas que o sistema já aprendeu a corrigir (digitação do posto/planilha).
      etapa = "Correções de placas";
      const corr = await buscarTodas((de, ate) => supabase.from("frota_placa_correcoes").select("placa_origem,placa_correta").eq("rejeitada", false).order("id").range(de, ate));
      const mapa = new Map((corr ?? []).map((c) => [c.placa_origem, c.placa_correta]));
      let corrigidas = 0;
      e = { ...e, linhas: e.linhas.map((l) => {
        if (!l.placa) return l;
        const c = placaCorrigida(l.placa, mapa);
        if (c !== normPlaca(l.placa)) corrigidas++;
        return { ...l, placa: c };
      }) };
      if (!vigente()) return;
      if (corrigidas) toast.info(`${corrigidas} placa(s) da fatura corrigida(s) com o que o sistema já aprendeu.`);
      const datas = e.linhas.map((l) => l.data).filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
      if (!datas.length) throw new Error("Não encontrei abastecimentos com data nesse arquivo.");
      etapa = "Lançamentos existentes";
      const inicio = e.periodo_inicio && e.periodo_inicio < datas[0] ? e.periodo_inicio : datas[0];
      const fim = e.periodo_fim && e.periodo_fim > datas[datas.length - 1] ? e.periodo_fim : datas[datas.length - 1];
      const carregados = await carregarExistentes(inicio, fim);
      if (!vigente()) return;
      setExistentes(carregados);
      contextoPrevia.current = contextoLeitura;
      setLeitura(modo); setExt(e);
      const porCnpj = postos.find((p) => p.cnpj && e!.emitente_cnpj && dig(p.cnpj) === dig(e!.emitente_cnpj));
      setPostoId(postoFixo?.id ?? porCnpj?.id ?? "");
    } catch (err) {
      if (vigente()) setErroEtapa(`${etapa}: ${err instanceof Error ? err.message : "Não foi possível concluir esta etapa."}`);
    } finally { if (fluxo.current.atual(token)) { fluxo.current.finalizar(token); setLendo(false); } }
  };

  const confirmar = async () => {
    if (cascao) { setErroEtapa("Este relatório agrega códigos sem descrição. Envie o detalhamento por produto antes de importar abastecimentos."); return; }
    if (!ext || !acesso.current || fluxo.current.ocupado || resultadoAtual.current !== "pendente") return;
    if (contextoPrevia.current !== contextoAtual.current) { setExt(null); setErroEtapa("A filial ou permissão mudou. Leia o arquivo novamente antes de confirmar."); return; }
    if (!itens.length || itens.length > LIMITE_ITENS) { setErroEtapa(`Importação: a RPC aceita de 1 a ${LIMITE_ITENS} linhas por fatura. Nenhuma gravação foi enviada.`); return; }
    if (criterios.length && !confirmaCriterios) { setErroEtapa("Validação cruzada: confirme as divergências antes de importar."); return; }
    if (!filialFatura) { setErroEtapa("Filial: não consegui definir a filial da fatura. Escolha o posto ou a filial no topo da tela."); return; }
    const token = fluxo.current.iniciar();
    if (token == null) return;
    let enviado = false;
    let commit = false;
    setErroEtapa(null); setSalvando(true);
    try {
      const pItens = itens.map((i) => ({
        linha: i.linha, data: i.data, placa: i.placa, placa_frota: i.placa_frota, veiculo_id: i.veiculo_id, motorista: i.motorista,
        cupom: i.cupom, produto: i.produto, categoria: i.categoria, litros: i.litros, preco_unitario: i.preco_unitario,
        valor: i.valor ?? (i.litros != null && i.preco_unitario != null ? Math.round(i.litros * i.preco_unitario * 100) / 100 : null),
        km: i.km, km_lancar: kmParaLancar(i), situacao: i.situacao, abastecimento_id: i.abastecimento_id, diferencas: i.diferencas,
        origem_id: i.origem_id, filial_id: i.filial_id ?? filialFatura, lancar: lancarNovos,
      }));
      enviado = true;
      const { data, error } = await supabase.rpc("importar_fatura_posto", {
        p_fatura: {
          posto_id: postoId || null, posto_nome: posto?.nome ?? ext.emitente_nome ?? "Posto externo", filial_id: filialFatura,
          emitente_nome: ext.emitente_nome, emitente_cnpj: ext.emitente_cnpj, nota_fiscal: ext.nota_fiscal,
          periodo_inicio: ext.periodo_inicio, periodo_fim: ext.periodo_fim, arquivo_nome: arquivo, leitura,
          total_valor: ext.total_valor, soma_linhas: resumo.soma, litros_combustivel: resumo.litrosComb,
          qtd_linhas: resumo.linhas, qtd_confere: resumo.confere, qtd_divergente: resumo.divergente, qtd_novos: lancarNovos ? resumo.novo : 0,
          qtd_ignorados: resumo.sem_veiculo + resumo.incompleta + resumo.duplicada_fatura, criar_alertas: criarAlertas,
        },
        p_itens: pItens,
      });
      if (error) { if (rejeicaoConfirmada(error)) enviado = false; throw new Error(error.message); }
      const r = respostaImportacao(data);
      if (r.inseridos > itens.length) throw new Error("Contagem de importação incompatível com a fatura.");
      commit = true; resultadoAtual.current = "confirmado"; setResultado("confirmado");
      // Hodômetro só sobe: maior km de combustível por veículo na fatura.
      let falhasKm = 0;
      const kms = kmMaximoPorVeiculo(itens.filter((i) => ehCombustivel(i.categoria) && (i.situacao === "confere" || i.situacao === "divergente" || (i.situacao === "novo" && lancarNovos))));
      for (const [id, km] of kms) if (await subirKmVeiculo(id, km, "fatura_posto")) falhasKm++;
      window.__lovableEvents?.track?.("project.fatura_posto_divergencias", { linhas: itens.length, divergentes: resumo.divergente, alertas: r.alertas });
      toast.success(`Fatura importada: ${resumo.confere} conferem, ${r.inseridos} lançamento(s) novo(s), ${r.alertas} alerta(s) aberto(s).`);
      if (falhasKm) throw new Error(`Hodômetro não atualizado em ${falhasKm} veículo(s).`);
      if (resumo.sem_veiculo) {
        try {
          const ac = await autoCorrigir();
          if (ac.corrigidas.length) toast.success(`Placas corrigidas automaticamente: ${ac.corrigidas.map((c) => `${c.origem} → ${c.correta}`).join(", ")}.`);
        } catch { throw new Error("A etapa de correção automática de placas não foi concluída."); }
      }
      onTotais?.({ litros: Math.round(resumo.litrosComb * 100) / 100, valor: ext.total_valor ?? resumo.soma, nf: ext.nota_fiscal });
      setErroEtapa("Importação confirmada. Confira o histórico antes de qualquer nova importação.");
    } catch (err) {
      const detalhe = err instanceof Error ? err.message : "Não foi possível concluir a etapa.";
      if (commit) {
        setErroEtapa(`Fatura já importada; falha pós-gravação: ${detalhe} Não importe novamente.`);
      } else if (enviado) {
        resultadoAtual.current = "incerto"; setResultado("incerto");
        setErroEtapa(`Resultado da importação incerto: ${detalhe} Não reenvie. Confira o histórico e os lançamentos ou peça verificação ao administrador antes de iniciar outra importação.`);
      } else setErroEtapa(`Importação não concluída: ${detalhe}`);
    } finally {
      if (enviado || commit) { await invalidarFatura(qc); invalidarVeiculos(qc); }
      fluxo.current.finalizar(token); setSalvando(false);
    }
  };

  const visiveis: ItemConciliado[] = filtro === "so_sistema" ? [] : itens.filter((i) => filtro === "todas" || i.situacao === filtro);
  const pagItens = usePaginacao(visiveis);
  const pagSistema = usePaginacao(soSistema);
  const pagCascao = usePaginacao(cascao?.documentos ?? []);
  const chips: { k: SituacaoFatura | "todas" | "so_sistema"; label: string; n: number }[] = [
    { k: "todas", label: "Todas", n: resumo.linhas },
    { k: "confere", label: "Conferem", n: resumo.confere },
    { k: "divergente", label: "Divergentes", n: resumo.divergente },
    { k: "novo", label: "Faltam no sistema", n: resumo.novo },
    { k: "sem_veiculo", label: "Fora da frota", n: resumo.sem_veiculo },
    { k: "incompleta", label: "Incompletas", n: resumo.incompleta },
    { k: "duplicada_fatura", label: "Repetidas", n: resumo.duplicada_fatura },
    { k: "so_sistema", label: "Só no sistema", n: soSistema.length },
  ];

  return (
    <>
      <Button size="sm" variant="outline" disabled={!autorizado} onClick={() => { if (acesso.current) setAberto(true); }}><FileUp className="mr-1 h-4 w-4" />{rotulo}</Button>
      <Dialog open={aberto} onOpenChange={(o) => { if (fluxo.current.ocupado) return; setAberto(o); if (!o && resultadoAtual.current !== "incerto") limpar(); }}>
        <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-6xl">
          <DialogHeader><DialogTitle>Fatura ou extrato do posto{postoFixo ? ` — ${postoFixo.nome}` : ""}</DialogTitle></DialogHeader>
          {!autorizado && <p role="alert">Permissão de edição de abastecimento indisponível.</p>}
          {filiais.isError && <QueryErrorCard title="Falha ao carregar filiais" error={filiais.error} onRetry={() => { void filiais.refetch(); }} />}
          {filiais.isPending && <p>Carregando filiais…</p>}
          {erroEtapa && <p role="alert" className="rounded border p-3 text-sm">{erroEtapa}</p>}
          {cascao && <div className="space-y-3 text-sm">
            <Card className="space-y-1 p-3">
              <div className="font-semibold">Relatório de cobrança do Posto Cascão — leitura conferida</div>
              <p>Fatura comercial {cascao.metadados.fatura_numero} · emissão {fd(cascao.metadados.fatura_emissao)} · vencimento {fd(cascao.metadados.fatura_vencimento)}. Não é número de nota fiscal.</p>
              <p>{cascao.metadados.quantidade_documentos} documentos · total {brl(cascao.metadados.total_valor)} · quantidade reportada {num(cascao.metadados.quantidade_reportada, 3)}.</p>
              <p>Movimentos de {fd(cascao.metadados.movimentos_inicio)} a {fd(cascao.metadados.movimentos_fim)}. O arquivo não declara o período de fechamento.</p>
            </Card>
            <div role="alert" className="space-y-2 rounded border border-destructive/40 p-3">
              <p className="font-semibold">Conferência disponível; importação de abastecimentos bloqueada</p>
              {cascao.warnings.map((w, index) => <p key={`${w.codigo}-${index}`}>{w.mensagem}</p>)}
              <p>Solicite ao posto o detalhamento por produto, com descrição, quantidade e valor de cada item, especialmente dos documentos com mais de um código. Nada deste relatório foi gravado ou alterado.</p>
            </div>
            <div className="max-h-painel overflow-auto rounded border"><Table>
              <TableHeader><TableRow><TableHead>Documento</TableHead><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Km original</TableHead><TableHead>Códigos originais</TableHead><TableHead>Quantidade</TableHead><TableHead>Preço unitário</TableHead><TableHead>Valor</TableHead></TableRow></TableHeader>
              <TableBody>{pagCascao.itens.map((d) => <TableRow key={d.documento}>
                <TableCell>{d.documento}</TableCell><TableCell>{fd(d.emissao)}</TableCell><TableCell>{d.placa}</TableCell><TableCell>{num(d.km)}</TableCell><TableCell>{d.itens}</TableCell><TableCell>{num(d.quantidade, 3)}</TableCell><TableCell>{d.preco_unitario == null ? "Não informado" : num(d.preco_unitario, 3)}</TableCell><TableCell>{brl(d.valor)}</TableCell>
              </TableRow>)}</TableBody>
            </Table></div><Paginacao {...pagCascao} />
          </div>}
          {!ext && !cascao && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Envie o PDF ou a planilha que o posto mandou. O sistema compara cada abastecimento com o que já está lançado, mostra o que confere, o que está diferente e o que falta. Nada é gravado antes de você confirmar.</p>
              <Input type="file" accept=".pdf,.xlsx,.xlsm,.csv,image/*" disabled={lendo || !autorizado || !filiais.isSuccess || filiais.isFetching || filiais.isError} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void lerArquivo(file); }} />
              {lendo && <p className="text-sm text-muted-foreground">Lendo {arquivo}… arquivos escaneados podem levar até um minuto.</p>}
            </div>
          )}
          {ext && (
            <div className="space-y-3">
              <div className="grid gap-2 text-sm md:grid-cols-3">
                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">Posto (emitente)</div>
                  <div className="font-semibold">{ext.emitente_nome ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">CNPJ {ext.emitente_cnpj ?? "—"} · {fd(ext.periodo_inicio)} a {fd(ext.periodo_fim)}{leitura === "ia" ? " · lido por IA" : ""}</div>
                </Card>
                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">Total do extrato × soma das linhas</div>
                  <div className="font-semibold">{ext.total_valor != null ? brl(ext.total_valor) : "—"} × {brl(resumo.soma)}</div>
                  {resumo.totalConfere == null ? <span className="text-xs text-muted-foreground">O arquivo não informa o total.</span>
                    : resumo.totalConfere ? <Badge variant="outline">Soma confere</Badge>
                    : <Badge variant="destructive">Diferença de {brl(resumo.soma - (ext.total_valor ?? 0))} — confira se faltou alguma linha</Badge>}
                  <div className="text-xs text-muted-foreground">{num(resumo.litrosComb, 1)} L de combustível</div>
                </Card>
                <Card className="space-y-1 p-3">
                  <Label className="text-xs text-muted-foreground">Posto no sistema</Label>
                  {postoFixo ? <div className="font-semibold">{postoFixo.nome}</div> : (
                    <Select value={postoId || "nenhum"} disabled={salvando || resultado !== "pendente"} onValueChange={(v) => { if (fluxo.current.ocupado || resultadoAtual.current !== "pendente") return; setConfirmaCriterios(false); setPostoId(v === "nenhum" ? "" : v); }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="nenhum">Não cadastrado</SelectItem>
                        {postos.filter((p) => p.tipo === "externo").map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  {!postoId && <p className="text-xs text-muted-foreground">A fatura será registrada sem vínculo com posto cadastrado. Cadastre o posto na tela própria, fora desta prévia.</p>}
                </Card>
              </div>

              {falta.diferenca != null && Math.abs(falta.diferenca) > 0.05 && (
                <div className="space-y-1 rounded border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  <div className="font-semibold">O que falta para bater o valor</div>
                  <p className="text-xs">Total do extrato {brl(falta.total ?? 0)} − soma das linhas lidas {brl(falta.soma)} = <b>{brl(falta.diferenca)}</b> {falta.diferenca > 0 ? "a menos nas linhas (alguma linha não foi lida ou veio sem valor)" : "a mais nas linhas (linha repetida ou valor lido errado)"}.</p>
                  {falta.semValor.length > 0 && <p className="text-xs">Linhas sem valor: {falta.semValor.join(", ")}.</p>}
                  <Table>
                    <TableHeader><TableRow><TableHead>Produto</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Linhas</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
                    <TableBody>{falta.grupos.map((g) => (
                      <TableRow key={g.categoria + g.situacao}><TableCell className="text-xs">{g.categoria}</TableCell><TableCell className="text-xs">{SITUACAO[g.situacao].label}</TableCell><TableCell className="text-right text-xs">{g.linhas}</TableCell><TableCell className="text-right text-xs">{num(g.litros, 2)}</TableCell><TableCell className="text-right text-xs">{brl(g.valor)}</TableCell></TableRow>
                    ))}</TableBody>
                  </Table>
                </div>
              )}
              {ativa && resumo.sem_veiculo > resumo.linhas / 2 && (
                <p className="rounded border border-destructive/40 bg-destructive/5 p-2 text-sm">
                  Você está vendo só a filial <b>{ativa.nome}</b>. Placas e lançamentos de outras filiais aparecem como “fora da frota”. Escolha <b>Todas</b> (ou a filial do posto) no seletor do topo e envie o arquivo de novo.
                </p>
              )}
              <div className="flex flex-wrap gap-1">
                {chips.map((c) => (
                  <Button key={c.k} size="sm" variant={filtro === c.k ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setFiltro(c.k)} disabled={!c.n && c.k !== "todas"}>
                    {c.label} ({c.n})
                  </Button>
                ))}
              </div>

              <div className="max-h-painel overflow-auto rounded border">
                {filtro === "so_sistema" ? (
                  <Table>
                    <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Combustível</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Posto</TableHead></TableRow></TableHeader>
                    <TableBody>{pagSistema.itens.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-xs">{fd(e.data)}</TableCell><TableCell className="text-xs font-semibold">{e.placa}</TableCell><TableCell className="text-xs">{produtoPadrao(e.combustivel) ?? "—"}</TableCell>
                        <TableCell className="text-right text-xs">{num(e.litros, 2)}</TableCell><TableCell className="text-right text-xs">{brl(e.valor_total)}</TableCell>
                        <TableCell className="text-right text-xs">{e.km == null ? "—" : num(e.km)}</TableCell><TableCell className="text-xs">{e.posto ?? "—"}</TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                ) : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Cupom</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Motorista</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
                    <TableBody>{pagItens.itens.map((i) => (
                      <TableRow key={i.linha} className={i.situacao === "divergente" ? "bg-destructive/5" : ""}>
                        <TableCell className="text-xs">{fd(i.data)}</TableCell>
                        <TableCell className="text-xs font-semibold">{i.placa ?? "—"}</TableCell>
                        <TableCell className="text-xs">{i.cupom ?? "—"}</TableCell>
                        <TableCell className="text-xs" title={i.produto ?? ""}>{produtoPadrao(i.produto) ?? i.categoria}{i.produto && produtoPadrao(i.produto) !== i.produto ? <div className="text-[10px] text-muted-foreground">{i.produto}</div> : null}</TableCell>
                        <TableCell className="text-right text-xs">{i.litros != null ? num(i.litros, 2) : "—"}</TableCell>
                        <TableCell className="text-right text-xs">{i.valor != null ? brl(i.valor) : "—"}</TableCell>
                        <TableCell className="text-right text-xs">{i.km != null ? num(i.km) : "—"}</TableCell>
                        <TableCell className="text-xs">{i.motorista ?? ""}</TableCell>
                        <TableCell className="min-w-48">
                          <Badge variant={SITUACAO[i.situacao].v}>{SITUACAO[i.situacao].label}</Badge>
                          {i.diferencas.map((d, k) => <div key={k} className="mt-1 text-xs text-destructive">{d.motivo.split(": ").slice(1).join(": ")}</div>)}
                          {i.situacao === "divergente" && <p className="text-xs text-muted-foreground">Validação pela fatura disponível no histórico após importar.</p>}
                        </TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </div>

              <Paginacao {...(filtro === "so_sistema" ? pagSistema : pagItens)} />
              {itens.length > LIMITE_ITENS && <p role="alert">Limite SQL: {LIMITE_ITENS} linhas por fatura. Este arquivo tem {itens.length} e não pode ser persistido.</p>}
              <div className={`space-y-1 rounded border p-3 text-sm ${criterios.length ? "border-warning" : ""}`}>
                <div className="font-semibold">Validação cruzada: posto/contrato, valores, período, nome do arquivo e padrão histórico</div>
                {criterios.length === 0 ? <p className="text-xs text-muted-foreground">Todos os critérios conferem.</p> : (<>
                  <ul className="list-disc pl-5 text-xs">{criterios.map((c, i) => <li key={i}>{c.motivo}</li>)}</ul>
                  <label className="flex items-center gap-2 font-medium"><input type="checkbox" disabled={salvando || resultado !== "pendente" || !autorizado} checked={confirmaCriterios} onChange={(e) => setConfirmaCriterios(e.target.checked)} />Conferi as divergências acima e confirmo a importação</label>
                </>)}
              </div>

              <div className="space-y-1 rounded border p-3 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={lancarNovos} onChange={(e) => setLancarNovos(e.target.checked)} disabled={!resumo.novo || salvando || resultado !== "pendente" || !autorizado} />Lançar os {resumo.novo} abastecimento(s) que faltam no sistema</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={criarAlertas} onChange={(e) => setCriarAlertas(e.target.checked)} disabled={!resumo.divergente || salvando || resultado !== "pendente" || !autorizado} />Abrir alerta para as {resumo.divergente} divergência(s) (aba Alertas)</label>
                <p className="text-xs text-muted-foreground">Lançamentos que já existem não são alterados. O hodômetro dos veículos sobe para o maior km da fatura (nunca diminui). ARLA e aditivos entram no custo, mas não na média km/l. Placas fora da frota e linhas incompletas ficam só registradas na conferência.</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { if (fluxo.current.ocupado) return; setAberto(false); if (resultadoAtual.current !== "incerto") limpar(); }} disabled={lendo || salvando}>{resultado === "incerto" ? "Fechar e consultar histórico" : resultado === "confirmado" ? "Fechar" : "Cancelar"}</Button>
            {(ext || cascao) && <Button variant="ghost" onClick={() => { if (!fluxo.current.ocupado && resultadoAtual.current === "pendente") limpar(); }} disabled={salvando || resultado !== "pendente"}>Trocar arquivo</Button>}
            <Button onClick={confirmar} disabled={!autorizado || !ext || salvando || lendo || resultado !== "pendente" || itens.length > LIMITE_ITENS || (criterios.length > 0 && !confirmaCriterios)}>{salvando ? "Gravando…" : "Confirmar importação"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Histórico das faturas importadas, com as linhas de cada conferência. */
export function FaturasImportadas() {
  const { ready, pode } = usePermissoes();
  const { rolesLoading, isAnyRole } = useAuth();
  const autorizado = ready && !rolesLoading && pode("abastecimento", "editar") && isAnyRole([...PODE_SGG]);
  const acesso = useRef(autorizado); acesso.current = autorizado;
  const trava = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);
  const [incertos, setIncertos] = useState<Set<string>>(new Set());
  const [ver, setVer] = useState<string | null>(null);
  const [nf, setNf] = useState<string | null>(null);
  const [corrigidos, setCorrigidos] = useState<Set<string>>(new Set());
  const qcF = useQueryClient();
  const considerarSalva = async (i: { id: string; abastecimento_id: string | null; placa: string | null; data: string | null; km: number | null; litros: number | null; valor: number | null; linha: number }, difs: string) => {
    if (!i.abastecimento_id || !acesso.current || trava.current || incertos.has(i.id) || corrigidos.has(i.id)) return;
    trava.current = true; setOcupado(true); setErroValidacao(null);
    let enviado = false;
    let commit = false;
    try {
    if (!(await pedirConfirmacao(`Corrigir o lançamento do sistema (${i.placa ?? ""} · ${fd(i.data)}) com os dados da fatura: ${difs}? Fica só 1 lançamento (o que confere com a fatura do fornecedor); os lançamentos errados ou repetidos desse abastecimento são excluídos. Depois de validado, ninguém pode alterar nem excluir — não dá para desfazer.`))) return;
    if (!acesso.current) return;
    enviado = true;
    const { data: mantidoId, error } = await supabase.rpc("abastecimento_validar_pela_fatura", {
      _id: i.abastecimento_id, _km: i.km != null ? Math.round(Number(i.km)) : null as unknown as number,
      _litros: i.litros != null ? Number(i.litros) : null as unknown as number, _valor: i.valor != null ? Number(i.valor) : null as unknown as number,
      _motivo: `Considerado correto pela fatura do posto ${atual?.nota_fiscal ? `NF ${atual.nota_fiscal} ` : ""}(linha ${i.linha}).`,
    });
    if (error) { if (rejeicaoConfirmada(error)) enviado = false; throw new Error(error.message); }
    if (typeof mantidoId !== "string" || !mantidoId) throw new Error("Resposta inválida da validação.");
    commit = true;
    setCorrigidos((c) => new Set(c).add(i.id));
    toast.success("Validado pela fatura do fornecedor: ficou 1 lançamento correto e travado.", { duration: 15000,
      action: { label: "Baixar comprovante", onClick: () => { comprovante(i, mantidoId ?? undefined); } } });
    invalidarVeiculos(qcF);
    await invalidarFatura(qcF);
    } catch (e) {
      if (enviado && !commit) setIncertos((v) => new Set(v).add(i.id));
      setErroValidacao(`${commit ? "Validação gravada; falha posterior" : enviado ? "Resultado da validação incerto; não repita, verifique o lançamento" : "Falha na validação"}: ${e instanceof Error ? e.message : "Etapa não concluída"}`);
    } finally { if (enviado) { await invalidarFatura(qcF); invalidarVeiculos(qcF); } trava.current = false; setOcupado(false); }
  };
  const comprovante = (i: { linha: number; data: string | null; placa: string | null; cupom?: string | null; categoria?: string | null; litros: number | null; valor: number | null; km: number | null }, mantidoId?: string) => {
    const f = lista.data?.find((x) => x.id === ver);
    if (!f) return;
    const fat: FaturaRef = { emitente_nome: f.emitente_nome, emitente_cnpj: f.emitente_cnpj, nota_fiscal: f.nota_fiscal, periodo_inicio: f.periodo_inicio, periodo_fim: f.periodo_fim, total_valor: f.total_valor != null ? Number(f.total_valor) : null };
    baixarComprovante(fat, { linha: i.linha, data: i.data, placa: i.placa, cupom: i.cupom ?? null, categoria: i.categoria ?? null, litros: i.litros != null ? Number(i.litros) : null, valor: i.valor != null ? Number(i.valor) : null, km: i.km }, mantidoId)
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  };
  const lista = useQuery({
    queryKey: ["faturas-posto"],
    queryFn: () => buscarTodas((de, ate) => supabase.from("frota_faturas_posto").select("*").order("created_at", { ascending: false }).order("id").range(de, ate)),
  });
  const itens = useQuery({
    queryKey: ["faturas-posto", "itens", ver],
    enabled: !!ver,
    queryFn: () => buscarTodas((de, ate) => supabase.from("frota_fatura_posto_itens").select("*").eq("fatura_id", ver!).order("linha").order("id").range(de, ate)),
  });
  const pagLista = usePaginacao(lista.data ?? []);
  const pagLinhas = usePaginacao(itens.data ?? []);
  if (lista.isPending) return <p>Carregando histórico de faturas…</p>;
  if (lista.isError) return <QueryErrorCard title="Falha ao carregar histórico de faturas" error={lista.error} onRetry={() => { void lista.refetch(); }} />;
  if (!lista.data?.length) return null;
  const atual = lista.data.find((f) => f.id === ver);
  const faturaNf = lista.data.find((f) => f.id === nf);
  return (
    <>
      {faturaNf && <NotaFiscalDialog f={faturaNf} onClose={() => setNf(null)} />}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Importada em</TableHead><TableHead>Posto</TableHead><TableHead>Período</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Conferem</TableHead><TableHead className="text-right">Divergentes</TableHead><TableHead className="text-right">Lançados</TableHead><TableHead className="text-right">Ignorados</TableHead><TableHead>Nota fiscal</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{pagLista.itens.map((f) => (
            <TableRow key={f.id}>
              <TableCell className="text-xs">{new Date(f.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
              <TableCell className="text-xs">{f.emitente_nome ?? f.arquivo_nome}</TableCell>
              <TableCell className="text-xs">{fd(f.periodo_inicio)} a {fd(f.periodo_fim)}</TableCell>
              <TableCell className="text-right text-xs">{f.total_valor != null ? brl(Number(f.total_valor)) : f.soma_linhas != null ? brl(Number(f.soma_linhas)) : "—"}</TableCell>
              <TableCell className="text-right text-xs">{f.qtd_confere}</TableCell>
              <TableCell className={`text-right text-xs ${f.qtd_divergente ? "font-semibold text-destructive" : ""}`}>{f.qtd_divergente}</TableCell>
              <TableCell className="text-right text-xs">{f.qtd_novos}</TableCell>
              <TableCell className="text-right text-xs">{f.qtd_ignorados}</TableCell>
              <TableCell><NotaFiscalBadge f={f} onClick={() => setNf(f.id)} /></TableCell>
              <TableCell><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { if (!trava.current) { setErroValidacao(null); setVer(f.id); } }}>Ver linhas</Button></TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </div>
      <Paginacao {...pagLista} />
      <Dialog open={!!ver} onOpenChange={(o) => { if (!o && !trava.current) setVer(null); }}>
        <PainelLateralContent className="max-h-dialog overflow-y-auto sm:max-w-5xl">
          <DialogHeader><DialogTitle>Conferência — {atual?.emitente_nome ?? atual?.arquivo_nome}</DialogTitle></DialogHeader>
          {erroValidacao && <p role="alert">{erroValidacao}</p>}
          {itens.isPending && <p>Carregando todas as linhas…</p>}
          {itens.isError && <QueryErrorCard title="Falha ao carregar linhas da fatura" error={itens.error} onRetry={() => { void itens.refetch(); }} />}
          {!itens.isPending && !itens.isError && <Table>
            <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Cupom</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
            <TableBody>{pagLinhas.itens.map((i) => {
              const s = SITUACAO[i.situacao as SituacaoFatura] ?? SITUACAO.incompleta;
              const difs = (Array.isArray(i.diferencas) ? i.diferencas : []) as { motivo?: string }[];
              return (
                <TableRow key={i.id}>
                  <TableCell className="text-xs">{fd(i.data)}</TableCell><TableCell className="text-xs font-semibold">{i.placa}</TableCell><TableCell className="text-xs">{i.cupom ?? "—"}</TableCell>
                  <TableCell className="text-xs">{i.categoria}</TableCell><TableCell className="text-right text-xs">{i.litros != null ? num(Number(i.litros), 2) : "—"}</TableCell>
                  <TableCell className="text-right text-xs">{i.valor != null ? brl(Number(i.valor)) : "—"}</TableCell><TableCell className="text-right text-xs">{i.km != null ? num(i.km) : "—"}</TableCell>
                  <TableCell><Badge variant={s.v}>{s.label}</Badge>{difs.map((d, k) => <div key={k} className="mt-1 text-xs text-destructive">{(d.motivo ?? "").split(": ").slice(1).join(": ")}</div>)}
                    {i.situacao === "divergente" && i.abastecimento_id && (corrigidos.has(i.id)
                      ? <div className="mt-1 text-xs text-muted-foreground">Validado pela fatura</div>
                      : <Button size="sm" variant="outline" className="mt-1 h-7 text-xs" disabled={!autorizado || ocupado || incertos.has(i.id)} onClick={() => considerarSalva(i, difs.map((d) => (d.motivo ?? "").split(": ").slice(1).join(": ")).join("; "))}>Validar pela fatura (fornecedor)</Button>)}
                    {i.abastecimento_id && <Button size="sm" variant="ghost" className="mt-1 h-7 text-xs" onClick={() => comprovante(i)}>Comprovante</Button>}</TableCell>
                </TableRow>
              );
            })}</TableBody>
          </Table>}
          <Paginacao {...pagLinhas} />
        </PainelLateralContent>
      </Dialog>
    </>
  );
}
