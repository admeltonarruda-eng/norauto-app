// Orçamentos (3 ou mais), ordem de compra com orçamentos completos ou parciais de um ou mais fornecedores,
import { mascaraCnpj, mascaraTelefone } from "@/lib/mascaras";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
// histórico da cotação e fotos de antes/depois da O.S.
import { CadastroOsDatalist, useCadastrosOs, useAprenderCadastros } from "@/components/manutencao/CadastrosOs";
import { complementosFornecedorOs, preencherFornecedorOs } from "@/lib/os-fornecedor-preencher";
import { chaveNome } from "@/lib/os-cadastros";
import { confirmar } from "@/components/Confirmar";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Camera, CheckCircle2, ChevronDown, ChevronRight, FileText, History, ListChecks, Loader2, Pencil, Plus, RefreshCw, Save, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BotaoIaOs } from "./BotaoIaOs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { readBmFile } from "@/lib/bm-file-reader";
import { orcamentoIncompleto } from "@/lib/os-conformidade";
import { prepararFoto } from "@/lib/foto-evidencia";
import { lerOrcamentoOs } from "@/lib/orcamento-os.functions";
import {
  MIN_ORCAMENTOS, ajustesLidos, aprovacaoDe, brutoSelecionado, gruposOrdemCompra, menorOrcamento, normalizarItens, pecasSemFoto, resumoSelecao, selecaoAtual,
  situacaoCotacao, sugestaoAjuste, totalItem, validarAjustes, validarSelecao, valoresOrcamento,
  type ItemOrcamento, type OrigemDesconto, type SelecaoOrcamentos, type TipoItemCompra,
} from "@/lib/os-compra";

export const BUCKET_OS = "manut-os-anexos";

export type OrcamentoRow = {
  id: string; os_id: string; fornecedor: string; cnpj: string | null; telefone: string | null; numero: string | null;
  data_orcamento: string | null; validade: string | null; prazo_dias: number | null; condicao_pagamento: string | null;
  valor_pecas: number; valor_servicos: number; valor_total: number; valor_desconto: number; valor_frete: number; desconto_origem: string | null; itens: ItemOrcamento[];
  arquivo_path: string | null; arquivo_nome: string | null; escolhido: boolean; observacao: string | null; created_at: string;
  /** Posições dos itens aprovados (todas = completo, algumas = parcial). */
  itens_aprovados: number[] | null; oc_numero: string | null; oc_desconto: number; oc_frete: number; aprovado_em: string | null;
  garantia_pecas_dias: number | null; garantia_servicos_dias: number | null; garantia_km: number | null; garantia_obs: string | null;
  /** Reaproveitado de outra O.S. (mesmo modelo + plano, até 30 dias). */
  reuso_origem_os?: string | null; reuso_origem_orcamento?: string | null; reuso_origem_numero?: number | null; reuso_base_em?: string | null;
};
export type CompraItemRow = ItemOrcamento & { id: string; os_id: string; orcamento_id: string | null; orcamento_item: number | null; ordem: number; numero_serie?: string | null; lote?: string | null };
export type FotoRow = { id: string; os_id: string; compra_item_id: string | null; momento: "antes" | "depois"; arquivo_path: string; legenda: string | null; created_at: string; reuso_origem_foto?: string | null };
export type HistoricoCompraRow = {
  id: string; orcamento_id: string | null; acao: "incluido" | "excluido" | "aprovado" | "retirado" | "ajuste"; fornecedor: string; aprovacao: "completo" | "parcial" | null;
  itens: ItemOrcamento[]; qtd_itens: number | null; qtd_itens_orcamento: number | null; valor_itens: number | null; desconto: number | null; frete: number | null; total: number | null;
  oc_numero: string | null; justificativa: string | null; arquivo_nome: string | null; usuario_nome: string | null; created_at: string;
};
type OsRef = { id: string; numero: number; fornecedor?: string | null; oc_numero?: string | null; oc_emitida_em?: string | null; orcamento_justificativa?: string | null; oc_desconto?: number | null; oc_frete?: number | null };

const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dataBr = (d: string | null | undefined) => (d ? d.split("-").reverse().join("/") : "—");
const n0 = (v: unknown) => Number(v ?? 0);

/** "Completo" ou "Parcial · 3 de 5 itens" de um orçamento aprovado. */
export function rotuloAprovacao(o: Pick<OrcamentoRow, "itens" | "itens_aprovados">) {
  return aprovacaoDe(o, o.itens_aprovados ?? []) === "completo" ? "Completo" : `Parcial · ${o.itens_aprovados?.length ?? 0} de ${o.itens.length} itens`;
}

export function useAnexosOs(osId: string | null | undefined) {
  const orcamentos = useQuery({
    queryKey: ["manut-os-orc", osId], enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_orcamentos").select("*").eq("os_id", osId!).order("created_at");
      if (error) throw error;
      return (data ?? []).map((o) => ({
        ...o, valor_pecas: n0(o.valor_pecas), valor_servicos: n0(o.valor_servicos), valor_total: n0(o.valor_total), valor_desconto: n0(o.valor_desconto), valor_frete: n0(o.valor_frete),
        oc_desconto: n0(o.oc_desconto), oc_frete: n0(o.oc_frete), itens: (o.itens ?? []) as unknown as ItemOrcamento[],
      })) as OrcamentoRow[];
    },
  });
  const itens = useQuery({
    queryKey: ["manut-os-oc", osId], enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_compra_itens").select("*").eq("os_id", osId!).order("ordem").order("created_at");
      if (error) throw error;
      return (data ?? []).map((i) => ({ ...i, tipo: i.tipo as TipoItemCompra, quantidade: Number(i.quantidade), valor_unitario: Number(i.valor_unitario) })) as CompraItemRow[];
    },
  });
  const fotos = useQuery({
    queryKey: ["manut-os-fotos", osId], enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_fotos").select("*").eq("os_id", osId!).order("created_at");
      if (error) throw error;
      return (data ?? []) as FotoRow[];
    },
  });
  const historico = useQuery({
    queryKey: ["manut-os-hist", osId], enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_compra_historico").select("*").eq("os_id", osId!).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((h) => ({ ...h, itens: (h.itens ?? []) as unknown as ItemOrcamento[],
        valor_itens: h.valor_itens == null ? null : Number(h.valor_itens), desconto: h.desconto == null ? null : Number(h.desconto),
        frete: h.frete == null ? null : Number(h.frete), total: h.total == null ? null : Number(h.total) })) as HistoricoCompraRow[];
    },
  });
  return { orcamentos, itens, fotos, historico };
}

async function abrirArquivo(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET_OS).createSignedUrl(path, 600);
  if (error || !data) return toast.error("Não foi possível abrir o arquivo.");
  window.open(data.signedUrl, "_blank", "noopener");
}

type Rascunho = {
  id?: string; fornecedor: string; cnpj: string; telefone: string; numero: string; data_orcamento: string; validade: string;
  prazo_dias: string; condicao_pagamento: string; valor_pecas: string; valor_servicos: string; valor_total: string;
  valor_desconto: string; valor_frete: string; desconto_origem: OrigemDesconto | null;
  itens: ItemOrcamento[]; arquivo_path: string | null; arquivo_nome: string | null; observacao: string; lidoPorIa?: boolean;
};
const vazio = (): Rascunho => ({ fornecedor: "", cnpj: "", telefone: "", numero: "", data_orcamento: "", validade: "", prazo_dias: "", condicao_pagamento: "", valor_pecas: "", valor_servicos: "", valor_total: "", valor_desconto: "", valor_frete: "", desconto_origem: null, itens: [], arquivo_path: null, arquivo_nome: null, observacao: "" });
const dataOk = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "");
// "1.250,40" (digitado) ou "1250.4" (lido do arquivo).
const nv = (s: string) => { const t = s.trim(); if (!t) return null; const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) ? n : null; };

