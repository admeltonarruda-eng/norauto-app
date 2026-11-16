// Conformidade da O.S. (preventiva e corretiva): identificação do ativo e rateio, responsabilidade contratual,
// local de execução/autorização do locador, alçada, nota fiscal/pagamento/garantia por fornecedor e aceite técnico.
// Regras em @/lib/os-conformidade; o banco confere as mesmas pendências ao concluir.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, FileText, Landmark, Loader2, Receipt, Scale, Upload } from "lucide-react";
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
import { conferirNf, type Achado, type TipoNf } from "@/lib/nf-os";
import type { OsRow, VeiculoRow } from "./shared";

export { identificacaoAtivo };

export type FiscalRow = {
  id: string; os_id: string; orcamento_id: string | null; fornecedor: string; cnpj: string | null; oc_numero: string | null;
  nf_numero: string | null; nf_serie: string | null; nf_chave: string | null; nf_emissao: string | null; nf_valor: number | null;
  nf_arquivo_path: string | null; nf_arquivo_nome: string | null; pagamento_condicao: string | null; pagamento_vencimento: string | null;
  pagamento_data: string | null; pagamento_forma: string | null; pagamento_valor: number | null; comprovante_path: string | null; comprovante_nome: string | null;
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
      return (data ?? []).map((f) => ({ ...f, nf_valor: f.nf_valor == null ? null : Number(f.nf_valor), pagamento_valor: f.pagamento_valor == null ? null : Number(f.pagamento_valor) })) as FiscalRow[];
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
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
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
      </DialogContent>
    </Dialog>
  );
}

/** Nota fiscal, pagamento e garantia de cada fornecedor aprovado (uma linha por ordem de compra). */
export function FiscalGarantiaOs({ os, orcs, fiscal, fechada, cancelada }: { os: OsRow; orcs: OrcamentoRow[]; fiscal: FiscalRow[]; fechada: boolean; cancelada: boolean }) {
  const aprovados = orcs.filter((o) => o.escolhido);
  const { itens } = useAnexosOs(os.id);
  // Valor da ordem de compra = itens aprovados desse fornecedor com o desconto/frete da OC (parcial ou completo).
  const ocDe = (o: OrcamentoRow): OcRef => {
    const its = (itens.data ?? []).filter((i) => i.orcamento_id === o.id);
    if (!its.length) return { fornecedor: o.fornecedor, cnpj: o.cnpj, valor_pecas: o.valor_pecas, valor_servicos: o.valor_servicos, valor_total: o.valor_total };
    const t = totaisOrdemCompra(its, o.oc_desconto, o.oc_frete);
    return { fornecedor: o.fornecedor, cnpj: o.cnpj, valor_pecas: t.pecas, valor_servicos: t.servicos, valor_total: t.total };
  };
  if (!aprovados.length) return null;
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Receipt className="h-4 w-4 text-primary" />Nota fiscal, pagamento e garantia</h3>
      {aprovados.map((o) => <FiscalFornecedor key={o.id} os={os} orc={o} oc={ocDe(o)} f={fiscal.find((x) => x.orcamento_id === o.id) ?? null} fechada={fechada} cancelada={cancelada} />)}
    </section>
  );
}

