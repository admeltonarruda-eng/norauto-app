// Orçamentos (3 ou mais), ordem de compra com orçamentos completos ou parciais de um ou mais fornecedores,
// histórico da cotação e fotos de antes/depois da O.S.
import { useAprenderCadastros } from "@/components/manutencao/CadastrosOs";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Camera, CheckCircle2, ChevronDown, ChevronRight, FileText, History, ListChecks, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { readBmFile } from "@/lib/bm-file-reader";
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
};
export type CompraItemRow = ItemOrcamento & { id: string; os_id: string; orcamento_id: string | null; orcamento_item: number | null; ordem: number };
export type FotoRow = { id: string; os_id: string; compra_item_id: string | null; momento: "antes" | "depois"; arquivo_path: string; legenda: string | null; created_at: string };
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
    if (o.escolhido) return toast.error("Este é o orçamento escolhido. Escolha outro antes de excluir.");
    if (!confirm(`Excluir o orçamento de ${o.fornecedor}?`)) return;
    const { error } = await supabase.from("manut_os_orcamentos").delete().eq("id", o.id);
    if (error) return toast.error(error.message);
    if (o.arquivo_path) await supabase.storage.from(BUCKET_OS).remove([o.arquivo_path]);
    recarregar();
  };

  return (
    <div className="space-y-4 rounded-md border p-3">
      {/* Orçamentos */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Orçamentos ({sit.qtd})</h3>
            <p className="text-xs text-muted-foreground">
              {sit.faltam ? `Anexe pelo menos ${MIN_ORCAMENTOS} orçamentos para escolher o fornecedor — faltam ${sit.faltam}.` : sit.escolhido ? `Fornecedor escolhido: ${sit.escolhido.fornecedor}.` : "Cotação completa: escolha o fornecedor para montar a ordem de compra."}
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
                  <TableCell className="text-sm"><div className="font-medium">{o.fornecedor}</div><div className="text-xs text-muted-foreground">{[o.cnpj, o.telefone].filter(Boolean).join(" · ")}</div></TableCell>
                  <TableCell className="text-xs">{o.numero ?? "—"}<div className="text-muted-foreground">{dataBr(o.data_orcamento)}</div></TableCell>
                  <TableCell className="text-xs">{o.prazo_dias != null ? `${o.prazo_dias} dia(s)` : "—"}</TableCell>
                  <TableCell className="text-right text-sm">{brl(o.valor_pecas)}</TableCell>
                  <TableCell className="text-right text-sm">{brl(o.valor_servicos)}</TableCell>
                  <TableCell className="text-right text-sm text-success">{o.valor_desconto ? `− ${brl(o.valor_desconto)}` : "—"}</TableCell>
                  <TableCell className="text-right text-sm">{o.valor_frete ? brl(o.valor_frete) : "—"}</TableCell>
                  <TableCell className="text-right text-sm font-semibold">{brl(o.valor_total)}
                    {menor?.id === o.id && orcs.length > 1 && <div><Badge variant="secondary" className="text-[10px]">Menor valor</Badge></div>}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {o.arquivo_path && <Button size="icon" variant="ghost" title="Ver arquivo" onClick={() => abrirArquivo(o.arquivo_path!)}><FileText className="h-4 w-4" /></Button>}
                    {o.escolhido ? <Badge className="ml-1"><CheckCircle2 className="mr-1 h-3 w-3" />Escolhido</Badge> : !fechada && (
                      <Button size="sm" variant="outline" className="ml-1" disabled={!sit.podeEscolher} title={sit.podeEscolher ? "" : `Mínimo de ${MIN_ORCAMENTOS} orçamentos`} onClick={() => setEscolher(o)}>Escolher</Button>
                    )}
                    {!fechada && <>
                      <Button size="icon" variant="ghost" title="Editar" onClick={() => setRasc({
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
        {os.orcamento_justificativa && <p className="text-xs"><b>Justificativa da escolha:</b> {os.orcamento_justificativa}</p>}
      </section>

      <OrdemCompra os={os} itens={oc} orcs={orcs} fechada={fechada} onChange={recarregar} />
      <FotosAntesDepois os={os} itens={oc} fotos={fts} fechada={fechada} onChange={recarregar} />

      {rasc && <RascunhoDialog os={os} rasc={rasc} onClose={async (salvo) => {
        if (!salvo && !rasc.id && rasc.arquivo_path) await supabase.storage.from(BUCKET_OS).remove([rasc.arquivo_path]);
        setRasc(null); if (salvo) recarregar();
      }} />}
      {escolher && <EscolherDialog os={os} orc={escolher} orcs={orcs} temItens={oc.length > 0} onClose={(ok) => { setEscolher(null); if (ok) recarregar(); }} />}
    </div>
  );
}

function RascunhoDialog({ os, rasc, onClose }: { os: OsRef; rasc: Rascunho; onClose: (salvo: boolean) => void }) {
  const [r, setR] = useState(rasc);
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
    toast.success("Orçamento salvo.");
    onClose(true);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{r.id ? "Editar orçamento" : "Conferir orçamento"}</DialogTitle>
          <DialogDescription>{r.lidoPorIa ? "Valores lidos automaticamente do arquivo — confira cada linha antes de salvar." : r.arquivo_nome ? `Arquivo: ${r.arquivo_nome}` : "Preencha os dados do orçamento."}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="col-span-2"><Label htmlFor="orc-1">Fornecedor</Label><Input id="orc-1" value={r.fornecedor} onChange={(e) => setR({ ...r, fornecedor: e.target.value })} /></div>
          <div><Label htmlFor="orc-2">CNPJ</Label><Input id="orc-2" value={r.cnpj} onChange={(e) => setR({ ...r, cnpj: e.target.value })} /></div>
          <div><Label htmlFor="orc-3">Telefone</Label><Input id="orc-3" value={r.telefone} onChange={(e) => setR({ ...r, telefone: e.target.value })} /></div>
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
      </DialogContent>
    </Dialog>
  );
}

function EscolherDialog({ os, orc, orcs, temItens, onClose }: { os: OsRef; orc: OrcamentoRow; orcs: OrcamentoRow[]; temItens: boolean; onClose: (ok: boolean) => void }) {
  const acima = acimaDoMenor(orcs, orc.id);
  const [just, setJust] = useState("");
  const [copiar, setCopiar] = useState(orc.itens.length > 0);
  const [salvando, setSalvando] = useState(false);
  const aprender = useAprenderCadastros();
  const confirmar = async () => {
    const erro = validarEscolha(orcs, orc.id, just);
    if (erro) return toast.error(erro);
    setSalvando(true);
    const { data, error } = await supabase.rpc("manut_os_escolher_orcamento", { _orcamento: orc.id, _justificativa: just, _copiar_itens: copiar });
    if (!error && !os.fornecedor) await supabase.from("manut_os").update({ fornecedor: orc.fornecedor, fornecedor_telefone: orc.telefone }).eq("id", os.id);
    if (!error) void aprender([{ tipo: "fornecedor", nome: orc.fornecedor, contato: orc.telefone }]);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`Fornecedor escolhido. Ordem de compra ${data} montada.`);
    onClose(true);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader><DialogTitle>Escolher {orc.fornecedor}</DialogTitle>
          <DialogDescription>Total {brl(orc.valor_total)} · {orcs.length} orçamentos na cotação.</DialogDescription></DialogHeader>
        {acima ? (
          <div className="space-y-2">
            <p className="text-sm text-destructive">Este orçamento está {brl(acima.valor)} ({(acima.pct * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%) acima do menor. Informe o motivo da escolha.</p>
            <Textarea value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: prazo de entrega menor, peça original, garantia maior" />
          </div>
        ) : <p className="text-sm">É o menor valor da cotação.</p>}
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={copiar} disabled={!orc.itens.length} onCheckedChange={(v) => setCopiar(!!v)} className="mt-0.5" />
          <span>Montar a ordem de compra com as {orc.itens.length} peças e serviços deste orçamento{temItens ? " (substitui os itens atuais)" : ""}.</span>
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onClose(false)}>Cancelar</Button>
          <Button disabled={salvando} onClick={confirmar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Confirmar escolha</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OrdemCompra({ os, itens, orcs, fechada, onChange }: { os: OsRef; itens: CompraItemRow[]; orcs: OrcamentoRow[]; fechada: boolean; onChange: () => void }) {
  const t = totaisOrdemCompra(itens, os.oc_desconto, os.oc_frete);
  const esc = orcs.find((o) => o.escolhido);
  const salvarAjuste = async (campo: "oc_desconto" | "oc_frete", texto: string) => {
    const v = Math.max(0, Math.round((nv(texto) ?? 0) * 100) / 100);
    if (v === (campo === "oc_desconto" ? t.desconto : t.frete)) return;
    const err = validarAjustes(t.bruto, campo === "oc_desconto" ? v : t.desconto, campo === "oc_frete" ? v : t.frete);
    if (err) return toast.error(err);
    const { error } = await supabase.from("manut_os").update(campo === "oc_desconto" ? { oc_desconto: v } : { oc_frete: v }).eq("id", os.id);
    if (error) toast.error(error.message); else onChange();
  };
  const [novo, setNovo] = useState({ tipo: "peca" as TipoItemCompra, codigo: "", descricao: "", quantidade: "1", unidade: "UN", valor: "" });
  const incluir = async () => {
    if (!novo.descricao.trim()) return toast.error("Informe a descrição da peça ou serviço.");
    const ordem = itens.length ? Math.max(...itens.map((i) => i.ordem)) + 1 : 0;
    const { error } = await supabase.from("manut_os_compra_itens").insert({
      os_id: os.id, orcamento_id: esc?.id ?? null, tipo: novo.tipo, codigo: novo.codigo.trim() || null, descricao: novo.descricao.trim(),
      quantidade: Number(novo.quantidade) > 0 ? Number(novo.quantidade) : 1, unidade: novo.unidade.trim().toUpperCase() || "UN",
      valor_unitario: Math.max(0, Number(novo.valor.replace(",", ".")) || 0), ordem,
    });
    if (error) return toast.error(error.message);
    setNovo({ ...novo, codigo: "", descricao: "", quantidade: "1", valor: "" });
    onChange();
  };
  const atualizar = async (id: string, p: { tipo?: TipoItemCompra; codigo?: string | null; descricao?: string; quantidade?: number; unidade?: string; valor_unitario?: number }) => {
    const { error } = await supabase.from("manut_os_compra_itens").update(p).eq("id", id);
    if (error) toast.error(error.message); else onChange();
  };
  const remover = async (id: string) => {
    const { error } = await supabase.from("manut_os_compra_itens").delete().eq("id", id);
    if (error) toast.error(error.message); else onChange();
  };
  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold">Ordem de compra {os.oc_numero ?? <span className="font-normal text-muted-foreground">(emitida ao escolher o fornecedor)</span>}</h3>
        {esc && <p className="text-xs text-muted-foreground">Fornecedor: {esc.fornecedor}{os.oc_emitida_em ? ` · emitida em ${new Date(os.oc_emitida_em).toLocaleDateString("pt-BR")}` : ""}</p>}
      </div>
      <Table>
        <TableHeader><TableRow><TableHead className="w-24">Tipo</TableHead><TableHead className="w-24">Código</TableHead><TableHead>Descrição</TableHead><TableHead className="w-20">Qtd</TableHead><TableHead className="w-16">Un</TableHead><TableHead className="w-28">Valor unit.</TableHead><TableHead className="w-24 text-right">Total</TableHead>{!fechada && <TableHead className="w-10" />}</TableRow></TableHeader>
        <TableBody>
          {itens.map((i) => fechada ? (
            <TableRow key={i.id}><TableCell className="text-xs">{i.tipo === "peca" ? "Peça" : "Serviço"}</TableCell><TableCell className="text-xs">{i.codigo}</TableCell><TableCell className="text-sm">{i.descricao}</TableCell><TableCell className="text-sm">{i.quantidade}</TableCell><TableCell className="text-xs">{i.unidade}</TableCell><TableCell className="text-sm">{brl(i.valor_unitario)}</TableCell><TableCell className="text-right text-sm">{brl(totalItem(i))}</TableCell></TableRow>
          ) : (
            <TableRow key={`${i.id}-${i.quantidade}-${i.valor_unitario}-${i.tipo}`}>
              <TableCell><Select value={i.tipo} onValueChange={(v) => atualizar(i.id, { tipo: v as TipoItemCompra })}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="peca">Peça</SelectItem><SelectItem value="servico">Serviço</SelectItem></SelectContent></Select></TableCell>
              <TableCell><Input className="h-8" defaultValue={i.codigo ?? ""} onBlur={(e) => e.target.value !== (i.codigo ?? "") && atualizar(i.id, { codigo: e.target.value || null })} /></TableCell>
              <TableCell><Input className="h-8" defaultValue={i.descricao} onBlur={(e) => e.target.value.trim() && e.target.value !== i.descricao && atualizar(i.id, { descricao: e.target.value.trim() })} /></TableCell>
              <TableCell><Input className="h-8" type="number" min={0} step="any" defaultValue={i.quantidade} onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== i.quantidade && atualizar(i.id, { quantidade: Number(e.target.value) })} /></TableCell>
              <TableCell><Input className="h-8" defaultValue={i.unidade ?? ""} onBlur={(e) => e.target.value !== (i.unidade ?? "") && atualizar(i.id, { unidade: e.target.value.toUpperCase() || "UN" })} /></TableCell>
              <TableCell><Input className="h-8" type="number" min={0} step="0.01" defaultValue={i.valor_unitario} onBlur={(e) => Number(e.target.value) >= 0 && Number(e.target.value) !== i.valor_unitario && atualizar(i.id, { valor_unitario: Number(e.target.value) })} /></TableCell>
              <TableCell className="text-right text-sm">{brl(totalItem(i))}</TableCell>
              <TableCell><Button size="icon" variant="ghost" onClick={() => remover(i.id)}><Trash2 className="h-4 w-4" /></Button></TableCell>
            </TableRow>
          ))}
          {!fechada && (
            <TableRow className="print:hidden">
              <TableCell><Select value={novo.tipo} onValueChange={(v) => setNovo({ ...novo, tipo: v as TipoItemCompra })}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="peca">Peça</SelectItem><SelectItem value="servico">Serviço</SelectItem></SelectContent></Select></TableCell>
              <TableCell><Input className="h-8" value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} /></TableCell>
              <TableCell><Input className="h-8" placeholder="Nova peça ou serviço" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} onKeyDown={(e) => e.key === "Enter" && incluir()} /></TableCell>
              <TableCell><Input className="h-8" type="number" min={0} step="any" value={novo.quantidade} onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })} /></TableCell>
              <TableCell><Input className="h-8" value={novo.unidade} onChange={(e) => setNovo({ ...novo, unidade: e.target.value })} /></TableCell>
              <TableCell><Input className="h-8" inputMode="decimal" placeholder="0,00" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} /></TableCell>
              <TableCell />
              <TableCell><Button size="icon" variant="outline" onClick={incluir} title="Incluir"><Plus className="h-4 w-4" /></Button></TableCell>
            </TableRow>
          )}
          {fechada && !itens.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Sem peças ou serviços.</TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-end gap-4 text-sm">
        <span>Peças: <b>{brl(t.pecas)}</b></span><span>Serviços: <b>{brl(t.servicos)}</b></span>
        {fechada ? <>
          {t.desconto > 0 && <span className="text-success">Desconto: <b>− {brl(t.desconto)}</b></span>}
          {t.frete > 0 && <span>Frete: <b>{brl(t.frete)}</b></span>}
        </> : <>
          <label className="flex items-center gap-1">Desconto: <Input key={`d-${t.desconto}`} aria-label="Desconto da ordem de compra" className="h-8 w-24" inputMode="decimal" defaultValue={t.desconto || ""} placeholder="0,00" onBlur={(e) => salvarAjuste("oc_desconto", e.target.value)} /></label>
          <label className="flex items-center gap-1">Frete: <Input key={`f-${t.frete}`} aria-label="Frete da ordem de compra" className="h-8 w-24" inputMode="decimal" defaultValue={t.frete || ""} placeholder="0,00" onBlur={(e) => salvarAjuste("oc_frete", e.target.value)} /></label>
        </>}
        <span>Total: <b>{brl(t.total)}</b></span>
      </div>
      {esc && itens.length > 0 && Math.abs(t.total - esc.valor_total) > 0.009 && <p className="text-right text-xs text-muted-foreground">Diferente do orçamento escolhido ({brl(esc.valor_total)}) em {brl(t.total - esc.valor_total)}.</p>}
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
    if (!confirm("Excluir esta foto?")) return;
    const { error } = await supabase.from("manut_os_fotos").delete().eq("id", f.id);
    if (error) return toast.error(error.message);
    await supabase.storage.from(BUCKET_OS).remove([f.arquivo_path]);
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
      {grupos.map((g) => (
        <div key={g} className="rounded-md border p-2">
          <div className="mb-1 text-xs font-semibold">{nome(g)}</div>
          <div className="grid grid-cols-2 gap-2">
            {(["antes", "depois"] as const).map((m) => (
              <div key={m}>
                <div className={`text-[11px] font-bold uppercase ${m === "antes" ? "text-destructive" : "text-primary"}`}>{m}</div>
                <div className="flex flex-wrap gap-2">
                  {fotos.filter((f) => (f.compra_item_id ?? "geral") === g && f.momento === m).map((f) => (
                    <figure key={f.id} className="relative w-32">
                      {urls.data?.get(f.arquivo_path) ? <a href={urls.data.get(f.arquivo_path) ?? undefined} target="_blank" rel="noopener noreferrer"><img src={urls.data.get(f.arquivo_path) ?? undefined} alt={f.legenda ?? `Foto ${m}`} className="h-24 w-32 rounded object-cover" /></a> : <div className="h-24 w-32 animate-pulse rounded bg-muted" />}
                      {f.legenda && <figcaption className="line-clamp-2 text-[10px] text-muted-foreground">{f.legenda}</figcaption>}
                      {!fechada && <Button size="icon" variant="secondary" className="absolute right-1 top-1 h-6 w-6 print:hidden" onClick={() => remover(f)}><Trash2 className="h-3 w-3" /></Button>}
                    </figure>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