export function OsCompra({ os, fechada }: { os: OsRef; fechada: boolean }) {
  const qc = useQueryClient();
  const ler = useServerFn(lerOrcamentoOs);
  const { orcamentos, itens, fotos, historico } = useAnexosOs(os.id);
  const orcs = orcamentos.data ?? [];
  const oc = itens.data ?? [];
  const fts = fotos.data ?? [];
  const sit = situacaoCotacao(orcs);
  const menor = menorOrcamento(orcs);
  const aprovados = orcs.filter((o) => o.escolhido);
  const [lendo, setLendo] = useState(false);
  const [rasc, setRasc] = useState<Rascunho | null>(null);
  const [montar, setMontar] = useState<SelecaoOrcamentos | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["manut-os-orc", os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os-oc", os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os-fotos", os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os-hist", os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os"] });
  };

  const anexar = async (file?: File) => {
    if (!file) return;
    setLendo(true);
    const ext = (file.name.split(".").pop() ?? "pdf").toLowerCase();
    const path = `${os.id}/orcamentos/${crypto.randomUUID()}.${ext}`;
    try {
      const up = await supabase.storage.from(BUCKET_OS).upload(path, file, { contentType: file.type || undefined });
      if (up.error) throw new Error(`Não foi possível enviar o arquivo: ${up.error.message}`);
      const base: Rascunho = { ...vazio(), arquivo_path: path, arquivo_nome: file.name };
      try {
        const c = await readBmFile(file);
        const r = await ler({ data: { fileName: file.name, text: c.text, images: c.images } });
        const its = normalizarItens(r.itens.map((i) => ({ ...i, quantidade: i.quantidade ?? 1, valor_unitario: i.valor_unitario ?? 0 })));
        const aj = ajustesLidos(its, r);
        setRasc({
          ...base, lidoPorIa: true, fornecedor: r.fornecedor ?? "", cnpj: r.cnpj ?? "", telefone: r.telefone ?? "", numero: r.numero ?? "",
          data_orcamento: dataOk(r.data_orcamento), validade: dataOk(r.validade), prazo_dias: r.prazo_dias != null ? String(r.prazo_dias) : "",
          condicao_pagamento: r.condicao_pagamento ?? "", valor_pecas: r.valor_pecas != null ? String(r.valor_pecas) : "",
          valor_servicos: r.valor_servicos != null ? String(r.valor_servicos) : "", valor_total: r.valor_total != null ? String(r.valor_total) : "", itens: its,
          valor_desconto: aj.desconto ? String(aj.desconto) : "", valor_frete: aj.frete ? String(aj.frete) : "", desconto_origem: aj.origem,
        });
        const extras = [aj.desconto ? `desconto ${brl(aj.desconto)}` : "", aj.frete ? `frete ${brl(aj.frete)}` : ""].filter(Boolean).join(" e ");
        toast.success(`Orçamento lido: ${its.length} item(ns)${extras ? ` com ${extras}` : ""}. Confira antes de salvar.`);
      } catch (e) {
        toast.warning(e instanceof Error ? e.message : "Não consegui ler o orçamento. Preencha à mão.");
        setRasc(base);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao anexar.");
    } finally {
      setLendo(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const excluirOrc = async (o: OrcamentoRow) => {
    if (o.escolhido) return toast.error("Este orçamento está aprovado na ordem de compra. Retire a aprovação em \"Montar ordem de compra\" antes de excluir.");
    if (!(await confirmar(`Excluir o orçamento de ${o.fornecedor}? A exclusão fica registrada no histórico da cotação.`))) return;
    const { error } = await supabase.from("manut_os_orcamentos").delete().eq("id", o.id);
    if (error) return toast.error(error.message);
    if (o.arquivo_path?.startsWith(`${os.id}/`)) await supabase.storage.from(BUCKET_OS).remove([o.arquivo_path]);
    recarregar();
  };

  const [atualizandoReuso, setAtualizandoReuso] = useState(false);
  // Reuso: retira a aprovação (se houver) e abre o orçamento para atualizar; a OC só volta com nova autorização.
  const atualizarReuso = async (o: OrcamentoRow) => {
    if (o.escolhido) {
      if (!(await confirmar("Retirar a aprovação do orçamento reaproveitado para atualizá-lo? A ordem de compra sai até uma nova autorização (fica registrado no histórico)."))) return;
      setAtualizandoReuso(true);
      const { error } = await supabase.rpc("manut_os_aprovar_orcamentos", { _os: os.id, _selecao: [] as never, _justificativa: "Atualização do orçamento reaproveitado — aguardando nova autorização" });
      setAtualizandoReuso(false);
      if (error) return toast.error(error.message);
      toast.success("Aprovação retirada. Atualize o orçamento e solicite nova autorização.");
      recarregar();
    }
    setRasc({
      id: o.id, fornecedor: o.fornecedor, cnpj: o.cnpj ?? "", telefone: o.telefone ?? "", numero: o.numero ?? "", data_orcamento: o.data_orcamento ?? "", validade: o.validade ?? "",
      prazo_dias: o.prazo_dias != null ? String(o.prazo_dias) : "", condicao_pagamento: o.condicao_pagamento ?? "", valor_pecas: String(o.valor_pecas), valor_servicos: String(o.valor_servicos),
      valor_total: String(o.valor_total), valor_desconto: o.valor_desconto ? String(o.valor_desconto) : "", valor_frete: o.valor_frete ? String(o.valor_frete) : "",
      desconto_origem: (o.desconto_origem as OrigemDesconto | null) ?? null, itens: o.itens, arquivo_path: o.arquivo_path, arquivo_nome: o.arquivo_nome, observacao: o.observacao ?? "",
    });
  };

  return (
    <div className="space-y-4 rounded-md border p-3">
      {/* Orçamentos */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Orçamentos ({sit.qtd})</h3>
            <p className="text-xs text-muted-foreground">
              {aprovados.some((o) => o.reuso_origem_numero != null) ? `Compra aprovada por reuso da O.S. nº ${aprovados.find((o) => o.reuso_origem_numero != null)?.reuso_origem_numero} (mesmo modelo e plano, até 30 dias).`
                : sit.faltam ? `Anexe pelo menos ${MIN_ORCAMENTOS} orçamentos para escolher o fornecedor — faltam ${sit.faltam}.`
                : aprovados.length ? `Compra aprovada com ${aprovados.length} fornecedor${aprovados.length > 1 ? "es" : ""}: ${aprovados.map((o) => `${o.fornecedor} (${rotuloAprovacao(o).toLowerCase()})`).join(" · ")}.`
                : "Cotação completa: use o orçamento inteiro ou só alguns itens de cada fornecedor para montar a ordem de compra."}
            </p>
          </div>
          {!fechada && (
            <div className="flex gap-2 print:hidden">
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.xlsx,.xlsm,.csv,image/*" onChange={(e) => anexar(e.target.files?.[0])} />
              <Button size="sm" variant="outline" onClick={() => setRasc(vazio())}><Plus className="mr-1 h-4 w-4" />Lançar sem arquivo</Button>
              <Button size="sm" disabled={lendo} onClick={() => fileRef.current?.click()}>
                {lendo ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}{lendo ? "Lendo orçamento…" : "Anexar orçamento"}
              </Button>
            </div>
          )}
        </div>
        {orcs.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>Fornecedor</TableHead><TableHead>Nº / data</TableHead><TableHead>Prazo</TableHead><TableHead className="text-right">Peças</TableHead><TableHead className="text-right">Serviços</TableHead><TableHead className="text-right">Desconto</TableHead><TableHead className="text-right">Frete</TableHead><TableHead className="text-right">Total</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {orcs.map((o) => (
                <TableRow key={o.id} className={o.escolhido ? "bg-primary/5" : undefined}>
                  <TableCell className="text-sm"><div className="font-medium">{o.fornecedor}{o.reuso_origem_numero != null && <Badge variant="outline" className="ml-1.5 align-middle text-3xs">Reuso · O.S. nº {o.reuso_origem_numero}</Badge>}</div><div className="text-xs text-muted-foreground">{[o.cnpj, o.telefone].filter(Boolean).join(" · ")}</div>
                    {orcamentoIncompleto(o).length > 0 && <div className="mt-0.5 flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3 w-3" />Falta: {orcamentoIncompleto(o).join(", ")}</div>}</TableCell>
                  <TableCell className="text-xs">{o.numero ?? "—"}<div className="text-muted-foreground">{dataBr(o.data_orcamento)}</div></TableCell>
                  <TableCell className="text-xs">{o.prazo_dias != null ? `${o.prazo_dias} dia(s)` : "—"}</TableCell>
                  <TableCell className="text-right text-sm">{brl(o.valor_pecas)}</TableCell>
                  <TableCell className="text-right text-sm">{brl(o.valor_servicos)}</TableCell>
                  <TableCell className="text-right text-sm text-success">{o.valor_desconto ? `− ${brl(o.valor_desconto)}` : "—"}</TableCell>
                  <TableCell className="text-right text-sm">{o.valor_frete ? brl(o.valor_frete) : "—"}</TableCell>
                  <TableCell className="text-right text-sm font-semibold">{brl(o.valor_total)}
                    {menor?.id === o.id && orcs.length > 1 && <div><Badge variant="secondary" className="text-3xs">Menor valor</Badge></div>}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {o.arquivo_path && <Button size="icon" variant="ghost" title="Ver orçamento original" onClick={() => abrirArquivo(o.arquivo_path!)}><FileText className="h-4 w-4" /></Button>}
                    {o.escolhido ? (
                      <Badge className="ml-1" title={o.oc_numero ? `Ordem de compra ${o.oc_numero}` : undefined}><CheckCircle2 className="mr-1 h-3 w-3" />{o.oc_numero ? `${o.oc_numero} · ` : ""}{rotuloAprovacao(o)}</Badge>
                    ) : !fechada && (
                      <Button size="sm" variant="outline" className="ml-1" disabled={!sit.podeEscolher} title={sit.podeEscolher ? "Usar este orçamento inteiro (dá para desmarcar itens)" : `Mínimo de ${MIN_ORCAMENTOS} orçamentos`}
                        onClick={() => setMontar({ ...selecaoAtual(orcs), [o.id]: o.itens.map((_, i) => i) })}>Escolher</Button>
                    )}
                    {!fechada && <>
                      {o.reuso_origem_numero != null && (
                        <Button size="sm" variant="outline" className="ml-1" disabled={atualizandoReuso} title="Retira a aprovação (se houver), abre o orçamento para atualizar valores/itens e volta a aguardar nova autorização"
                          onClick={() => void atualizarReuso(o)}><RefreshCw className="mr-1 h-4 w-4" />Atualizar e pedir nova autorização</Button>
                      )}
                      <Button size="icon" variant="ghost" disabled={o.escolhido} title={o.escolhido ? "Orçamento aprovado: retire a aprovação para editar" : "Editar"} onClick={() => setRasc({
                        id: o.id, fornecedor: o.fornecedor, cnpj: o.cnpj ?? "", telefone: o.telefone ?? "", numero: o.numero ?? "", data_orcamento: o.data_orcamento ?? "", validade: o.validade ?? "",
                        prazo_dias: o.prazo_dias != null ? String(o.prazo_dias) : "", condicao_pagamento: o.condicao_pagamento ?? "", valor_pecas: String(o.valor_pecas), valor_servicos: String(o.valor_servicos),
                        valor_total: String(o.valor_total), valor_desconto: o.valor_desconto ? String(o.valor_desconto) : "", valor_frete: o.valor_frete ? String(o.valor_frete) : "",
                        desconto_origem: (o.desconto_origem as OrigemDesconto | null) ?? null, itens: o.itens, arquivo_path: o.arquivo_path, arquivo_nome: o.arquivo_nome, observacao: o.observacao ?? "",
                      })}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" title="Excluir" onClick={() => excluirOrc(o)}><Trash2 className="h-4 w-4" /></Button>
                    </>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {!fechada && orcs.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
            {aprovados.some((o) => o.reuso_origem_numero != null)
              ? <span className="text-xs text-muted-foreground">Ordem de compra reaproveitada da O.S. nº {aprovados.find((o) => o.reuso_origem_numero != null)?.reuso_origem_numero} — use "Atualizar e pedir nova autorização" no orçamento para revisar valores ou incluir corretiva.</span>
              : orcs.some((o) => o.reuso_origem_numero != null && !o.escolhido) ? <span className="text-xs text-muted-foreground">Orçamento reaproveitado aguardando conferência e nova autorização — atualize-o se houver mudança.</span>
              : !sit.podeEscolher && <span className="text-xs text-muted-foreground">Mínimo de {MIN_ORCAMENTOS} orçamentos para montar a ordem de compra.</span>}
            {sit.podeEscolher && orcs.some((o) => orcamentoIncompleto(o).length) && <span className="text-xs text-destructive">Complete nº, CNPJ, telefone e data de todos os orçamentos do mapa para aprovar.</span>}
            <Button size="sm" disabled={!sit.podeEscolher} onClick={() => setMontar(selecaoAtual(orcs))}>
              <ListChecks className="mr-1 h-4 w-4" />{aprovados.length ? "Alterar seleção da ordem de compra" : "Montar ordem de compra (completo ou parcial)"}
            </Button>
          </div>
        )}
        {os.orcamento_justificativa && <p className="text-xs"><b>Justificativa da escolha:</b> {os.orcamento_justificativa}</p>}
      </section>

      <OrdemCompra os={os} itens={oc} orcs={orcs} fechada={fechada} onChange={recarregar} />
      <FotosAntesDepois os={os} itens={oc} fotos={fts} fechada={fechada} onChange={recarregar} />
      <HistoricoCompra historico={historico.data ?? []} />

      {rasc && <RascunhoDialog os={os} rasc={rasc} onClose={async (salvo) => {
        if (!salvo && !rasc.id && rasc.arquivo_path) await supabase.storage.from(BUCKET_OS).remove([rasc.arquivo_path]);
        setRasc(null); if (salvo) recarregar();
      }} />}
      {montar && <MontarOcDialog os={os} orcs={orcs} inicial={montar} onClose={(ok) => { setMontar(null); if (ok) recarregar(); }} />}
    </div>
  );
}

function RascunhoDialog({ os, rasc, onClose }: { os: OsRef; rasc: Rascunho; onClose: (salvo: boolean) => void }) {
  const [r, setR] = useState(rasc);
  const cadastros = useCadastrosOs();
  const aprender = useAprenderCadastros();
  const qcFornecedor = useQueryClient();
  const [salvandoFornecedor, setSalvandoFornecedor] = useState(false);
  const salvarFornecedor = async () => {
    if (r.fornecedor.trim().length < 2) return toast.error("Informe o fornecedor.");
    setSalvandoFornecedor(true);
    try {
      const buscar = () => supabase.from("manut_os_cadastros")
        .select("id,ativo,cnpj,contato,pagamento_condicao").eq("tipo", "fornecedor").eq("nome_chave", chaveNome(r.fornecedor)).maybeSingle();
      let registro = await buscar();
      if (registro.error) throw registro.error;
      // Valida antes de criar qualquer cadastro.
      complementosFornecedorOs(r, registro.data ?? { ativo: true, cnpj: null, contato: null, pagamento_condicao: null });
      if (!registro.data) {
        const criado = await supabase.rpc("manut_os_cadastro_aprender", { _itens: [{ tipo: "fornecedor", nome: r.fornecedor.trim(), contato: null }] });
        if (criado.error) throw criado.error;
        registro = await buscar();
        if (registro.error) throw registro.error;
      }
      const cadastro = registro.data;
      if (!cadastro) throw new Error("Não foi possível localizar o cadastro do fornecedor.");
      const dados = complementosFornecedorOs(r, cadastro);
      if (!Object.keys(dados).length) {
        toast.info("Não há novos dados faltantes para salvar no cadastro.");
        return;
      }
      let gravar = supabase.from("manut_os_cadastros").update(dados).eq("id", cadastro.id).eq("ativo", true);
      // Comparação com o valor lido protege também contra atualizações simultâneas.
      for (const campo of ["cnpj", "contato", "pagamento_condicao"] as const) {
        if (dados[campo] === undefined) continue;
        const anterior = cadastro[campo];
        gravar = anterior === null ? gravar.is(campo, null) : gravar.eq(campo, anterior);
      }
      const salvo = await gravar.select("id");
      if (salvo.error) throw salvo.error;
      if (!salvo.data?.length) throw new Error("Cadastro alterado por outra pessoa ou sem permissão; atualize e tente novamente.");
      await Promise.all([
        qcFornecedor.invalidateQueries({ queryKey: ["manut-os-cadastros"] }),
        qcFornecedor.invalidateQueries({ queryKey: ["manut-os-perfil-fornecedor"] }),
      ]);
      toast.success("Dados faltantes salvos no cadastro do fornecedor.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar os dados do fornecedor.");
    } finally {
      setSalvandoFornecedor(false);
    }
  };
  const nomeFornecedor = r.fornecedor.replace(/\s+/g, " ").trim();
  const historicoFornecedor = useQuery({
    queryKey: ["manut-os-fornecedor-historico", nomeFornecedor.toLowerCase()],
    enabled: nomeFornecedor.length >= 2,
    queryFn: async () => {
      const nome = nomeFornecedor.replace(/[\\%_]/g, "\\$&");
      const { data, error } = await supabase.from("manut_os_orcamentos")
        .select("fornecedor,cnpj,telefone,condicao_pagamento")
        .ilike("fornecedor", nome).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!cadastros.data || !historicoFornecedor.data) return;
    setR((atual) => preencherFornecedorOs(atual, cadastros.data ?? [], historicoFornecedor.data ?? []));
  }, [cadastros.data, historicoFornecedor.data, nomeFornecedor]);
  const [salvando, setSalvando] = useState(false);
  const its = normalizarItens(r.itens);
  const vals = valoresOrcamento(its, { pecas: nv(r.valor_pecas), servicos: nv(r.valor_servicos), total: nv(r.valor_total), desconto: nv(r.valor_desconto), frete: nv(r.valor_frete) });
  const sug = its.length ? sugestaoAjuste(vals) : null;
  const aplicar = (campo: "desconto" | "frete", valor: number) => setR(campo === "desconto"
    ? { ...r, valor_desconto: String(valor), desconto_origem: "diferenca" }
    : { ...r, valor_frete: String(valor) });
  const setItem = (i: number, p: Partial<ItemOrcamento>) => setR({ ...r, itens: r.itens.map((x, j) => (j === i ? { ...x, ...p } : x)) });

  const salvar = async () => {
    if (!r.fornecedor.trim()) return toast.error("Informe o fornecedor.");
    if (vals.total <= 0) return toast.error("Informe os itens ou o valor total do orçamento.");
    const errAj = validarAjustes(vals.bruto, nv(r.valor_desconto) ?? 0, nv(r.valor_frete) ?? 0);
    if (errAj) return toast.error(errAj);
    setSalvando(true);
    const linha = {
      os_id: os.id, fornecedor: r.fornecedor.trim(), cnpj: r.cnpj.trim() || null, telefone: r.telefone.trim() || null, numero: r.numero.trim() || null,
      data_orcamento: r.data_orcamento || null, validade: r.validade || null, prazo_dias: r.prazo_dias ? Math.round(Number(r.prazo_dias)) : null,
      condicao_pagamento: r.condicao_pagamento.trim() || null, valor_pecas: vals.pecas, valor_servicos: vals.servicos, valor_total: vals.total,
      valor_desconto: vals.desconto, valor_frete: vals.frete, desconto_origem: vals.desconto > 0 ? r.desconto_origem ?? "manual" : null,
      itens: its as unknown as never, arquivo_path: r.arquivo_path, arquivo_nome: r.arquivo_nome, observacao: r.observacao.trim() || null,
    };
    const { error } = r.id
      ? await supabase.from("manut_os_orcamentos").update(linha).eq("id", r.id)
      : await supabase.from("manut_os_orcamentos").insert(linha);
    setSalvando(false);
    if (error) return toast.error(error.message);
    await aprender([{ tipo: "fornecedor", nome: r.fornecedor, contato: r.telefone }]);
    if (r.id) window.__lovableEvents?.track?.("project.os_orcamento_revisado", { itens: its.length });
    toast.success("Orçamento salvo.");
    onClose(true);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <PainelLateralContent className="max-h-dialog max-w-4xl overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{r.id ? "Editar orçamento" : "Conferir orçamento"}</DialogTitle>
          <DialogDescription>{r.lidoPorIa ? "Valores lidos automaticamente do arquivo — confira cada linha antes de salvar." : r.arquivo_nome ? `Arquivo: ${r.arquivo_nome}` : "Preencha os dados do orçamento."}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="col-span-2"><Label htmlFor="orc-1">Fornecedor</Label><Input id="orc-1" list="orc-fornecedores" value={r.fornecedor} onChange={(e) => setR({ ...r, fornecedor: e.target.value })} /><CadastroOsDatalist id="orc-fornecedores" tipo="fornecedor" /></div>
          <div><Label htmlFor="orc-2">CNPJ</Label><Input id="orc-2" value={r.cnpj} onChange={(e) => setR({ ...r, cnpj: mascaraCnpj(e.target.value) })} /></div>
          <div><Label htmlFor="orc-3">Telefone</Label><Input id="orc-3" value={r.telefone} onChange={(e) => setR({ ...r, telefone: mascaraTelefone(e.target.value) })} /></div>
          <div><Label htmlFor="orc-4">Nº do orçamento</Label><Input id="orc-4" value={r.numero} onChange={(e) => setR({ ...r, numero: e.target.value })} /></div>
          <div><Label htmlFor="orc-5">Data</Label><Input id="orc-5" type="date" value={r.data_orcamento} onChange={(e) => setR({ ...r, data_orcamento: e.target.value })} /></div>
          <div><Label htmlFor="orc-6">Validade</Label><Input id="orc-6" type="date" value={r.validade} onChange={(e) => setR({ ...r, validade: e.target.value })} /></div>
          <div><Label htmlFor="orc-7">Prazo (dias)</Label><Input id="orc-7" type="number" min={0} value={r.prazo_dias} onChange={(e) => setR({ ...r, prazo_dias: e.target.value })} /></div>
          <div className="col-span-2"><Label htmlFor="orc-8">Condição de pagamento</Label><Input id="orc-8" value={r.condicao_pagamento} onChange={(e) => setR({ ...r, condicao_pagamento: e.target.value })} /></div>
          {!its.length && <>
            <div><Label htmlFor="orc-9">Valor peças</Label><Input id="orc-9" inputMode="decimal" value={r.valor_pecas} onChange={(e) => setR({ ...r, valor_pecas: e.target.value })} /></div>
            <div><Label htmlFor="orc-10">Valor serviços</Label><Input id="orc-10" inputMode="decimal" value={r.valor_servicos} onChange={(e) => setR({ ...r, valor_servicos: e.target.value })} /></div>
          </>}
        </div>
        {historicoFornecedor.isError && <p className="text-xs text-destructive">Não foi possível consultar os dados anteriores deste fornecedor.</p>}
        <div><Button type="button" size="sm" variant="outline" disabled={salvandoFornecedor || salvando} onClick={salvarFornecedor}>
          {salvandoFornecedor ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}Salvar dados do fornecedor
        </Button></div>
        {orcamentoIncompleto({ numero: r.numero, cnpj: r.cnpj, telefone: r.telefone, data_orcamento: r.data_orcamento || null }).length > 0 && (
          <p className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3 w-3" />Para entrar no mapa de cotação aprovado falta: {orcamentoIncompleto({ numero: r.numero, cnpj: r.cnpj, telefone: r.telefone, data_orcamento: r.data_orcamento || null }).join(", ")}.</p>
        )}
        <div className="space-y-1">
          <div className="flex items-center justify-between"><Label>Peças e serviços</Label>
            <Button size="sm" variant="outline" onClick={() => setR({ ...r, itens: [...r.itens, { tipo: "peca", codigo: null, descricao: "", quantidade: 1, unidade: "UN", valor_unitario: 0 }] })}><Plus className="mr-1 h-4 w-4" />Item</Button></div>
          {r.itens.length > 0 && (
            <Table>
              <TableHeader><TableRow><TableHead className="w-28">Tipo</TableHead><TableHead className="w-24">Código</TableHead><TableHead>Descrição</TableHead><TableHead className="w-20">Qtd</TableHead><TableHead className="w-16">Un</TableHead><TableHead className="w-28">Valor unit.</TableHead><TableHead className="w-24 text-right">Total</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {r.itens.map((i, idx) => (
                  <TableRow key={idx}>
                    <TableCell><Select value={i.tipo} onValueChange={(v) => setItem(idx, { tipo: v as TipoItemCompra })}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="peca">Peça</SelectItem><SelectItem value="servico">Serviço</SelectItem></SelectContent></Select></TableCell>
                    <TableCell><Input className="h-8" value={i.codigo ?? ""} onChange={(e) => setItem(idx, { codigo: e.target.value })} /></TableCell>
                    <TableCell><Input className="h-8" value={i.descricao} onChange={(e) => setItem(idx, { descricao: e.target.value })} /></TableCell>
                    <TableCell><Input className="h-8" type="number" min={0} step="any" value={i.quantidade} onChange={(e) => setItem(idx, { quantidade: Number(e.target.value) })} /></TableCell>
                    <TableCell><Input className="h-8" value={i.unidade ?? ""} onChange={(e) => setItem(idx, { unidade: e.target.value })} /></TableCell>
                    <TableCell><Input className="h-8" type="number" min={0} step="0.01" value={i.valor_unitario} onChange={(e) => setItem(idx, { valor_unitario: Number(e.target.value) })} /></TableCell>
                    <TableCell className="text-right text-sm">{brl(totalItem(i))}</TableCell>
                    <TableCell><Button size="icon" variant="ghost" onClick={() => setR({ ...r, itens: r.itens.filter((_, j) => j !== idx) })}><Trash2 className="h-4 w-4" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        <div className="space-y-2 rounded-md bg-muted/40 p-3 text-sm">
          <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-6">
            <div>Peças<div className="font-semibold">{brl(vals.pecas)}</div></div>
            <div>Serviços<div className="font-semibold">{brl(vals.servicos)}</div></div>
            <div>Subtotal<div className="font-semibold">{brl(vals.bruto)}</div></div>
            <div><Label htmlFor="orc-desc" className="text-xs">Desconto (R$)</Label>
              <Input id="orc-desc" className="h-8" inputMode="decimal" placeholder="0,00" value={r.valor_desconto} onChange={(e) => setR({ ...r, valor_desconto: e.target.value, desconto_origem: "manual" })} /></div>
            <div><Label htmlFor="orc-frete" className="text-xs">Frete (R$)</Label>
              <Input id="orc-frete" className="h-8" inputMode="decimal" placeholder="0,00" value={r.valor_frete} onChange={(e) => setR({ ...r, valor_frete: e.target.value })} /></div>
            <div>Total{its.length || vals.bruto > 0 ? <div className="text-base font-bold">{brl(vals.total)}</div>
              : <Input className="h-8" inputMode="decimal" placeholder={String(vals.total)} value={r.valor_total} onChange={(e) => setR({ ...r, valor_total: e.target.value })} />}</div>
          </div>
          {vals.desconto > 0 && vals.bruto > 0 && (
            <p className="text-xs text-success">
              Desconto de {brl(vals.desconto)} ({((vals.desconto / vals.bruto) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% das peças e serviços)
              {r.desconto_origem === "diferenca" ? " — identificado pela diferença entre a soma dos itens e o total impresso. Confira." : r.desconto_origem === "lido" ? " — lido no orçamento." : "."}
            </p>
          )}
          {vals.diferenca !== 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-destructive">
              <span>O total impresso no orçamento ({brl(nv(r.valor_total))}) difere do total calculado em {brl(vals.diferenca)} — confira descontos, frete ou itens faltando.</span>
              {sug && <Button size="sm" variant="outline" className="h-7" onClick={() => aplicar(sug.campo, sug.valor)}>
                Lançar {brl(sug.valor)} como {sug.campo === "desconto" ? "desconto" : "frete"}</Button>}
            </div>
          )}
        </div>
        <div><Label htmlFor="orc-11">Observação</Label><Textarea id="orc-11" value={r.observacao} onChange={(e) => setR({ ...r, observacao: e.target.value })} /></div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onClose(false)}>Cancelar</Button>
          <Button disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar orçamento</Button>
        </DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}

function MontarOcDialog({ os, orcs, inicial, onClose }: { os: OsRef; orcs: OrcamentoRow[]; inicial: SelecaoOrcamentos; onClose: (ok: boolean) => void }) {
  const [sel, setSel] = useState<SelecaoOrcamentos>(inicial);
  const [just, setJust] = useState(os.orcamento_justificativa ?? "");
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set(Object.keys(inicial)));
  const [salvando, setSalvando] = useState(false);
  const aprender = useAprenderCadastros();
  const r = resumoSelecao(orcs, sel, os.numero);
  const porId = new Map(r.fornecedores.map((f) => [f.orc.id, f]));
  const menor = r.menor;
  const tinha = orcs.some((o) => o.escolhido);
  const ordenados = [...orcs].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const repetido = (d: string) => r.repetidos.includes(d.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim());

  const marcarOrc = (o: OrcamentoRow, marcar: boolean) => {
    setSel((s) => { const n = { ...s }; if (marcar) n[o.id] = o.itens.map((_, i) => i); else delete n[o.id]; return n; });
    if (marcar) setAbertos((a) => new Set(a).add(o.id));
  };
  const marcarItem = (o: OrcamentoRow, i: number, marcar: boolean) => setSel((s) => {
    const atual = s[o.id] ?? [];
    const prox = marcar ? [...new Set([...atual, i])] : atual.filter((x) => x !== i);
    const n = { ...s }; if (prox.length) n[o.id] = prox; else delete n[o.id]; return n;
  });
  const alternar = (id: string) => setAbertos((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const gravar = async (selecao: SelecaoOrcamentos) => {
    const erro = validarSelecao(orcs, selecao, just);
    if (erro) return toast.error(erro);
    const incompletos = Object.keys(selecao).length ? orcs.filter((o) => orcamentoIncompleto(o).length) : [];
    if (incompletos.length) return toast.error("Mapa de cotação incompleto — complete antes de aprovar.", { description: incompletos.map((o) => `${o.fornecedor}: ${orcamentoIncompleto(o).join(", ")}`).join(" · "), duration: 10000 });
    const lista = Object.entries(selecao).map(([orcamento_id, itens]) => ({ orcamento_id, itens }));
    if (!lista.length && !(await confirmar("Retirar a aprovação de todos os orçamentos? As linhas copiadas deles saem da ordem de compra (fica registrado no histórico)."))) return;
    setSalvando(true);
    const { data, error } = await supabase.rpc("manut_os_aprovar_orcamentos", { _os: os.id, _selecao: lista as never, _justificativa: just });
    if (!error && lista.length) void aprender(r.fornecedores.map((f) => ({ tipo: "fornecedor" as const, nome: f.orc.fornecedor, contato: f.orc.telefone })));
    setSalvando(false);
    if (error) return toast.error(error.message);
    if (lista.length) window.__lovableEvents?.track?.("project.os_aprovacao_concluida", { fornecedores: lista.length });
    toast.success(lista.length ? `Ordem de compra ${data} montada com ${lista.length} fornecedor${lista.length > 1 ? "es" : ""}.` : "Aprovação dos orçamentos retirada.");
    onClose(true);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-h-dialog max-w-4xl overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Montar ordem de compra</DialogTitle>
          <DialogDescription>Marque o orçamento inteiro ou só os itens que vai comprar de cada fornecedor. Cada fornecedor marcado vira uma ordem de compra; os orçamentos originais continuam anexados à O.S.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {ordenados.map((o) => {
            const f = porId.get(o.id);
            const qtd = sel[o.id]?.length ?? 0;
            const todos = !!f && (o.itens.length === 0 || qtd >= o.itens.length);
            const aberto = abertos.has(o.id);
            return (
              <div key={o.id} className={`rounded-md border ${f ? "border-primary bg-primary/5" : ""}`}>
                <div className="flex flex-wrap items-center gap-2 p-2">
                  <Checkbox aria-label={`Usar orçamento de ${o.fornecedor}`} checked={todos ? true : f ? "indeterminate" : false} onCheckedChange={() => marcarOrc(o, !todos)} />
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left" onClick={() => alternar(o.id)}>
                    {o.itens.length > 0 && (aberto ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />)}
                    <span className="truncate text-sm font-medium">{o.fornecedor}</span>
                    <span className="text-xs text-muted-foreground">· orçamento {brl(o.valor_total)}{o.itens.length ? ` · ${o.itens.length} itens` : " · sem itens (entra inteiro)"}</span>
                    {menor?.id === o.id && <Badge variant="secondary" className="ml-1 text-3xs">Menor valor</Badge>}
                  </button>
                  <div className="text-right text-xs">
                    {f ? <><Badge variant={f.aprovacao === "completo" ? "default" : "outline"} className="mr-1">{f.oc} · {f.aprovacao === "completo" ? "Completo" : `Parcial · ${f.qtdItens} de ${f.qtdTotal}`}</Badge><b>{brl(f.total)}</b></> : <span className="text-muted-foreground">Não usado</span>}
                  </div>
                </div>
                {aberto && o.itens.length > 0 && (
                  <div className="border-t px-2 pb-2">
                    <Table>
                      <TableHeader><TableRow><TableHead className="w-8" /><TableHead className="w-20">Tipo</TableHead><TableHead>Descrição</TableHead><TableHead className="w-16 text-right">Qtd</TableHead><TableHead className="w-24 text-right">Unit.</TableHead><TableHead className="w-24 text-right">Total</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {o.itens.map((it, i) => {
                          const marcado = sel[o.id]?.includes(i) ?? false;
                          return (
                            <TableRow key={i} className={marcado ? undefined : "text-muted-foreground"}>
                              <TableCell><Checkbox aria-label={`Comprar ${it.descricao} de ${o.fornecedor}`} checked={marcado} onCheckedChange={(v) => marcarItem(o, i, !!v)} /></TableCell>
                              <TableCell className="text-xs">{it.tipo === "servico" ? "Serviço" : "Peça"}</TableCell>
                              <TableCell className="text-sm">{it.descricao}{marcado && repetido(it.descricao) && <span className="ml-1 text-xs text-destructive">(também marcado em outro fornecedor)</span>}</TableCell>
                              <TableCell className="text-right text-sm">{it.quantidade}</TableCell>
                              <TableCell className="text-right text-sm">{brl(it.valor_unitario)}</TableCell>
                              <TableCell className="text-right text-sm">{brl(totalItem(it))}</TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {f && (
                  <div className="flex flex-wrap justify-end gap-x-4 border-t px-2 py-1 text-xs">
                    <span>Itens: <b>{brl(f.bruto)}</b></span>
                    {f.desconto > 0 && <span className="text-success">Desconto: <b>− {brl(f.desconto)}</b>{f.aprovacao === "parcial" ? " (proporcional)" : ""}</span>}
                    {f.frete > 0 && <span>Frete: <b>{brl(f.frete)}</b></span>}
                    <span>OC: <b>{brl(f.total)}</b></span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="space-y-2 rounded-md bg-muted/40 p-3 text-sm">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>Fornecedores<div className="font-semibold">{r.fornecedores.length}</div></div>
            <div>Total aprovado<div className="text-base font-bold">{brl(r.total)}</div></div>
            <div>Menor orçamento<div className="font-semibold">{menor ? `${brl(menor.valor_total)}` : "—"}</div><div className="text-xs text-muted-foreground">{menor?.fornecedor}</div></div>
            <div>Diferença<div className={`font-semibold ${r.acima ? "text-destructive" : "text-success"}`}>{!r.fornecedores.length ? "—" : r.acima ? `+ ${brl(r.acima.valor)} (${(r.acima.pct * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)` : menor ? `${brl(r.total - menor.valor_total)}` : "—"}</div></div>
          </div>
          {r.repetidos.length > 0 && <p className="flex items-start gap-1 text-xs text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />Item marcado em mais de um fornecedor — confira para não comprar em dobro.</p>}
          <div>
            <div className="flex items-center justify-between gap-2"><Label htmlFor="oc-just" className="text-xs">Justificativa da escolha {r.exigeJustificativa ? "(obrigatória: total acima do menor orçamento)" : "(opcional)"}</Label>
              <BotaoIaOs osId={os.id} campo="justificativa_orcamento" atual={just} onTexto={setJust}
                extra={[`Seleção atual: ${r.fornecedores.map((f) => `${f.orc.fornecedor} — ${f.aprovacao === "completo" ? "completo" : `parcial ${f.qtdItens} de ${f.qtdTotal} itens`} — ${brl(f.total)}`).join("; ") || "nenhum fornecedor marcado"}`, `Total aprovado: ${brl(r.total)}`, menor && `Menor orçamento: ${menor.fornecedor} ${brl(menor.valor_total)}`, r.acima && `Acima do menor em ${brl(r.acima.valor)}`].filter(Boolean).join("\n")} /></div>
            <Textarea id="oc-just" value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: peças com JMM pelo prazo, mão de obra com a Costa pela garantia" />
          </div>
          <p className="text-xs text-muted-foreground">Linhas incluídas à mão na ordem de compra continuam. Desconto de orçamento parcial é proporcional aos itens marcados e o frete vai inteiro — dá para ajustar depois em cada ordem de compra.</p>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <div>{tinha && <Button variant="outline" disabled={salvando} onClick={() => gravar({})}>Retirar todas as aprovações</Button>}</div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onClose(false)}>Cancelar</Button>
            <Button disabled={salvando || !r.fornecedores.length} onClick={() => gravar(sel)}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Aprovar e montar ordem de compra</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type AtualizarItem = (id: string, p: { tipo?: TipoItemCompra; codigo?: string | null; descricao?: string; quantidade?: number; unidade?: string; valor_unitario?: number; numero_serie?: string | null; lote?: string | null }) => void;

function TabelaItensOc({ itens, fechada, atualizar, remover }: { itens: CompraItemRow[]; fechada: boolean; atualizar: AtualizarItem; remover: (id: string) => void }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead className="w-24">Tipo</TableHead><TableHead className="w-24">Código</TableHead><TableHead>Descrição</TableHead><TableHead className="w-20">Qtd</TableHead><TableHead className="w-16">Un</TableHead><TableHead className="w-28">Valor unit.</TableHead><TableHead className="w-24 text-right">Total</TableHead><TableHead className="w-28">Nº série</TableHead><TableHead className="w-24">Lote</TableHead>{!fechada && <TableHead className="w-10" />}</TableRow></TableHeader>
      <TableBody>
        {itens.map((i) => fechada ? (
          <TableRow key={i.id}><TableCell className="text-xs">{i.tipo === "peca" ? "Peça" : "Serviço"}</TableCell><TableCell className="text-xs">{i.codigo}</TableCell><TableCell className="text-sm">{i.descricao}</TableCell><TableCell className="text-sm">{i.quantidade}</TableCell><TableCell className="text-xs">{i.unidade}</TableCell><TableCell className="text-sm">{brl(i.valor_unitario)}</TableCell><TableCell className="text-right text-sm">{brl(totalItem(i))}</TableCell><TableCell className="text-xs">{i.tipo === "peca" ? i.numero_serie ?? "—" : ""}</TableCell><TableCell className="text-xs">{i.tipo === "peca" ? i.lote ?? "—" : ""}</TableCell></TableRow>
        ) : (
          <TableRow key={`${i.id}-${i.quantidade}-${i.valor_unitario}-${i.tipo}`}>
            <TableCell><Select value={i.tipo} onValueChange={(v) => atualizar(i.id, { tipo: v as TipoItemCompra })}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="peca">Peça</SelectItem><SelectItem value="servico">Serviço</SelectItem></SelectContent></Select></TableCell>
            <TableCell><Input className="h-8" defaultValue={i.codigo ?? ""} onBlur={(e) => e.target.value !== (i.codigo ?? "") && atualizar(i.id, { codigo: e.target.value || null })} /></TableCell>
            <TableCell><Input className="h-8" defaultValue={i.descricao} onBlur={(e) => e.target.value.trim() && e.target.value !== i.descricao && atualizar(i.id, { descricao: e.target.value.trim() })} /></TableCell>
            <TableCell><Input className="h-8" type="number" min={0} step="any" defaultValue={i.quantidade} onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== i.quantidade && atualizar(i.id, { quantidade: Number(e.target.value) })} /></TableCell>
            <TableCell><Input className="h-8" defaultValue={i.unidade ?? ""} onBlur={(e) => e.target.value !== (i.unidade ?? "") && atualizar(i.id, { unidade: e.target.value.toUpperCase() || "UN" })} /></TableCell>
            <TableCell><Input className="h-8" type="number" min={0} step="0.01" defaultValue={i.valor_unitario} onBlur={(e) => Number(e.target.value) >= 0 && Number(e.target.value) !== i.valor_unitario && atualizar(i.id, { valor_unitario: Number(e.target.value) })} /></TableCell>
            <TableCell className="text-right text-sm">{brl(totalItem(i))}</TableCell>
            <TableCell>{i.tipo === "peca" && <Input className={`h-8 ${!(i.numero_serie ?? "").trim() && !(i.lote ?? "").trim() ? "border-destructive/60" : ""}`} aria-label={`Nº de série de ${i.descricao}`} placeholder="Série" defaultValue={i.numero_serie ?? ""} onBlur={(e) => e.target.value.trim() !== (i.numero_serie ?? "") && atualizar(i.id, { numero_serie: e.target.value.trim() || null })} />}</TableCell>
            <TableCell>{i.tipo === "peca" && <Input className="h-8" aria-label={`Lote de ${i.descricao}`} placeholder="Lote" defaultValue={i.lote ?? ""} onBlur={(e) => e.target.value.trim() !== (i.lote ?? "") && atualizar(i.id, { lote: e.target.value.trim() || null })} />}</TableCell>
            <TableCell><Button size="icon" variant="ghost" title="Excluir linha" onClick={() => remover(i.id)}><Trash2 className="h-4 w-4" /></Button></TableCell>
          </TableRow>
        ))}
        {!itens.length && <TableRow><TableCell colSpan={fechada ? 9 : 10} className="text-sm text-muted-foreground">Sem peças ou serviços.</TableCell></TableRow>}
      </TableBody>
    </Table>
  );
}

function OrdemCompra({ os, itens, orcs, fechada, onChange }: { os: OsRef; itens: CompraItemRow[]; orcs: OrcamentoRow[]; fechada: boolean; onChange: () => void }) {
  const { grupos, totais } = gruposOrdemCompra(itens, orcs, { desconto: os.oc_desconto, frete: os.oc_frete });
  const aprovados = orcs.filter((o) => o.escolhido);
  const [novo, setNovo] = useState({ orc: "", tipo: "peca" as TipoItemCompra, codigo: "", descricao: "", quantidade: "1", unidade: "UN", valor: "" });
  const destino = novo.orc && (novo.orc === "avulso" || aprovados.some((o) => o.id === novo.orc)) ? novo.orc : aprovados[0]?.id ?? "avulso";

  const salvarAjuste = async (grupo: (typeof grupos)[number], campo: "desconto" | "frete", texto: string) => {
    const v = Math.max(0, Math.round((nv(texto) ?? 0) * 100) / 100);
    if (v === grupo[campo]) return;
    const err = validarAjustes(grupo.bruto, campo === "desconto" ? v : grupo.desconto, campo === "frete" ? v : grupo.frete);
    if (err) return toast.error(err);
    const { error } = grupo.orc
      ? await supabase.from("manut_os_orcamentos").update(campo === "desconto" ? { oc_desconto: v } : { oc_frete: v }).eq("id", grupo.orc.id)
      : await supabase.from("manut_os").update(campo === "desconto" ? { oc_desconto: v } : { oc_frete: v }).eq("id", os.id);
    if (error) toast.error(error.message); else onChange();
  };
  const incluir = async () => {
    if (!novo.descricao.trim()) return toast.error("Informe a descrição da peça ou serviço.");
    const ordem = itens.length ? Math.max(...itens.map((i) => i.ordem)) + 1 : 0;
    const { error } = await supabase.from("manut_os_compra_itens").insert({
      os_id: os.id, orcamento_id: destino === "avulso" ? null : destino, tipo: novo.tipo, codigo: novo.codigo.trim() || null, descricao: novo.descricao.trim(),
      quantidade: Number(novo.quantidade) > 0 ? Number(novo.quantidade) : 1, unidade: novo.unidade.trim().toUpperCase() || "UN",
      valor_unitario: Math.max(0, Number(novo.valor.replace(",", ".")) || 0), ordem,
    });
    if (error) return toast.error(error.message);
    setNovo({ ...novo, codigo: "", descricao: "", quantidade: "1", valor: "" });
    onChange();
  };
  const atualizar: AtualizarItem = async (id, p) => {
    const { error } = await supabase.from("manut_os_compra_itens").update(p).eq("id", id);
    if (error) toast.error(error.message); else onChange();
  };
  const remover = async (id: string) => {
    if (!(await confirmar("Excluir esta linha da ordem de compra?"))) return;
    const { error } = await supabase.from("manut_os_compra_itens").delete().eq("id", id);
    if (error) toast.error(error.message); else onChange();
  };
  const ajustes = (g: (typeof grupos)[number], editavel: boolean) => (
    <div className="flex flex-wrap items-center justify-end gap-4 text-sm">
      <span>Peças: <b>{brl(g.pecas)}</b></span><span>Serviços: <b>{brl(g.servicos)}</b></span>
      {fechada || !editavel ? <>
        {g.desconto > 0 && <span className="text-success">Desconto: <b>− {brl(g.desconto)}</b></span>}
        {g.frete > 0 && <span>Frete: <b>{brl(g.frete)}</b></span>}
      </> : <>
        <label className="flex items-center gap-1">Desconto: <Input key={`d-${g.desconto}`} aria-label={`Desconto ${g.orc?.oc_numero ?? "da ordem de compra"}`} className="h-8 w-24" inputMode="decimal" defaultValue={g.desconto || ""} placeholder="0,00" onBlur={(e) => salvarAjuste(g, "desconto", e.target.value)} /></label>
        <label className="flex items-center gap-1">Frete: <Input key={`f-${g.frete}`} aria-label={`Frete ${g.orc?.oc_numero ?? "da ordem de compra"}`} className="h-8 w-24" inputMode="decimal" defaultValue={g.frete || ""} placeholder="0,00" onBlur={(e) => salvarAjuste(g, "frete", e.target.value)} /></label>
      </>}
      <span>Total: <b>{brl(g.total)}</b></span>
    </div>
  );

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Ordem de compra {os.oc_numero ?? <span className="font-normal text-muted-foreground">(emitida ao aprovar os orçamentos)</span>}</h3>
        {aprovados.length > 0 && <p className="text-xs text-muted-foreground">{aprovados.length > 1 ? `${aprovados.length} fornecedores, uma ordem de compra para cada` : `Fornecedor: ${aprovados[0].fornecedor}`}{os.oc_emitida_em ? ` · emitida em ${new Date(os.oc_emitida_em).toLocaleDateString("pt-BR")}` : ""}</p>}
      </div>
      {grupos.map((g) => {
        const esperado = g.orc ? Math.round((brutoSelecionado(g.orc, g.orc.itens_aprovados ?? []) - g.orc.oc_desconto + g.orc.oc_frete) * 100) / 100 : null;
        return (
          <div key={g.orc?.id ?? "avulso"} className={grupos.length > 1 || g.orc ? "space-y-1 rounded-md border p-2" : "space-y-1"}>
            {g.orc ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{g.orc.oc_numero}</b><span>· {g.orc.fornecedor}</span>
                <Badge variant={g.aprovacao === "completo" ? "default" : "outline"}>{rotuloAprovacao(g.orc)}</Badge>
                {g.orc.telefone && <span className="text-xs text-muted-foreground">{g.orc.telefone}</span>}
                {g.orc.arquivo_path && <Button size="sm" variant="ghost" className="h-7" onClick={() => abrirArquivo(g.orc!.arquivo_path!)}><FileText className="mr-1 h-3 w-3" />Orçamento original</Button>}
              </div>
            ) : grupos.length > 1 && <div className="text-sm font-medium">Itens incluídos à mão (sem fornecedor)</div>}
            <TabelaItensOc itens={g.itens} fechada={fechada} atualizar={atualizar} remover={remover} />
            {ajustes(g, !!g.orc || aprovados.length === 0)}
            {esperado != null && g.itens.length > 0 && Math.abs(g.total - esperado) > 0.009 && <p className="text-right text-xs text-muted-foreground">Diferente do aprovado no orçamento ({brl(esperado)}) em {brl(g.total - esperado)}.</p>}
          </div>
        );
      })}
      {grupos.length > 1 && (
        <div className="flex flex-wrap justify-end gap-4 border-t pt-2 text-sm">
          <span>Peças e serviços: <b>{brl(totais.bruto)}</b></span>
          {totais.desconto > 0 && <span className="text-success">Descontos: <b>− {brl(totais.desconto)}</b></span>}
          {totais.frete > 0 && <span>Fretes: <b>{brl(totais.frete)}</b></span>}
          <span>Total geral: <b>{brl(totais.total)}</b></span>
        </div>
      )}
      {!fechada && (
        <div className="flex flex-wrap items-end gap-2 rounded-md bg-muted/40 p-2 print:hidden">
          {aprovados.length > 0 && (
            <div><Label className="text-xs">Fornecedor</Label>
              <Select value={destino} onValueChange={(v) => setNovo({ ...novo, orc: v })}><SelectTrigger className="h-8 w-52"><SelectValue /></SelectTrigger>
                <SelectContent>{aprovados.map((o) => <SelectItem key={o.id} value={o.id}>{o.oc_numero} · {o.fornecedor}</SelectItem>)}<SelectItem value="avulso">Sem fornecedor</SelectItem></SelectContent></Select></div>
          )}
          <div><Label className="text-xs">Tipo</Label>
            <Select value={novo.tipo} onValueChange={(v) => setNovo({ ...novo, tipo: v as TipoItemCompra })}><SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="peca">Peça</SelectItem><SelectItem value="servico">Serviço</SelectItem></SelectContent></Select></div>
          <div><Label className="text-xs">Código</Label><Input className="h-8 w-24" value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} /></div>
          <div className="min-w-48 flex-1"><Label className="text-xs">Descrição</Label><Input className="h-8" placeholder="Nova peça ou serviço" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} onKeyDown={(e) => e.key === "Enter" && incluir()} /></div>
          <div><Label className="text-xs">Qtd</Label><Input className="h-8 w-16" type="number" min={0} step="any" value={novo.quantidade} onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })} /></div>
          <div><Label className="text-xs">Un</Label><Input className="h-8 w-14" value={novo.unidade} onChange={(e) => setNovo({ ...novo, unidade: e.target.value })} /></div>
          <div><Label className="text-xs">Valor unit.</Label><Input className="h-8 w-24" inputMode="decimal" placeholder="0,00" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} /></div>
          <Button size="sm" variant="outline" onClick={incluir}><Plus className="mr-1 h-4 w-4" />Incluir</Button>
        </div>
      )}
    </section>
  );
}

const ACAO_HIST: Record<HistoricoCompraRow["acao"], string> = {
  incluido: "Orçamento lançado", excluido: "Orçamento excluído", aprovado: "Aprovado", retirado: "Aprovação retirada", ajuste: "Desconto/frete ajustado",
};
export function rotuloHistorico(h: Pick<HistoricoCompraRow, "acao" | "aprovacao">) {
  return h.acao === "aprovado" ? (h.aprovacao === "parcial" ? "Aprovado parcial" : "Aprovado completo") : ACAO_HIST[h.acao];
}

function HistoricoCompra({ historico }: { historico: HistoricoCompraRow[] }) {
  if (!historico.length) return null;
  return (
    <section>
      <details open={historico.length <= 12}>
        <summary className="flex cursor-pointer items-center gap-1 text-sm font-semibold"><History className="h-4 w-4" />Histórico da cotação e aprovações ({historico.length})</summary>
        <Table>
          <TableHeader><TableRow><TableHead>Data e hora</TableHead><TableHead>Usuário</TableHead><TableHead>Ação</TableHead><TableHead>Fornecedor</TableHead><TableHead>Itens</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>OC</TableHead><TableHead>Justificativa</TableHead></TableRow></TableHeader>
          <TableBody>
            {historico.map((h) => (
              <TableRow key={h.id}>
                <TableCell className="whitespace-nowrap text-xs">{new Date(h.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
                <TableCell className="text-xs">{h.usuario_nome ?? "—"}</TableCell>
                <TableCell className="text-xs"><Badge variant={h.acao === "aprovado" ? "default" : h.acao === "retirado" || h.acao === "excluido" ? "destructive" : "secondary"} className="text-3xs">{rotuloHistorico(h)}</Badge></TableCell>
                <TableCell className="text-xs">{h.fornecedor}</TableCell>
                <TableCell className="whitespace-nowrap text-xs" title={h.itens.map((i) => i.descricao).join("\n")}>
                  {h.qtd_itens_orcamento ? (h.acao === "incluido" || h.acao === "excluido" ? `${h.qtd_itens_orcamento} itens` : `${h.qtd_itens ?? 0} de ${h.qtd_itens_orcamento}`) : "Inteiro"}
                </TableCell>
                <TableCell className="text-right text-xs">{brl(h.total)}{h.desconto ? <div className="text-success">− {brl(h.desconto)}</div> : null}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{h.oc_numero ?? "—"}</TableCell>
                <TableCell className="max-w-56 text-xs">{h.justificativa ?? ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </section>
  );
}

function FotosAntesDepois({ os, itens, fotos, fechada, onChange }: { os: OsRef; itens: CompraItemRow[]; fotos: FotoRow[]; fechada: boolean; onChange: () => void }) {
  const [momento, setMomento] = useState<"antes" | "depois">("antes");
  const [item, setItem] = useState("geral");
  const [legenda, setLegenda] = useState("");
  const [enviando, setEnviando] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const pecas = itens.filter((i) => i.tipo === "peca");
  const paths = useMemo(() => fotos.map((f) => f.arquivo_path), [fotos]);
  const urls = useQuery({
    queryKey: ["manut-os-fotos-urls", paths], enabled: paths.length > 0,
    queryFn: async () => {
      const { data } = await supabase.storage.from(BUCKET_OS).createSignedUrls(paths, 3600);
      return new Map((data ?? []).map((d) => [d.path ?? "", d.signedUrl]));
    },
  });
  const enviar = async (files: FileList | null) => {
    if (!files?.length) return;
    setEnviando(true);
    try {
      for (const file of Array.from(files)) {
        const { blob } = await prepararFoto(file, 1600);
        const path = `${os.id}/fotos/${crypto.randomUUID()}-${momento}.jpg`;
        const up = await supabase.storage.from(BUCKET_OS).upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw new Error(up.error.message);
        const { error } = await supabase.from("manut_os_fotos").insert({ os_id: os.id, compra_item_id: item === "geral" ? null : item, momento, arquivo_path: path, legenda: legenda.trim() || null });
        if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
      }
      toast.success(`${files.length} foto(s) de ${momento === "antes" ? "antes" : "depois"} incluída(s).`);
      setLegenda(""); onChange();
    } catch (e) { toast.error(e instanceof Error ? `Não foi possível enviar a foto: ${e.message}` : "Falha ao enviar."); }
    finally { setEnviando(false); if (ref.current) ref.current.value = ""; }
  };
  const remover = async (f: FotoRow) => {
    if (!(await confirmar("Excluir esta foto?"))) return;
    const { error } = await supabase.from("manut_os_fotos").delete().eq("id", f.id);
    if (error) return toast.error(error.message);
    if (f.arquivo_path.startsWith(`${os.id}/`)) await supabase.storage.from(BUCKET_OS).remove([f.arquivo_path]);
    onChange();
  };
  const grupos = [...new Set(fotos.map((f) => f.compra_item_id ?? "geral"))];
  const faltando = pecasSemFoto(itens, fotos);
  const nome = (k: string) => (k === "geral" ? "Fotos gerais da O.S." : itens.find((i) => i.id === k)?.descricao ?? "Peça removida da ordem de compra");

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Fotos das peças — antes e depois ({fotos.length})</h3>
      {!fechada && (
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <div><Label className="text-xs">Momento</Label>
            <Select value={momento} onValueChange={(v) => setMomento(v as "antes" | "depois")}><SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="antes">Antes</SelectItem><SelectItem value="depois">Depois</SelectItem></SelectContent></Select></div>
          <div><Label className="text-xs">Peça</Label>
            <Select value={item} onValueChange={setItem}><SelectTrigger className="h-8 w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="geral">Geral da O.S.</SelectItem>{pecas.map((p) => <SelectItem key={p.id} value={p.id}>{p.descricao}</SelectItem>)}</SelectContent></Select></div>
          <div className="min-w-40 flex-1"><Label className="text-xs">Legenda (opcional)</Label><Input className="h-8" value={legenda} onChange={(e) => setLegenda(e.target.value)} placeholder="Ex.: pastilha dianteira gasta" /></div>
          <input ref={ref} type="file" accept="image/*" multiple className="hidden" onChange={(e) => enviar(e.target.files)} />
          <Button size="sm" disabled={enviando} onClick={() => ref.current?.click()}>{enviando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Camera className="mr-1 h-4 w-4" />}Incluir foto(s)</Button>
        </div>
      )}
      {faltando.length > 0 && <p className="text-xs text-muted-foreground">Peças sem foto completa: {faltando.map((p) => `${p.descricao} (${[!p.antes && "antes", !p.depois && "depois"].filter(Boolean).join(" e ")})`).join(" · ")}</p>}
      {grupos.map((g) => {
        const doGrupo = (m: "antes" | "depois") => fotos.filter((f) => (f.compra_item_id ?? "geral") === g && f.momento === m);
        const antes = doGrupo("antes"), depois = doGrupo("depois");
        const pares = Array.from({ length: Math.max(antes.length, depois.length) }, (_, i) => [antes[i], depois[i]] as const);
        const quadro = (f: FotoRow | undefined, m: "antes" | "depois") => (
          <figure className="relative min-w-0">
            {!f ? (
              <div className="flex aspect-[4/3] w-full items-center justify-center rounded-md border border-dashed bg-muted/40 text-xs text-muted-foreground">Sem foto {m === "antes" ? "do antes" : "do depois"}</div>
            ) : urls.data?.get(f.arquivo_path) ? (
              <a href={urls.data.get(f.arquivo_path) ?? undefined} target="_blank" rel="noopener noreferrer" className="block">
                <img src={urls.data.get(f.arquivo_path) ?? undefined} alt={f.legenda ?? `Foto ${m}`} className="aspect-[4/3] w-full rounded-md border bg-muted object-contain" />
              </a>
            ) : <div className="aspect-[4/3] w-full animate-pulse rounded-md bg-muted" />}
            {f?.reuso_origem_foto && <Badge variant="secondary" className="absolute left-2 top-2 text-3xs">Reuso</Badge>}
            {f?.legenda && <figcaption className="mt-1 line-clamp-2 text-xs text-muted-foreground">{f.legenda}</figcaption>}
            {f && !fechada && <Button size="icon" variant="secondary" className="absolute right-2 top-2 h-7 w-7 print:hidden" title="Excluir foto" onClick={() => remover(f)}><Trash2 className="h-3.5 w-3.5" /></Button>}
          </figure>
        );
        return (
          <div key={g} className="break-inside-avoid rounded-md border p-3" style={{ pageBreakInside: "avoid" }}>
            <div className="mb-2 text-sm font-semibold">{nome(g)}</div>
            <div className="grid grid-cols-2 gap-4">
              <div className="text-xs font-bold uppercase text-destructive">Antes</div>
              <div className="text-xs font-bold uppercase text-primary">Depois</div>
              {pares.map(([a, d], i) => (
                <div key={a?.id ?? d?.id ?? i} className="contents">
                  {quadro(a, "antes")}
                  {quadro(d, "depois")}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