function FiscalFornecedor({ os, orc, oc, f, fechada, cancelada }: { os: OsRow; orc: OrcamentoRow; oc: OcRef; f: FiscalRow | null; fechada: boolean; cancelada: boolean }) {
  const qc = useQueryClient();
  const hoje = new Date().toISOString().slice(0, 10);
  const vazio = () => ({
    nf_numero: f?.nf_numero ?? "", nf_serie: f?.nf_serie ?? "", nf_chave: f?.nf_chave ?? "", nf_emissao: f?.nf_emissao ?? "", nf_valor: f?.nf_valor != null ? String(f.nf_valor) : "",
    pagamento_condicao: f?.pagamento_condicao ?? orc.condicao_pagamento ?? "", pagamento_vencimento: f?.pagamento_vencimento ?? "",
    pagamento_data: f?.pagamento_data ?? "", pagamento_forma: f?.pagamento_forma ?? "", pagamento_valor: f?.pagamento_valor != null ? String(f.pagamento_valor) : "",
    g_pecas: orc.garantia_pecas_dias != null ? String(orc.garantia_pecas_dias) : "", g_serv: orc.garantia_servicos_dias != null ? String(orc.garantia_servicos_dias) : "",
    g_km: orc.garantia_km != null ? String(orc.garantia_km) : "", g_obs: orc.garantia_obs ?? "",
  });
  const [x, setX] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState<"nf" | "comp" | null>(null);
  const refNf = useRef<HTMLInputElement>(null);
  const refComp = useRef<HTMLInputElement>(null);
  const lerNf = useServerFn(lerNotaFiscalOs);
  const [tipoNf, setTipoNf] = useState<TipoNf>("produto");
  const [achados, setAchados] = useState<Achado[] | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setX(vazio()), [orc.id]); // não zera os dados lidos quando a NF anexada cria a linha fiscal
  const st = statusPagamento(f, hoje);
  const so_pagamento = fechada && !cancelada;
  const int = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s) || 0)));

  const gravar = async (extra: Partial<FiscalRow> = {}) => {
    const base = so_pagamento
      ? { pagamento_data: x.pagamento_data || null, pagamento_forma: t(x.pagamento_forma), pagamento_valor: nv(x.pagamento_valor) }
      : { fornecedor: orc.fornecedor, cnpj: orc.cnpj, oc_numero: orc.oc_numero, nf_numero: t(x.nf_numero), nf_serie: t(x.nf_serie), nf_chave: t(x.nf_chave)?.replace(/\D/g, "") || null,
          nf_emissao: x.nf_emissao || null, nf_valor: nv(x.nf_valor), pagamento_condicao: t(x.pagamento_condicao), pagamento_vencimento: x.pagamento_vencimento || null,
          pagamento_data: x.pagamento_data || null, pagamento_forma: t(x.pagamento_forma), pagamento_valor: nv(x.pagamento_valor) };
    const linha = { ...base, ...extra };
    return f ? supabase.from("manut_os_fiscal").update(linha).eq("id", f.id) : supabase.from("manut_os_fiscal").insert({ ...linha, os_id: os.id, orcamento_id: orc.id, fornecedor: orc.fornecedor });
  };
  const salvar = async () => {
    if (x.nf_chave.trim() && x.nf_chave.replace(/\D/g, "").length !== 44) return toast.error("A chave de acesso da NF-e tem 44 dígitos.");
    setSalvando(true);
    try {
      const { error } = await gravar();
      if (error) throw new Error(error.message);
      if (!fechada) {
        const g = { garantia_pecas_dias: int(x.g_pecas), garantia_servicos_dias: int(x.g_serv), garantia_km: int(x.g_km), garantia_obs: t(x.g_obs) };
        if (g.garantia_pecas_dias !== orc.garantia_pecas_dias || g.garantia_servicos_dias !== orc.garantia_servicos_dias || g.garantia_km !== orc.garantia_km || g.garantia_obs !== orc.garantia_obs) {
          const r = await supabase.from("manut_os_orcamentos").update(g).eq("id", orc.id);
          if (r.error) throw new Error(r.error.message);
        }
      }
      toast.success(`Dados fiscais de ${orc.fornecedor} salvos.`);
      qc.invalidateQueries({ queryKey: ["manut-os-fiscal", os.id] });
      qc.invalidateQueries({ queryKey: ["manut-os-orc", os.id] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao salvar."); }
    finally { setSalvando(false); }
  };
  const anexar = async (qual: "nf" | "comp", files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setEnviando(qual);
    try {
      const ext = (file.name.split(".").pop() ?? "pdf").toLowerCase();
      const path = `${os.id}/${qual === "nf" ? "docs" : "pagamento"}/${crypto.randomUUID()}-${qual === "nf" ? "nota-fiscal" : "comprovante"}.${ext}`;
      const up = await supabase.storage.from(BUCKET_OS).upload(path, file, { contentType: file.type || "application/pdf" });
      if (up.error) throw new Error(up.error.message);
      const { error } = await gravar(qual === "nf" ? { nf_arquivo_path: path, nf_arquivo_nome: file.name } : { comprovante_path: path, comprovante_nome: file.name });
      if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
      toast.success(qual === "nf" ? "Nota fiscal anexada. Lendo os dados…" : "Comprovante de pagamento anexado.");
      if (qual === "nf") {
        try {
          const c = await readBmFile(file);
          const r = await lerNf({ data: { fileName: file.name, tipo: tipoNf, text: c.text, images: c.images } });
          const d = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
          setX((o) => ({ ...o, nf_numero: r.numero ?? o.nf_numero, nf_serie: r.serie ?? o.nf_serie, nf_emissao: d(r.emissao) || o.nf_emissao,
            nf_valor: r.valor_total != null ? String(r.valor_total) : o.nf_valor, nf_chave: (r.chave ?? "").replace(/\D/g, "").length === 44 ? r.chave!.replace(/\D/g, "") : o.nf_chave,
            pagamento_vencimento: d(r.vencimento) || o.pagamento_vencimento, pagamento_condicao: r.condicao_pagamento ?? o.pagamento_condicao }));
          const a = conferirNf(r, tipoNf, oc);
          setAchados(a);
          toast[a.some((i) => i.nivel === "erro") ? "warning" : "success"]("Nota lida. Confira os campos e clique em Salvar.");
        } catch (e) { toast.warning(e instanceof Error ? e.message : "Não consegui ler a nota. Preencha à mão."); }
      }
      qc.invalidateQueries({ queryKey: ["manut-os-fiscal", os.id] });
    } catch (e) { toast.error(e instanceof Error ? `Não foi possível anexar: ${e.message}` : "Falha ao anexar."); }
    finally { setEnviando(null); (qual === "nf" ? refNf : refComp).current!.value = ""; }
  };
  const campo = (k: keyof typeof x, rot: string, props: { type?: string; ph?: string; travado?: boolean; cls?: string } = {}) => (
    <div className={props.cls}><Label htmlFor={`fx-${orc.id}-${k}`} className="text-xs">{rot}</Label>
      <Input id={`fx-${orc.id}-${k}`} className="h-8" type={props.type} placeholder={props.ph} disabled={cancelada || (props.travado ?? fechada)} value={x[k]} onChange={(e) => setX({ ...x, [k]: e.target.value })} /></div>
  );

  return (
    <div className="space-y-2 rounded-md border p-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <b>{orc.oc_numero ?? "OC"}</b><span>· {orc.fornecedor}</span>{orc.cnpj && <span className="text-xs text-muted-foreground">CNPJ {orc.cnpj}</span>}
        <Badge variant={st === "pago" ? "default" : st === "vencido" ? "destructive" : "outline"}>{STATUS_PAGAMENTO_LABEL[st]}</Badge>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        {campo("nf_numero", "Nº da NF / nota de serviço")}{campo("nf_serie", "Série")}{campo("nf_emissao", "Emissão", { type: "date" })}{campo("nf_valor", "Valor da NF (R$)", { ph: "0,00" })}
        {campo("nf_chave", "Chave de acesso (44 dígitos)", { cls: "col-span-2" })}
        {campo("pagamento_condicao", "Condição de pagamento", { cls: "col-span-2", ph: "Ex.: boleto 28 dias" })}{campo("pagamento_vencimento", "Vencimento", { type: "date" })}
        {campo("pagamento_data", "Pago em", { type: "date", travado: false })}{campo("pagamento_forma", "Forma", { ph: "PIX / boleto / TED", travado: false })}{campo("pagamento_valor", "Valor pago (R$)", { ph: "0,00", travado: false })}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        {campo("g_pecas", "Garantia peças (dias)", { type: "number", ph: "0 = sem garantia" })}{campo("g_serv", "Garantia serviços (dias)", { type: "number", ph: "0 = sem garantia" })}
        {campo("g_km", "Garantia (km)", { type: "number" })}{campo("g_obs", "Condições da garantia", { cls: "col-span-2 md:col-span-3", ph: "Ex.: 90 dias ou 10.000 km, o que vier primeiro" })}
      </div>
      {!achados && f?.nf_valor != null && Math.abs(f.nf_valor - oc.valor_total) > 0.009 && Math.abs(f.nf_valor - oc.valor_pecas) > 0.009 && Math.abs(f.nf_valor - oc.valor_servicos) > 0.009 &&
        <p className="text-xs text-warning">Valor da NF difere da ordem de compra ({brl(oc.valor_total)}) em {brl(f.nf_valor - oc.valor_total)}.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {f?.nf_arquivo_path && <Button size="sm" variant="ghost" className="h-7" onClick={() => abrir(f.nf_arquivo_path!)}><FileText className="mr-1 h-3 w-3" />{f.nf_arquivo_nome ?? "Nota fiscal"}</Button>}
        {f?.comprovante_path && <Button size="sm" variant="ghost" className="h-7" onClick={() => abrir(f.comprovante_path!)}><BadgeCheck className="mr-1 h-3 w-3" />{f.comprovante_nome ?? "Comprovante"}</Button>}
        {!cancelada && <>
          <input ref={refNf} type="file" accept="application/pdf,image/*,.xml" className="hidden" aria-label={`Anexar nota fiscal de ${orc.fornecedor}`} onChange={(e) => anexar("nf", e.target.files)} />
          <input ref={refComp} type="file" accept="application/pdf,image/*" className="hidden" aria-label={`Anexar comprovante de ${orc.fornecedor}`} onChange={(e) => anexar("comp", e.target.files)} />
          {!fechada && (["produto", "servico"] as const).map((tp) => <Button key={tp} size="sm" variant="outline" className="h-7" disabled={!!enviando} onClick={() => { setTipoNf(tp); refNf.current?.click(); }}>{enviando === "nf" && tipoNf === tp ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}{tp === "produto" ? "Anexar NF de produto" : "Anexar NF de serviço"}</Button>)}
          <Button size="sm" variant="outline" className="h-7" disabled={!!enviando} onClick={() => refComp.current?.click()}>{enviando === "comp" ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}Anexar comprovante</Button>
          <Button size="sm" className="ml-auto h-7" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}{so_pagamento ? "Registrar pagamento" : "Salvar"}</Button>
        </>}
      </div>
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
