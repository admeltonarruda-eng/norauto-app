// Conformidade da O.S. (preventiva e corretiva): identificação do ativo e rateio, responsabilidade contratual,
// local de execução/autorização do locador, alçada, nota fiscal/pagamento/garantia por fornecedor e aceite técnico.
// Regras em @/lib/os-conformidade; o banco confere as mesmas pendências ao concluir.
import { useEffect, useRef, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, CheckCircle2, FileText, Landmark, Loader2, Receipt, Scale, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFiliais } from "@/hooks/use-filial";
import {
  LOCAL_LABEL, NATUREZA_LABEL, PARECER_LABEL, RESPONSAVEL_LABEL, RESPONSAVEL_SUGERIDO, STATUS_PAGAMENTO_LABEL,
  excedeAlcada, exigeAutorizacao, identificacaoAtivo, naturezaSugerida, statusPagamento,
  type LocalExecucao, type Natureza, type Parecer, type ResponsavelPagamento,
} from "@/lib/os-conformidade";
import { BUCKET_OS, useAnexosOs, type OrcamentoRow } from "./OsCompra";
import { totaisOrdemCompra } from "@/lib/os-compra";
import type { OcRef } from "@/lib/nf-os";
import type { DocumentoRow } from "./OsCorretiva";
import { BotaoIaOs } from "./BotaoIaOs";
import { useServerFn } from "@tanstack/react-start";
import { readBmFile } from "@/lib/bm-file-reader";
import { lerNotaFiscalOs } from "@/lib/nf-os.functions";
import {
  PADRAO_LABEL, cnpjReferencia, conferirNf, custoFinalOs, custoFornecedor, dicaLeitura, mesmoFornecedor, padraoEmissao, tipoSugerido, vagaDaNota,
  type Achado, type NfLida, type NotaFiscalSalva, type PerfilFornecedor, type TipoNf,
} from "@/lib/nf-os";
import { chaveNome } from "@/lib/os-cadastros";
import type { OsRow, VeiculoRow } from "./shared";

export { identificacaoAtivo };

export type FiscalRow = {
  id: string; os_id: string; orcamento_id: string | null; fornecedor: string; cnpj: string | null; oc_numero: string | null;
  nf_numero: string | null; nf_serie: string | null; nf_chave: string | null; nf_emissao: string | null; nf_valor: number | null;
  nf_arquivo_path: string | null; nf_arquivo_nome: string | null; pagamento_condicao: string | null; pagamento_vencimento: string | null;
  pagamento_data: string | null; pagamento_forma: string | null; pagamento_valor: number | null; comprovante_path: string | null; comprovante_nome: string | null;
  nf_tipo: string | null; nf_lida_ia: boolean; nf2_tipo: string | null; nf2_numero: string | null; nf2_serie: string | null; nf2_chave: string | null; nf2_emissao: string | null;
  nf2_valor: number | null; nf2_arquivo_path: string | null; nf2_arquivo_nome: string | null; custo_justificativa: string | null;
};
export type ContratoManut = {
  id: string; numero_contrato: string | null; contratada: string | null; cnpj: string | null; empresa_norauto: string | null; unidade_negocio: string | null;
  responsavel_faturamento: string | null; gestor_id: string | null; gestor_nome: string | null;
  manut_clausula: string | null; manut_limite_valor: number | null; manut_alcada: string | null; manut_matriz: Record<string, string> | null;
};

const t = (s: string | null | undefined) => (s ?? "").trim() || null;
const nv = (s: string) => { const x = s.trim(); if (!x) return null; const n = Number(x.includes(",") ? x.replace(/\./g, "").replace(",", ".") : x); return Number.isFinite(n) ? n : null; };
const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dataBr = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
async function abrir(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET_OS).createSignedUrl(path, 600);
  if (error || !data) return toast.error("Não foi possível abrir o arquivo.");
  window.open(data.signedUrl, "_blank", "noopener");
}

export function useFiscalOs(osId: string | null | undefined) {
  return useQuery({
    queryKey: ["manut-os-fiscal", osId], enabled: !!osId,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_fiscal").select("*").eq("os_id", osId!).order("created_at");
      if (error) throw error;
      return (data ?? []).map((f) => ({ ...f, nf_valor: f.nf_valor == null ? null : Number(f.nf_valor), pagamento_valor: f.pagamento_valor == null ? null : Number(f.pagamento_valor), nf2_valor: f.nf2_valor == null ? null : Number(f.nf2_valor) })) as FiscalRow[];
    },
  });
}
/** Contrato da O.S. com os termos de manutenção (cláusula, limite, alçada e matriz) e o gestor. */
export function useContratoManut(contractId: string | null | undefined) {
  return useQuery({
    queryKey: ["contrato-manut", contractId], enabled: !!contractId, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts")
        .select("id,numero_contrato,contratada,cnpj,empresa_norauto,unidade_negocio,responsavel_faturamento,gestor_id,manut_clausula,manut_limite_valor,manut_alcada,manut_matriz")
        .eq("id", contractId!).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: g } = data.gestor_id ? await supabase.from("profiles").select("full_name").eq("id", data.gestor_id).maybeSingle() : { data: null };
      return { ...data, manut_limite_valor: data.manut_limite_valor == null ? null : Number(data.manut_limite_valor),
        manut_matriz: (data.manut_matriz ?? null) as Record<string, string> | null, gestor_nome: g?.full_name ?? null } as ContratoManut;
    },
  });
}

type FormConf = {
  centro_custo: string; responsavel_locacao: string; natureza_despesa: string; responsavel_pagamento: string; base_contratual: string;
  limite_alcada: string; alcada_aprovado_por: string; local_execucao: string; autorizacao_por: string; autorizacao_em: string;
};

/** Identificação do ativo + responsabilidade contratual (quem paga, por quê, onde foi feito e quem autorizou). */
export function ConformidadeOs({ os, veiculo, contrato, docs, fechada, totalAprovado }: {
  os: OsRow; veiculo: VeiculoRow | null; contrato: ContratoManut | null; docs: DocumentoRow[]; fechada: boolean; totalAprovado: number;
}) {
  const qc = useQueryClient();
  const filiais = useFiliais();
  const [f, setF] = useState<FormConf | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [matriz, setMatriz] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setF({
      centro_custo: os.centro_custo ?? "", responsavel_locacao: os.responsavel_locacao ?? contrato?.gestor_nome ?? "",
      natureza_despesa: os.natureza_despesa ?? naturezaSugerida(os), responsavel_pagamento: os.responsavel_pagamento ?? "",
      base_contratual: os.base_contratual ?? contrato?.manut_clausula ?? "", limite_alcada: os.limite_alcada != null ? String(os.limite_alcada) : contrato?.manut_limite_valor != null ? String(contrato.manut_limite_valor) : "",
      alcada_aprovado_por: os.alcada_aprovado_por ?? "", local_execucao: os.local_execucao ?? "", autorizacao_por: os.autorizacao_por ?? "", autorizacao_em: os.autorizacao_em ?? "",
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os.id, contrato?.id]);
  if (!f) return null;
  const filial = (filiais.data ?? []).find((x) => x.id === veiculo?.filial_id);
  const ident = identificacaoAtivo({ ...os, centro_custo: f.centro_custo || null, responsavel_locacao: f.responsavel_locacao || null }, veiculo, contrato, filial?.nome ?? null);
  const sugerido = f.natureza_despesa ? (contrato?.manut_matriz?.[f.natureza_despesa] as ResponsavelPagamento | undefined) ?? RESPONSAVEL_SUGERIDO[f.natureza_despesa as Natureza] : null;
  const autorizacaoDocs = docs.filter((d) => d.tipo === "autorizacao_locador");
  const limite = nv(f.limite_alcada);
  const acima = excedeAlcada(totalAprovado, limite);

  const salvar = async () => {
    setSalvando(true);
    const { error } = await supabase.from("manut_os").update({
      centro_custo: t(f.centro_custo), responsavel_locacao: t(f.responsavel_locacao), natureza_despesa: (f.natureza_despesa || null) as never,
      responsavel_pagamento: (f.responsavel_pagamento || null) as never, base_contratual: t(f.base_contratual), limite_alcada: limite,
      alcada_aprovado_por: t(f.alcada_aprovado_por), alcada_aprovado_em: t(f.alcada_aprovado_por) ? (os.alcada_aprovado_em ?? new Date().toISOString()) : null,
      local_execucao: (f.local_execucao || null) as never, autorizacao_por: t(f.autorizacao_por), autorizacao_em: f.autorizacao_em || null,
    }).eq("id", os.id);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success("Identificação e responsabilidade contratual salvas.");
    qc.invalidateQueries({ queryKey: ["manut-os"] });
  };
  const enviar = async (files: FileList | null) => {
    if (!files?.length) return;
    setEnviando(true);
    try {
      for (const file of Array.from(files)) {
        const ext = (file.name.split(".").pop() ?? "pdf").toLowerCase();
        const path = `${os.id}/docs/${crypto.randomUUID()}-autorizacao_locador.${ext}`;
        const up = await supabase.storage.from(BUCKET_OS).upload(path, file, { contentType: file.type || "application/pdf" });
        if (up.error) throw new Error(up.error.message);
        const { error } = await supabase.from("manut_os_documentos").insert({ os_id: os.id, tipo: "autorizacao_locador", arquivo_path: path, arquivo_nome: file.name });
        if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
      }
      toast.success("Autorização do locador anexada.");
      qc.invalidateQueries({ queryKey: ["manut-os-docs", os.id] });
    } catch (e) { toast.error(e instanceof Error ? `Não foi possível anexar: ${e.message}` : "Falha ao anexar."); }
    finally { setEnviando(false); if (ref.current) ref.current.value = ""; }
  };
  const sel = <K extends keyof FormConf>(k: K, labels: Record<string, string>, ph: string, id: string) => (
    <Select disabled={fechada} value={f[k] || undefined} onValueChange={(v) => setF({ ...f, [k]: v })}>
      <SelectTrigger id={id} className="h-9"><SelectValue placeholder={ph} /></SelectTrigger>
      <SelectContent>{Object.entries(labels).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
    </Select>
  );

  return (
    <section className="space-y-3 rounded-lg border p-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Landmark className="h-4 w-4 text-primary" />Identificação do ativo e rateio</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm md:grid-cols-3">
          {ident.slice(0, 12).map(([k, v]) => <div key={k} className="min-w-0"><dt className="inline text-muted-foreground">{k}: </dt><dd className="inline break-words font-medium">{v}</dd></div>)}
        </dl>
        <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div><Label htmlFor="cf-cc">Centro de custo</Label><Input id="cf-cc" disabled={fechada} value={f.centro_custo} placeholder="Ex.: 4101 — Operação Alcoa" onChange={(e) => setF({ ...f, centro_custo: e.target.value })} /></div>
          <div><Label htmlFor="cf-rl">Responsável pela locação</Label><Input id="cf-rl" disabled={fechada} value={f.responsavel_locacao} placeholder={contrato?.gestor_nome ?? "Gestor do contrato"} onChange={(e) => setF({ ...f, responsavel_locacao: e.target.value })} /></div>
        </div>
      </div>

      <div className="border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Scale className="h-4 w-4 text-primary" />Responsabilidade contratual</h3>
          {contrato && <Button size="sm" variant="outline" className="h-7" onClick={() => setMatriz(true)}>Matriz do contrato</Button>}
        </div>
        <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div><Label htmlFor="cf-nat">Natureza da despesa</Label>{sel("natureza_despesa", NATUREZA_LABEL, "Selecione", "cf-nat")}</div>
          <div><Label htmlFor="cf-resp">Quem paga</Label>{sel("responsavel_pagamento", RESPONSAVEL_LABEL, "Selecione", "cf-resp")}
            {sugerido && !f.responsavel_pagamento && !fechada && <button type="button" className="mt-1 text-xs text-primary underline" onClick={() => setF({ ...f, responsavel_pagamento: sugerido })}>
              Usar {contrato?.manut_matriz?.[f.natureza_despesa] ? "a matriz do contrato" : "a sugestão"}: {RESPONSAVEL_LABEL[sugerido]}</button>}</div>
          <div><Label htmlFor="cf-local">Local de execução</Label>{sel("local_execucao", LOCAL_LABEL, "Selecione", "cf-local")}</div>
          <div className="md:col-span-3"><Label htmlFor="cf-base">Base contratual (cláusula / matriz de responsabilidade)</Label>
            <Input id="cf-base" disabled={fechada} value={f.base_contratual} placeholder="Ex.: Cláusula 8.2 — manutenção preventiva por conta da locadora" onChange={(e) => setF({ ...f, base_contratual: e.target.value })} /></div>
          <div><Label htmlFor="cf-lim">Limite de alçada (R$)</Label><Input id="cf-lim" disabled={fechada} inputMode="decimal" value={f.limite_alcada} placeholder="Sem limite" onChange={(e) => setF({ ...f, limite_alcada: e.target.value })} />
            <p className="mt-1 text-xs text-muted-foreground">Total aprovado: {brl(totalAprovado)}{contrato?.manut_alcada ? ` · alçada: ${contrato.manut_alcada}` : ""}</p></div>
          {acima && <div className="md:col-span-2"><Label htmlFor="cf-alc">Aprovado acima da alçada por</Label>
            <Input id="cf-alc" disabled={fechada} value={f.alcada_aprovado_por} placeholder="Nome e cargo de quem aprovou" onChange={(e) => setF({ ...f, alcada_aprovado_por: e.target.value })} />
            <p className="mt-1 text-xs text-destructive">O total passa do limite em {brl(totalAprovado - (limite ?? 0))}.</p></div>}
        </div>
        {exigeAutorizacao(f.local_execucao) && (
          <div className="mt-3 space-y-2 rounded-md border border-warning/50 bg-warning/10 p-2">
            <p className="text-xs font-medium">Execução fora de oficina credenciada: registre a autorização formal do locador.</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div><Label htmlFor="cf-apor">Autorizado por</Label><Input id="cf-apor" disabled={fechada} value={f.autorizacao_por} onChange={(e) => setF({ ...f, autorizacao_por: e.target.value })} /></div>
              <div><Label htmlFor="cf-aem">Data da autorização</Label><Input id="cf-aem" type="date" disabled={fechada} value={f.autorizacao_em} onChange={(e) => setF({ ...f, autorizacao_em: e.target.value })} /></div>
              <div className="flex flex-col justify-end gap-1">
                {autorizacaoDocs.map((d) => <button key={d.id} type="button" className="flex items-center gap-1 text-left text-xs text-primary underline" onClick={() => abrir(d.arquivo_path)}><FileText className="h-3 w-3" />{d.arquivo_nome ?? "Autorização"}</button>)}
                {!fechada && <>
                  <input ref={ref} type="file" accept="application/pdf,image/*" className="hidden" aria-label="Anexar autorização do locador" onChange={(e) => enviar(e.target.files)} />
                  <Button size="sm" variant="outline" disabled={enviando} onClick={() => ref.current?.click()}>{enviando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}Anexar autorização (e-mail/PDF)</Button>
                </>}
                {!autorizacaoDocs.length && <span className="text-xs text-destructive">Documento de autorização não anexado.</span>}
              </div>
            </div>
          </div>
        )}
        {!fechada && <div className="mt-2 flex justify-end"><Button size="sm" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar identificação e responsabilidade</Button></div>}
      </div>
      {matriz && contrato && <MatrizContratoDialog contrato={contrato} onClose={() => setMatriz(false)} />}
    </section>
  );
}

/** Termos de manutenção do contrato: cláusula, limite de valor, alçada e quem paga cada natureza. */
function MatrizContratoDialog({ contrato, onClose }: { contrato: ContratoManut; onClose: () => void }) {
  const qc = useQueryClient();
  const [c, setC] = useState({ clausula: contrato.manut_clausula ?? "", limite: contrato.manut_limite_valor != null ? String(contrato.manut_limite_valor) : "", alcada: contrato.manut_alcada ?? "" });
  const [m, setM] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(Object.entries(RESPONSAVEL_SUGERIDO)), ...(contrato.manut_matriz ?? {}) }));
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    setSalvando(true);
    const { data, error } = await supabase.from("contracts").update({ manut_clausula: t(c.clausula), manut_limite_valor: nv(c.limite), manut_alcada: t(c.alcada), manut_matriz: m }).eq("id", contrato.id).select("id");
    setSalvando(false);
    if (error) return toast.error(error.message);
    if (!data?.length) return toast.error("Sem permissão para alterar o contrato — peça a um gestor ou administrador.");
    toast.success("Matriz de responsabilidade do contrato salva. Vale para as próximas O.S. deste contrato.");
    qc.invalidateQueries({ queryKey: ["contrato-manut", contrato.id] });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Matriz de responsabilidade — {contrato.contratada} · {contrato.numero_contrato}</DialogTitle>
          <DialogDescription>Novas O.S. deste contrato já abrem com a cláusula, o limite e quem paga cada tipo de despesa.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label htmlFor="mx-cl">Cláusula de manutenção</Label><Textarea id="mx-cl" value={c.clausula} onChange={(e) => setC({ ...c, clausula: e.target.value })} placeholder="Ex.: Cláusula 8 — preventiva e desgaste natural pela locadora; mau uso e avarias pelo locatário" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="mx-lim">Limite por O.S. sem aprovação extra (R$)</Label><Input id="mx-lim" inputMode="decimal" value={c.limite} onChange={(e) => setC({ ...c, limite: e.target.value })} /></div>
            <div><Label htmlFor="mx-alc">Alçada de aprovação</Label><Input id="mx-alc" value={c.alcada} onChange={(e) => setC({ ...c, alcada: e.target.value })} placeholder="Ex.: gerente geral acima do limite" /></div>
          </div>
          <div className="space-y-1">
            <Label>Quem paga cada natureza</Label>
            {Object.entries(NATUREZA_LABEL).map(([k, l]) => (
              <div key={k} className="grid grid-cols-2 items-center gap-2 text-sm">
                <span>{l}</span>
                <Select value={m[k]} onValueChange={(v) => setM({ ...m, [k]: v })}>
                  <SelectTrigger className="h-8" aria-label={`Quem paga: ${l}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(RESPONSAVEL_LABEL).map(([v, r]) => <SelectItem key={v} value={v}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar matriz</Button></DialogFooter>
      </PainelLateralContent>
    </Dialog>
  );
}

/** Perfil aprendido de cada fornecedor (CNPJ, como emite as notas, condição e garantia) — só cadastros ativos. */
export function usePerfisFornecedor() {
  return useQuery({
    queryKey: ["manut-os-perfil-fornecedor"], staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os_cadastros")
        .select("nome,ativo,cnpj,nf_padrao,pagamento_condicao,garantia_pecas_dias,garantia_servicos_dias,garantia_km,nf_lidas,nf_conferidas").eq("tipo", "fornecedor").eq("ativo", true);
      if (error) throw error;
      return (data ?? []) as (PerfilFornecedor & { nome: string })[];
    },
  });
}

/** Nota fiscal, pagamento e garantia de cada fornecedor aprovado (uma linha por ordem de compra) + custo final da O.S. */
export function FiscalGarantiaOs({ os, orcs, fiscal, fechada, cancelada }: { os: OsRow; orcs: OrcamentoRow[]; fiscal: FiscalRow[]; fechada: boolean; cancelada: boolean }) {
  const aprovados = orcs.filter((o) => o.escolhido);
  const { itens } = useAnexosOs(os.id);
  const perfis = usePerfisFornecedor();
  const perfilDe = (nome: string) => (perfis.data ?? []).find((p) => chaveNome(p.nome) === chaveNome(nome)) ?? null;
  // Valor da ordem de compra = itens aprovados desse fornecedor com o desconto/frete da OC (parcial ou completo).
  const ocDe = (o: OrcamentoRow): OcRef => {
    const its = (itens.data ?? []).filter((i) => i.orcamento_id === o.id);
    if (!its.length) return { fornecedor: o.fornecedor, cnpj: o.cnpj, valor_pecas: o.valor_pecas, valor_servicos: o.valor_servicos, valor_total: o.valor_total };
    const t = totaisOrdemCompra(its, o.oc_desconto, o.oc_frete);
    return { fornecedor: o.fornecedor, cnpj: o.cnpj, valor_pecas: t.pecas, valor_servicos: t.servicos, valor_total: t.total };
  };
  if (!aprovados.length) return null;
  const custo = custoFinalOs(aprovados.map((o) => ({ fornecedor: o.fornecedor, oc: ocDe(o), fiscal: fiscal.find((x) => x.orcamento_id === o.id) ?? null })));
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Receipt className="h-4 w-4 text-primary" />Nota fiscal, pagamento e garantia</h3>
      {aprovados.map((o) => <FiscalFornecedor key={o.id} os={os} orc={o} oc={ocDe(o)} f={fiscal.find((x) => x.orcamento_id === o.id) ?? null} fechada={fechada} cancelada={cancelada} perfil={perfilDe(o.fornecedor)} />)}
      <CustoFinalResumo custo={custo} os={os} />
    </section>
  );
}

function CustoFinalResumo({ custo, os }: { custo: ReturnType<typeof custoFinalOs>; os: OsRow }) {
  const gravado = os.custo_final_validado_em && os.custo_final != null;
  const ok = gravado || custo.validado;
  return (
    <div className={`rounded-md border p-2 text-sm ${ok ? "border-success/50 bg-success/10" : "border-warning/50 bg-warning/10"}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <b className="flex items-center gap-1">{ok ? <CheckCircle2 className="h-4 w-4 text-success" /> : <AlertTriangle className="h-4 w-4 text-warning" />}Custo final da O.S.</b>
        <span>Ordens de compra: <b>{brl(gravado ? os.custo_final_oc : custo.totalOc)}</b></span>
        <span>Notas fiscais: <b>{brl(gravado ? os.custo_final : custo.totalNf)}</b></span>
        {!gravado && custo.semNf === 0 && Math.abs(custo.diferenca) > 0.009 && <span>Diferença: <b>{brl(custo.diferenca)}</b></span>}
      </div>
      <p className="mt-1 text-xs">
        {gravado ? `Custo final validado e gravado na conclusão em ${new Date(os.custo_final_validado_em!).toLocaleString("pt-BR")}.`
          : custo.validado ? "Custo final validado: as notas conferem com as ordens de compra. Falta só concluir a O.S."
          : [custo.semNf ? `Falta a nota de ${custo.semNf} fornecedor(es).` : "", custo.divergentes ? `${custo.divergentes} fornecedor(es) com valor diferente da OC — confira a nota ou justifique a diferença.` : ""].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}

const dataIso = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const chave44 = (v: string | null | undefined) => { const d = (v ?? "").replace(/\D/g, ""); return d.length === 44 ? d : ""; };

function FiscalFornecedor({ os, orc, oc: ocBase, f, fechada, cancelada, perfil }: { os: OsRow; orc: OrcamentoRow; oc: OcRef; f: FiscalRow | null; fechada: boolean; cancelada: boolean; perfil: PerfilFornecedor | null }) {
  const qc = useQueryClient();
  const hoje = new Date().toISOString().slice(0, 10);
  // Sem CNPJ na OC, confere com o CNPJ aprendido do fornecedor.
  const oc: OcRef = { ...ocBase, cnpj: cnpjReferencia(ocBase.cnpj, perfil) };
  const ns = (v: number | null | undefined) => (v != null ? String(v) : "");
  const vazio = () => ({
    nf_numero: f?.nf_numero ?? "", nf_serie: f?.nf_serie ?? "", nf_chave: f?.nf_chave ?? "", nf_emissao: f?.nf_emissao ?? "", nf_valor: ns(f?.nf_valor),
    nf2_numero: f?.nf2_numero ?? "", nf2_serie: f?.nf2_serie ?? "", nf2_chave: f?.nf2_chave ?? "", nf2_emissao: f?.nf2_emissao ?? "", nf2_valor: ns(f?.nf2_valor),
    pagamento_condicao: f?.pagamento_condicao ?? orc.condicao_pagamento ?? perfil?.pagamento_condicao ?? "", pagamento_vencimento: f?.pagamento_vencimento ?? "",
    pagamento_data: f?.pagamento_data ?? "", pagamento_forma: f?.pagamento_forma ?? "", pagamento_valor: ns(f?.pagamento_valor),
    g_pecas: ns(orc.garantia_pecas_dias ?? perfil?.garantia_pecas_dias), g_serv: ns(orc.garantia_servicos_dias ?? perfil?.garantia_servicos_dias),
    g_km: ns(orc.garantia_km ?? perfil?.garantia_km), g_obs: orc.garantia_obs ?? "", justif: f?.custo_justificativa ?? "",
  });
  type Form = ReturnType<typeof vazio>;
  const [x, setX] = useState<Form>(vazio);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState<"nf" | "comp" | null>(null);
  const refNf = useRef<HTMLInputElement>(null);
  const refComp = useRef<HTMLInputElement>(null);
  const lerNf = useServerFn(lerNotaFiscalOs);
  const [tipoNf, setTipoNf] = useState<TipoNf>("produto");
  const [achados, setAchados] = useState<Achado[] | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setX(vazio()), [orc.id]); // não zera os dados lidos quando a NF anexada cria a linha fiscal
  // Perfil aprendido chega depois: completa só os campos vazios (condição e garantia), sem apagar nada digitado ou lido.
  useEffect(() => {
    if (!perfil || fechada) return;
    setX((o) => ({ ...o,
      pagamento_condicao: o.pagamento_condicao || perfil.pagamento_condicao || "",
      g_pecas: o.g_pecas || ns(perfil.garantia_pecas_dias), g_serv: o.g_serv || ns(perfil.garantia_servicos_dias), g_km: o.g_km || ns(perfil.garantia_km) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orc.id, perfil?.pagamento_condicao, perfil?.garantia_pecas_dias, perfil?.garantia_servicos_dias, perfil?.garantia_km]);
  const st = statusPagamento(f, hoje);
  const so_pagamento = fechada && !cancelada;
  const int = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s) || 0)));
  const sugerido = tipoSugerido(perfil, f, oc);
  // Situação do custo deste fornecedor com o que está na tela (antes de salvar) — mesma regra da conclusão.
  const custoTela = custoFornecedor(oc, { nf_numero: x.nf_numero, nf_valor: nv(x.nf_valor), nf2_numero: x.nf2_numero, nf2_valor: nv(x.nf2_valor), custo_justificativa: x.justif });
  const temNota2 = !!(x.nf2_numero || x.nf2_valor || f?.nf2_arquivo_path);

  const linhaDe = (v: Form) => so_pagamento
    ? { pagamento_data: v.pagamento_data || null, pagamento_forma: t(v.pagamento_forma), pagamento_valor: nv(v.pagamento_valor) }
    : { fornecedor: orc.fornecedor, cnpj: orc.cnpj ?? f?.cnpj ?? null, oc_numero: orc.oc_numero, nf_numero: t(v.nf_numero), nf_serie: t(v.nf_serie), nf_chave: t(v.nf_chave)?.replace(/\D/g, "") || null,
        nf_emissao: v.nf_emissao || null, nf_valor: nv(v.nf_valor),
        nf2_numero: t(v.nf2_numero), nf2_serie: t(v.nf2_serie), nf2_chave: t(v.nf2_chave)?.replace(/\D/g, "") || null, nf2_emissao: v.nf2_emissao || null, nf2_valor: nv(v.nf2_valor),
        pagamento_condicao: t(v.pagamento_condicao), pagamento_vencimento: v.pagamento_vencimento || null,
        pagamento_data: v.pagamento_data || null, pagamento_forma: t(v.pagamento_forma), pagamento_valor: nv(v.pagamento_valor), custo_justificativa: t(v.justif) };
  const gravar = async (v: Form, extra: Partial<FiscalRow> = {}) => {
    const linha = { ...linhaDe(v), ...extra };
    return f ? supabase.from("manut_os_fiscal").update(linha).eq("id", f.id) : supabase.from("manut_os_fiscal").insert({ ...linha, os_id: os.id, orcamento_id: orc.id, fornecedor: orc.fornecedor });
  };
  const gravarGarantia = async (v: Form) => {
    if (fechada) return;
    const g = { garantia_pecas_dias: int(v.g_pecas), garantia_servicos_dias: int(v.g_serv), garantia_km: int(v.g_km), garantia_obs: t(v.g_obs) };
    if (g.garantia_pecas_dias !== orc.garantia_pecas_dias || g.garantia_servicos_dias !== orc.garantia_servicos_dias || g.garantia_km !== orc.garantia_km || g.garantia_obs !== orc.garantia_obs) {
      const r = await supabase.from("manut_os_orcamentos").update(g).eq("id", orc.id);
      if (r.error) throw new Error(r.error.message);
    }
  };
  /** Ensina o cadastro do fornecedor: CNPJ, como emite, condição e garantia — usado na próxima O.S. */
  const aprender = async (v: Form, nf: NotaFiscalSalva, extra: { cnpj?: string | null; lida?: boolean } = {}) => {
    const c = custoFornecedor(oc, nf);
    await supabase.rpc("manut_os_fornecedor_aprender_nf", { _nome: orc.fornecedor, _dados: {
      cnpj: extra.cnpj ?? orc.cnpj ?? null, nf_padrao: padraoEmissao(nf, oc), pagamento_condicao: t(v.pagamento_condicao),
      garantia_pecas_dias: v.g_pecas.trim() || null, garantia_servicos_dias: v.g_serv.trim() || null, garantia_km: v.g_km.trim() || null,
      lida: !!extra.lida, conferida: !!extra.lida && c.status === "confere",
    } });
    qc.invalidateQueries({ queryKey: ["manut-os-perfil-fornecedor"] });
  };
  const atualizar = () => { qc.invalidateQueries({ queryKey: ["manut-os-fiscal", os.id] }); qc.invalidateQueries({ queryKey: ["manut-os-orc", os.id] }); };

  const salvar = async () => {
    if (x.nf_chave.trim() && x.nf_chave.replace(/\D/g, "").length !== 44) return toast.error("A chave de acesso da NF-e tem 44 dígitos.");
    if (x.nf2_chave.trim() && x.nf2_chave.replace(/\D/g, "").length !== 44) return toast.error("A chave de acesso da nota complementar tem 44 dígitos.");
    setSalvando(true);
    try {
      const { error } = await gravar(x);
      if (error) throw new Error(error.message);
      await gravarGarantia(x);
      if (!so_pagamento) void aprender(x, { nf_numero: t(x.nf_numero), nf_valor: nv(x.nf_valor), nf_tipo: f?.nf_tipo, nf2_numero: t(x.nf2_numero), nf2_valor: nv(x.nf2_valor), nf2_tipo: f?.nf2_tipo });
      toast.success(`Dados fiscais de ${orc.fornecedor} salvos.`);
      atualizar();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao salvar."); }
    finally { setSalvando(false); }
  };

  /** Anexa a nota, lê os dados com IA e já lança tudo (número, emissão, valor, chave, vencimento), conferindo com a OC. */
  const anexarNota = async (file: File) => {
    const ext = (file.name.split(".").pop() ?? "pdf").toLowerCase();
    const path = `${os.id}/docs/${crypto.randomUUID()}-nota-fiscal.${ext}`;
    const up = await supabase.storage.from(BUCKET_OS).upload(path, file, { contentType: file.type || "application/pdf" });
    if (up.error) throw new Error(up.error.message);
    toast.info("Nota anexada. Lendo e lançando os dados…");
    let r: NfLida | null = null;
    try {
      const c = await readBmFile(file);
      r = await lerNf({ data: { fileName: file.name, tipo: tipoNf, text: c.text, images: c.images, dica: dicaLeitura(orc.fornecedor, perfil, oc) } });
    } catch (e) { toast.warning(e instanceof Error ? e.message : "Não consegui ler a nota. Preencha à mão."); }
    const vaga = vagaDaNota(f, tipoNf, oc);
    const cnpjLido = (r?.cnpj_emitente ?? "").replace(/\D/g, "");
    // CNPJ lido entra no cadastro só quando a OC não tem CNPJ e o emitente é o mesmo fornecedor.
    const cnpjNovo = !orc.cnpj && cnpjLido.length === 14 && (mesmoFornecedor(r?.emitente, orc.fornecedor) || (perfil?.cnpj ?? "").replace(/\D/g, "") === cnpjLido) ? r!.cnpj_emitente : null;
    const v: Form = { ...x };
    if (r) {
      if (vaga === 1) Object.assign(v, { nf_numero: r.numero ?? v.nf_numero, nf_serie: r.serie ?? v.nf_serie, nf_emissao: dataIso(r.emissao) || v.nf_emissao,
        nf_valor: r.valor_total != null ? String(r.valor_total) : v.nf_valor, nf_chave: chave44(r.chave) || v.nf_chave });
      else Object.assign(v, { nf2_numero: r.numero ?? v.nf2_numero, nf2_serie: r.serie ?? v.nf2_serie, nf2_emissao: dataIso(r.emissao) || v.nf2_emissao,
        nf2_valor: r.valor_total != null ? String(r.valor_total) : v.nf2_valor, nf2_chave: chave44(r.chave) || v.nf2_chave });
      if (vaga === 1 || !v.pagamento_vencimento) v.pagamento_vencimento = dataIso(r.vencimento) || v.pagamento_vencimento;
      if (r.condicao_pagamento && (vaga === 1 || !v.pagamento_condicao.trim())) v.pagamento_condicao = r.condicao_pagamento;
    }
    const extra: Partial<FiscalRow> = vaga === 1
      ? { nf_arquivo_path: path, nf_arquivo_nome: file.name, nf_tipo: tipoNf, nf_lida_ia: !!r }
      : { nf2_arquivo_path: path, nf2_arquivo_nome: file.name, nf2_tipo: tipoNf };
    if (cnpjNovo) extra.cnpj = cnpjNovo;
    const { error } = await gravar(v, extra);
    if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
    if (cnpjNovo && !fechada) await supabase.from("manut_os_orcamentos").update({ cnpj: cnpjNovo }).eq("id", orc.id);
    try { await gravarGarantia(v); } catch { /* garantia segue editável */ }
    setX(v);
    const nf: NotaFiscalSalva = { nf_numero: t(v.nf_numero), nf_valor: nv(v.nf_valor), nf_tipo: vaga === 1 ? tipoNf : f?.nf_tipo, nf2_numero: t(v.nf2_numero), nf2_valor: nv(v.nf2_valor), nf2_tipo: vaga === 2 ? tipoNf : f?.nf2_tipo, custo_justificativa: t(v.justif) };
    if (r) {
      const a = conferirNf(r, tipoNf, { ...oc, cnpj: oc.cnpj ?? cnpjNovo });
      if (vaga === 2) a.unshift({ nivel: "ok", texto: `Lançada como nota complementar (${tipoNf === "produto" ? "produto" : "serviço"}) — soma com a nota ${v.nf_numero || "principal"}.` });
      if (cnpjNovo) a.push({ nivel: "ok", texto: `CNPJ ${cnpjNovo} aprendido para ${orc.fornecedor}.` });
      const c = custoFornecedor(oc, nf);
      a.push(c.status === "confere" ? { nivel: "ok", texto: `Custo final de ${orc.fornecedor} validado: ${brl(c.nf)} = OC ${brl(c.oc)}.` }
        : c.status === "sem_nf" ? { nivel: "alerta", texto: "Faltam número ou valor da nota para validar o custo final." }
        : { nivel: c.status === "justificado" ? "alerta" : "erro", texto: `Notas somam ${brl(c.nf)} e a OC ${brl(c.oc)} (diferença ${brl(c.diferenca)}). ${c.status === "justificado" ? "Diferença justificada." : "Anexe a outra nota ou justifique a diferença."}` });
      setAchados(a);
      toast[c.status === "confere" ? "success" : "warning"](c.status === "confere" ? "Nota lançada e custo final conferido." : "Nota lançada. Confira a diferença indicada abaixo.");
    }
    void aprender(v, nf, { cnpj: cnpjNovo, lida: !!r });
    atualizar();
  };
  const anexar = async (qual: "nf" | "comp", files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setEnviando(qual);
    try {
      if (qual === "nf") await anexarNota(file);
      else {
        const ext = (file.name.split(".").pop() ?? "pdf").toLowerCase();
        const path = `${os.id}/pagamento/${crypto.randomUUID()}-comprovante.${ext}`;
        const up = await supabase.storage.from(BUCKET_OS).upload(path, file, { contentType: file.type || "application/pdf" });
        if (up.error) throw new Error(up.error.message);
        const { error } = await gravar(x, { comprovante_path: path, comprovante_nome: file.name });
        if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
        toast.success("Comprovante de pagamento anexado.");
        atualizar();
      }
    } catch (e) { toast.error(e instanceof Error ? `Não foi possível anexar: ${e.message}` : "Falha ao anexar."); }
    finally { setEnviando(null); const el = (qual === "nf" ? refNf : refComp).current; if (el) el.value = ""; }
  };
  const removerNota2 = async () => {
    if (!f) return;
    const { error } = await supabase.from("manut_os_fiscal").update({ nf2_numero: null, nf2_serie: null, nf2_chave: null, nf2_emissao: null, nf2_valor: null, nf2_arquivo_path: null, nf2_arquivo_nome: null, nf2_tipo: null }).eq("id", f.id);
    if (error) return toast.error(error.message);
    if (f.nf2_arquivo_path) await supabase.storage.from(BUCKET_OS).remove([f.nf2_arquivo_path]);
    setX((o) => ({ ...o, nf2_numero: "", nf2_serie: "", nf2_chave: "", nf2_emissao: "", nf2_valor: "" }));
    toast.success("Nota complementar removida.");
    atualizar();
  };
  const campo = (k: keyof Form, rot: string, props: { type?: string; ph?: string; travado?: boolean; cls?: string } = {}) => (
    <div className={props.cls}><Label htmlFor={`fx-${orc.id}-${k}`} className="text-xs">{rot}</Label>
      <Input id={`fx-${orc.id}-${k}`} className="h-8" type={props.type} placeholder={props.ph} disabled={cancelada || (props.travado ?? fechada)} value={x[k]} onChange={(e) => setX({ ...x, [k]: e.target.value })} /></div>
  );
  const rotTipo = (tp: string | null | undefined) => (tp === "produto" ? "NF de produto" : tp === "servico" ? "nota de serviço" : null);

  return (
    <div className="space-y-2 rounded-md border p-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <b>{orc.oc_numero ?? "OC"}</b><span>· {orc.fornecedor}</span>{(orc.cnpj || oc.cnpj) && <span className="text-xs text-muted-foreground">CNPJ {orc.cnpj ?? oc.cnpj}{!orc.cnpj ? " (aprendido)" : ""}</span>}
        <Badge variant={st === "pago" ? "default" : st === "vencido" ? "destructive" : "outline"}>{STATUS_PAGAMENTO_LABEL[st]}</Badge>
        {f?.nf_lida_ia && <Badge variant="secondary" className="gap-1"><Sparkles className="h-3 w-3" />Lançada automaticamente</Badge>}
        <span className="ml-auto text-xs text-muted-foreground">OC {brl(oc.valor_total)}</span>
      </div>
      {perfil && (perfil.nf_padrao || perfil.nf_lidas > 0) && !fechada && (
        <p className="flex items-start gap-1 text-xs text-muted-foreground"><Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
          <span>Aprendido{perfil.nf_lidas ? ` com ${perfil.nf_lidas} nota(s) (${perfil.nf_conferidas} conferida(s) de primeira)` : ""}: {perfil.nf_padrao ? PADRAO_LABEL[perfil.nf_padrao] : "sem padrão ainda"}{perfil.cnpj ? ` · CNPJ ${perfil.cnpj}` : ""}.</span></p>
      )}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        {campo("nf_numero", `Nº da ${rotTipo(f?.nf_tipo) ?? "NF / nota de serviço"}`)}{campo("nf_serie", "Série")}{campo("nf_emissao", "Emissão", { type: "date" })}{campo("nf_valor", "Valor da NF (R$)", { ph: "0,00" })}
        {campo("nf_chave", "Chave de acesso (44 dígitos)", { cls: "col-span-2" })}
      </div>
      {temNota2 && (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-dashed p-2 md:grid-cols-6">
          <p className="col-span-2 flex items-center gap-2 text-xs font-medium md:col-span-6">Nota complementar{rotTipo(f?.nf2_tipo) ? ` — ${rotTipo(f?.nf2_tipo)}` : ""}
            {f?.nf2_arquivo_path && <button type="button" className="flex items-center gap-1 text-primary underline" onClick={() => abrir(f.nf2_arquivo_path!)}><FileText className="h-3 w-3" />{f.nf2_arquivo_nome ?? "arquivo"}</button>}
            {!fechada && !cancelada && f && <button type="button" className="ml-auto flex items-center gap-1 text-destructive underline" onClick={removerNota2}><Trash2 className="h-3 w-3" />remover</button>}</p>
          {campo("nf2_numero", "Nº da nota")}{campo("nf2_serie", "Série")}{campo("nf2_emissao", "Emissão", { type: "date" })}{campo("nf2_valor", "Valor (R$)", { ph: "0,00" })}
          {campo("nf2_chave", "Chave de acesso", { cls: "col-span-2" })}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        {campo("pagamento_condicao", "Condição de pagamento", { cls: "col-span-2", ph: "Ex.: boleto 28 dias" })}{campo("pagamento_vencimento", "Vencimento", { type: "date" })}
        {campo("pagamento_data", "Pago em", { type: "date", travado: false })}{campo("pagamento_forma", "Forma", { ph: "PIX / boleto / TED", travado: false })}{campo("pagamento_valor", "Valor pago (R$)", { ph: "0,00", travado: false })}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        {campo("g_pecas", "Garantia peças (dias)", { type: "number", ph: "0 = sem garantia" })}{campo("g_serv", "Garantia serviços (dias)", { type: "number", ph: "0 = sem garantia" })}
        {campo("g_km", "Garantia (km)", { type: "number" })}{campo("g_obs", "Condições da garantia", { cls: "col-span-2 md:col-span-3", ph: "Ex.: 90 dias ou 10.000 km, o que vier primeiro" })}
      </div>
      {(custoTela.status === "divergente" || custoTela.status === "justificado") && (
        <div className="rounded-md border border-warning/50 bg-warning/10 p-2">
          <p className="text-xs">Notas somam <b>{brl(custoTela.nf)}</b> e a ordem de compra <b>{brl(custoTela.oc)}</b> — diferença de <b>{brl(custoTela.diferenca)}</b>. Anexe a outra nota (produto ou serviço) ou justifique para concluir a O.S.</p>
          {campo("justif", "Justificativa da diferença (mín. 10 letras)", { ph: "Ex.: desconto à vista concedido na nota" })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {f?.nf_arquivo_path && <Button size="sm" variant="ghost" className="h-7" onClick={() => abrir(f.nf_arquivo_path!)}><FileText className="mr-1 h-3 w-3" />{f.nf_arquivo_nome ?? "Nota fiscal"}</Button>}
        {f?.comprovante_path && <Button size="sm" variant="ghost" className="h-7" onClick={() => abrir(f.comprovante_path!)}><BadgeCheck className="mr-1 h-3 w-3" />{f.comprovante_nome ?? "Comprovante"}</Button>}
        {!cancelada && <>
          <input ref={refNf} type="file" accept="application/pdf,image/*,.xml" className="hidden" aria-label={`Anexar nota fiscal de ${orc.fornecedor}`} onChange={(e) => anexar("nf", e.target.files)} />
          <input ref={refComp} type="file" accept="application/pdf,image/*" className="hidden" aria-label={`Anexar comprovante de ${orc.fornecedor}`} onChange={(e) => anexar("comp", e.target.files)} />
          {!fechada && (["produto", "servico"] as const).map((tp) => <Button key={tp} size="sm" variant={tp === sugerido ? "default" : "outline"} className="h-7" disabled={!!enviando} title={tp === sugerido ? "Sugerido pelo que já foi lançado e pelo hábito do fornecedor" : undefined} onClick={() => { setTipoNf(tp); refNf.current?.click(); }}>{enviando === "nf" && tipoNf === tp ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}{tp === "produto" ? "Anexar NF de produto" : "Anexar NF de serviço"}</Button>)}
          <Button size="sm" variant="outline" className="h-7" disabled={!!enviando} onClick={() => refComp.current?.click()}>{enviando === "comp" ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}Anexar comprovante</Button>
          <Button size="sm" variant={so_pagamento ? "default" : "outline"} className="ml-auto h-7" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}{so_pagamento ? "Registrar pagamento" : "Salvar alterações"}</Button>
        </>}
      </div>
      {!fechada && !cancelada && !f?.nf_numero && <p className="text-xs text-muted-foreground">Ao anexar, a nota é lida e lançada sozinha e conferida com a OC. Os campos continuam editáveis.</p>}
      {achados && <ul className="space-y-0.5 rounded-md bg-muted/50 p-2 text-xs">{achados.map((a, i) => <li key={i} className={a.nivel === "ok" ? "text-success" : a.nivel === "erro" ? "text-destructive" : "text-warning"}>{a.nivel === "ok" ? "✓" : "⚠"} {a.texto}</li>)}</ul>}
      {f?.pagamento_vencimento && <p className="text-xs text-muted-foreground">Vencimento {dataBr(f.pagamento_vencimento)}{f.pagamento_data ? ` · pago em ${dataBr(f.pagamento_data)}${f.pagamento_valor != null ? ` (${brl(f.pagamento_valor)})` : ""}` : ""}</p>}
    </div>
  );
}

/** Parecer técnico de aceite (sem restrição, com ressalva ou reprovado). */
export function AceiteTecnicoOs({ os, fechada, sugestaoNome }: { os: OsRow; fechada: boolean; sugestaoNome: string }) {
  const qc = useQueryClient();
  const [p, setP] = useState(os.aceite_parecer ?? "");
  const [obs, setObs] = useState(os.aceite_obs ?? "");
  const [por, setPor] = useState(os.aceite_por ?? sugestaoNome);
  const [salvando, setSalvando] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setP(os.aceite_parecer ?? ""); setObs(os.aceite_obs ?? ""); setPor(os.aceite_por ?? sugestaoNome); }, [os.id]);
  const salvar = async () => {
    if (!p) return toast.error("Escolha o parecer.");
    if (!por.trim()) return toast.error("Informe quem deu o aceite.");
    setSalvando(true);
    const { error } = await supabase.from("manut_os").update({ aceite_parecer: p as never, aceite_obs: t(obs), aceite_por: por.trim(), aceite_em: new Date().toISOString() }).eq("id", os.id);
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success("Parecer de aceite registrado.");
    qc.invalidateQueries({ queryKey: ["manut-os"] });
  };
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><BadgeCheck className="h-4 w-4 text-primary" />Aceite técnico</h3>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div><Label htmlFor="ac-p">Parecer</Label>
          <Select disabled={fechada} value={p || undefined} onValueChange={setP}><SelectTrigger id="ac-p" className="h-9"><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>{Object.entries(PARECER_LABEL).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
        <div><Label htmlFor="ac-por">Aceite dado por</Label><Input id="ac-por" disabled={fechada} value={por} onChange={(e) => setPor(e.target.value)} /></div>
        <div className="text-xs text-muted-foreground md:pt-6">{os.aceite_em ? `Registrado em ${new Date(os.aceite_em).toLocaleString("pt-BR")}` : "Ainda sem parecer."}</div>
        <div className="md:col-span-3"><div className="flex items-center justify-between gap-2"><Label htmlFor="ac-obs">{p === "aprovado_ressalva" ? "Ressalva / pendência (obrigatória)" : p === "reprovado" ? "Motivo da reprovação" : "Observações do aceite"}</Label>
          <BotaoIaOs osId={os.id} campo="aceite_obs" disabled={fechada} atual={obs} onTexto={setObs} extra={[p ? `Parecer escolhido: ${PARECER_LABEL[p as Parecer]}` : "Parecer ainda não escolhido", por && `Aceite dado por: ${por}`].filter(Boolean).join("\n")} /></div>
          <Textarea id="ac-obs" disabled={fechada} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: serviço conferido em teste de rodagem de 5 km, sem ruídos" /></div>
      </div>
      {!fechada && <div className="flex justify-end"><Button size="sm" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Registrar parecer</Button></div>}
      {fechada && os.aceite_parecer && <p className="text-sm"><b>{PARECER_LABEL[os.aceite_parecer as Parecer]}</b>{os.aceite_por ? ` — ${os.aceite_por}` : ""}{os.aceite_obs ? `: ${os.aceite_obs}` : ""}</p>}
    </section>
  );
}

export const rotuloLocal = (l: string | null | undefined) => (l ? LOCAL_LABEL[l as LocalExecucao] ?? l : "—");
