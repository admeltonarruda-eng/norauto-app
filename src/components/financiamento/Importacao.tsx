import { Status } from "@/components/dados/StatusPill";
import { useMemo, useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, FileUp, Loader2, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { readBmFile, readPdfLines } from "@/lib/bm-file-reader";
import { CONCILIACAO_LABEL, DIVERGENCIA_LABEL, ACAO_LABEL } from "@/lib/financiamento";
import {
  aplicarAprendizado, CAMPO_LABEL, empresaPorCnpj, CAMPOS_DATA, CAMPOS_INTEIROS, CAMPOS_MOEDA, CAMPOS_PERCENTUAIS, CONFIANCA_LABEL, detectarLayout, lerExtratoItauFiname, normCredor,
  type AtivoLido, type CamposContrato, type Confianca, type GarantiaLida, type LeituraDocumento,
} from "@/lib/financiamento-leitura";
import { dicasDoLayout, montarConfirmacao, sugerirContrato, valoresDe, type Existente, type Valores } from "@/lib/financiamento-importacao";
import { lerDocumentoFinanciamento } from "@/lib/financiamento.functions";
import { separarChassis, vincularFrota, type VeiculoFrota } from "@/lib/financiamento-frota";
import { duplicidadesDaImportacao, type Duplicidade } from "@/lib/financiamento-duplicidades";
import { useEmpresa } from "@/components/financeiro/dados";
import { brl, CONCILIACAO_TOM, dataBr, Pendencia, TIPO_ATIVO_LABEL, useCarteira, useInvalidarFinan, type ImportacaoRow } from "./dados";

const BUCKET = "financiamento-docs";
export const CONF_TOM: Record<Confianca, string> = { alta: "border-success/40 bg-success/10 text-success", media: "border-warning/40 bg-warning/15 text-warning-foreground", baixa: "border-destructive/40 bg-destructive/10 text-destructive" };

async function sha256(file: Blob) {
  const h = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function useCredores() {
  return useQuery({ queryKey: ["finan-credores"], queryFn: async () => { const { data, error } = await supabase.from("fin_credores").select("*").order("nome"); if (error) throw error; return data ?? []; } });
}
/** Veículos da frota (chassi/placa) para ligar os bens na revisão — o banco repete a mesma regra ao gravar. */
export function useFrotaChassis() {
  return useQuery({ queryKey: ["finan-frota-chassis"], staleTime: 60_000, queryFn: async () => {
    const out: VeiculoFrota[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from("manut_veiculos").select("id, placa, chassi, renavam, ano_modelo, modelo").range(de, de + 999);
      if (error) throw error;
      out.push(...(data ?? []));
      if (!data || data.length < 1000) return out;
    }
  } });
}
type Layout = { confirmacoes?: number; corrigidos?: Record<string, number> } | null;

/** Etapas 1 e 2: upload + leitura assistida. Grava a leitura (status "lido") para revisão. */
export function useLerArquivo() {
  const ler = useServerFn(lerDocumentoFinanciamento);
  const credores = useCredores();
  const { empresa: empresaTela } = useEmpresa();
  return async (file: File, onEtapa: (t: string) => void): Promise<{ importacao: ImportacaoRow } | { duplicada: ImportacaoRow }> => {
    onEtapa("Conferindo se o arquivo já foi importado…");
    const hash = await sha256(file);
    const { data: dup } = await supabase.from("fin_financ_importacoes").select("*").eq("hash", hash).in("status", ["lido", "confirmado"]).maybeSingle();
    if (dup) return { duplicada: dup };
    const layoutDe = (codigo: string) => (credores.data?.find((c) => c.codigo === codigo)?.layout ?? null) as Layout;
    let leitura: LeituraDocumento | null = null;
    const pdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
    if (pdf) {
      onEtapa("Reconhecendo o modelo do documento…");
      const linhas = await readPdfLines(file, 12);
      if (detectarLayout(linhas) === "itau_finame_extrato") leitura = lerExtratoItauFiname(linhas);
    }
    if (!leitura) {
      onEtapa("Lendo o documento com IA (pode levar até 1 minuto)…");
      const conteudo = await readBmFile(file, { maxImagePages: 16 });
      const palpite = normCredor(file.name);
      leitura = await ler({ data: { fileName: file.name, text: conteudo.text, images: conteudo.images, tipo: "auto", dicas: dicasDoLayout(layoutDe(palpite)) } });
    }
    leitura = { ...leitura, campos: aplicarAprendizado(leitura.campos, layoutDe(normCredor(leitura.campos.credor.valor))) };
    onEtapa("Guardando o arquivo…");
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "pdf";
    const path = `importacoes/${hash}.${ext}`;
    // Caminho = hash do conteúdo: se já existe (reprocessamento), é o mesmo arquivo.
    const up = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (up.error && !/exist|duplicate/i.test(up.error.message)) throw new Error(`Não foi possível guardar o arquivo: ${up.error.message}`);
    const conf = Object.values(leitura.campos).reduce((a, c) => ({ ...a, [c.confianca]: (a[c.confianca] ?? 0) + (c.valor == null ? 0 : 1) }), {} as Record<string, number>);
    const { data, error } = await supabase.from("fin_financ_importacoes").insert({
      empresa: empresaPorCnpj(leitura.campos.cnpj_emitente.valor) ?? (empresaTela === "TODAS" ? null : empresaTela),
      tipo: leitura.tipo, arquivo_nome: file.name, arquivo_path: path, hash, leitor: leitura.leitor, status: "lido", contrato_numero: leitura.campos.numero.valor,
      credor_id: credores.data?.find((c) => c.codigo === normCredor(leitura.campos.credor.valor))?.id ?? null,
      leitura: leitura as unknown as Json, log: [{ em: new Date().toISOString(), evento: "lido", leitor: leitura.leitor, parcelas: leitura.parcelas.length, confianca: conf, avisos: leitura.avisos }] as unknown as Json,
    }).select("*").single();
    if (error) {
      if (error.code === "23505") { const { data: d2 } = await supabase.from("fin_financ_importacoes").select("*").eq("hash", hash).maybeSingle(); if (d2) return { duplicada: d2 }; }
      throw new Error(error.message);
    }
    return { importacao: data };
  };
}

const fmtCampo = (k: keyof CamposContrato, v: unknown) => {
  if (v == null) return "";
  if (CAMPOS_PERCENTUAIS.includes(k)) return String(Math.round(Number(v) * 1e8) / 1e6).replace(".", ",");
  if (CAMPOS_MOEDA.includes(k)) return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return String(v);
};
const parseCampo = (k: keyof CamposContrato, s: string): unknown => {
  const t = s.trim();
  if (!t) return null;
  if (CAMPOS_PERCENTUAIS.includes(k)) { const n = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n / 100 : null; }
  if (CAMPOS_MOEDA.includes(k)) { const n = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; }
  if (CAMPOS_INTEIROS.includes(k)) { const n = parseInt(t, 10); return Number.isFinite(n) ? n : null; }
  return t;
};
const GRUPOS: { titulo: string; campos: (keyof CamposContrato)[] }[] = [
  { titulo: "Identificação", campos: ["numero", "credor", "cnpj_emitente", "programa", "linha", "produto"] },
  { titulo: "Valores e datas", campos: ["valor_bem", "entrada", "valor_financiado", "data_emissao", "data_liberacao", "primeiro_encargo", "primeira_amortizacao", "vencimento_final"] },
  { titulo: "Prazo e taxas", campos: ["carencia_meses", "amortizacao_meses", "qtd_parcelas", "sistema", "indexador", "custo_financeiro", "taxa_agente_aa", "taxa_repasse_aa", "taxa_total_aa"] },
  { titulo: "Custos, mora e saldo", campos: ["iof", "tac", "tarifas", "multa_pct", "mora_am_pct", "conta_debito", "forma_pagamento", "saldo_banco", "saldo_banco_em"] },
];

/** Etapas 3 e 4: revisão obrigatória campo a campo e confirmação (grava tudo de uma vez). */
export function RevisaoImportacao({ imp, onFechar }: { imp: ImportacaoRow; onFechar: () => void }) {
  const lida = imp.leitura as unknown as LeituraDocumento;
  const [tipoDoc, setTipoDoc] = useState<LeituraDocumento["tipo"]>(lida.tipo);
  const leitura = useMemo(() => ({ ...lida, tipo: tipoDoc }), [lida, tipoDoc]);
  const { todos: contratos, todasImportacoes, tol, empresa: empresaTela } = useCarteira();
  const credores = useCredores();
  const inval = useInvalidarFinan();
  const navigate = useNavigate();
  const [valores, setValores] = useState<Valores>(() => valoresDe(leitura.campos));
  const [texto, setTexto] = useState<Record<string, string>>(() => Object.fromEntries((Object.keys(CAMPO_LABEL) as (keyof CamposContrato)[]).map((k) => [k, fmtCampo(k, leitura.campos[k].valor)])));
  const [ativos, setAtivos] = useState<AtivoLido[]>(() => separarChassis(leitura.ativos));
  const frota = useFrotaChassis();
  const vinculados = useMemo(() => vincularFrota(ativos, frota.data ?? []), [ativos, frota.data]);
  const [garantias] = useState<GarantiaLida[]>(leitura.garantias);
  const [etapa, setEtapa] = useState<"revisao" | "confirmacao">("revisao");
  const [gravando, setGravando] = useState(false);

  const codigo = normCredor(valores.credor);
  const credorRow = credores.data?.find((c) => c.codigo === codigo);
  const existenteVm = contratos.find((c) => c.row.credor?.codigo === codigo && c.numero === valores.numero) ?? null;
  const existente: Existente | null = existenteVm && {
    id: existenteVm.id, valorFinanciado: existenteVm.valorFinanciado, dataLiberacao: existenteVm.dataLiberacao, taxaAgenteAa: existenteVm.row.taxa_agente_aa, taxaRepasseAa: existenteVm.row.taxa_repasse_aa,
    taxaTotalAa: existenteVm.row.taxa_total_aa, base: existenteVm.row.base_dias as Existente["base"], sistema: existenteVm.sistema, qtdParcelas: existenteVm.qtdParcelas ?? null, amortizacaoMeses: existenteVm.amortizacaoMeses ?? null,
    tarifas: existenteVm.tarifas ?? null, tac: existenteVm.tac ?? null, iof: existenteVm.iof ?? null, valorBem: existenteVm.valorBem ?? null, entrada: existenteVm.entrada ?? null,
    temParcelasDoExtrato: existenteVm.parcelas.length > 0 && leitura.tipo === "contrato", ativos: existenteVm.ativos,
  };
  const sugestao = existenteVm ? null : sugerirContrato(valores, contratos.map((c) => ({ id: c.id, numero: c.numero, credorCodigo: c.row.credor?.codigo ?? null, valorFinanciado: c.valorFinanciado, vencimentoFinal: c.resumo.vencimentoFinal, dataLiberacao: c.dataLiberacao })));
  const empresaCnpj = empresaPorCnpj(valores.cnpj_emitente);
  const [empresa, setEmpresa] = useState<string>(() => existenteVm?.empresa ?? imp.empresa ?? empresaPorCnpj(lida.campos.cnpj_emitente.valor) ?? (empresaTela === "TODAS" ? "" : empresaTela));
  const empresaFinal = existenteVm?.empresa ?? empresa;
  const conf0 = useMemo(() => montarConfirmacao({ leitura, revisado: valores, ativos: vinculados.map((x) => x.ativo), garantias, existente, credorNome: credorRow?.nome ?? valores.credor, tol }), [leitura, valores, vinculados, garantias, existente, credorRow, tol]);

  const conf = useMemo(() => ({ ...conf0, payload: { ...conf0.payload, empresa: empresaFinal || null } as Record<string, unknown> }), [conf0, empresaFinal]);
  const codigoDe = (id: string | null) => credores.data?.find((c) => c.id === id)?.codigo ?? null;
  const duplicidades: Duplicidade[] = useMemo(() => duplicidadesDaImportacao({
    impId: imp.id, hash: imp.hash, tipo: tipoDoc, credor: valores.credor, numero: valores.numero, periodoRef: (conf0.payload.periodo_ref as string | null) ?? null,
    valorFinanciado: valores.valor_financiado, dataLiberacao: valores.data_liberacao, contratoExistenteId: existenteVm?.id ?? null,
    ativos: vinculados.map((x) => x.ativo), parcelas: conf0.parcelas,
    contratos: contratos.map((c) => ({ id: c.id, numero: c.numero, credorCodigo: c.row.credor?.codigo ?? null, empresa: c.empresa, valorFinanciado: c.valorFinanciado, dataLiberacao: c.dataLiberacao, ativos: c.ativos })),
    importacoes: todasImportacoes.map((i) => ({ ...i, credor_codigo: codigoDe(i.credor_id) ?? (i.credor_lido ? normCredor(i.credor_lido) : null) })),
  }), [imp.id, imp.hash, tipoDoc, valores, conf0, existenteVm, vinculados, contratos, todasImportacoes, credores.data]);
  const bloqueios = duplicidades.filter((d) => d.nivel === "bloqueio");

  const mudar = (k: keyof CamposContrato, s: string) => { setTexto((o) => ({ ...o, [k]: s })); setValores((o) => ({ ...o, [k]: parseCampo(k, s) }) as Valores); };
  const faltando: string[] = (["numero", "credor", "valor_financiado"] as const).filter((k) => valores[k] == null || valores[k] === "").map((k) => CAMPO_LABEL[k]);
  if (!empresaFinal) faltando.push("Empresa (NRT ou LOG)");

  const confirmar = async () => {
    setGravando(true);
    try {
      if (bloqueios.length) throw new Error(bloqueios[0].motivo);
      if (imp.empresa !== empresaFinal) await supabase.from("fin_financ_importacoes").update({ empresa: empresaFinal }).eq("id", imp.id);
      const { data, error } = await supabase.rpc("fin_financ_confirmar_importacao", { _importacao: imp.id, _p: conf.payload as unknown as Json });
      if (error) throw new Error(error.code === "23505" ? "Este contrato já tem um documento deste tipo e período confirmado." : error.message);
      toast.success(`Importação confirmada${conf.correcoes.length ? ` — ${conf.correcoes.length} correção(ões) registradas` : ""}.`);
      await inval();
      onFechar();
      navigate({ to: "/financiamento/contrato/$id", params: { id: data as string } });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao confirmar."); }
    finally { setGravando(false); }
  };
  const faixas = conf.parcelas.reduce((a, p) => ({ ...a, [p.conciliacao]: (a[p.conciliacao] ?? 0) + 1 }), {} as Record<string, number>);

  return (
    <Card className="space-y-4 p-4">
      <Etapas atual={etapa === "revisao" ? 3 : 4} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">{imp.arquivo_nome}</h3>
          <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <NativeSelect aria-label="Tipo do documento" className="rounded border bg-background px-1 py-0.5 text-foreground" value={tipoDoc} onChange={(e) => setTipoDoc(e.target.value as LeituraDocumento["tipo"])}>
              <option value="contrato">Contrato</option><option value="extrato">Extrato de parcelas</option>
            </NativeSelect>
            <NativeSelect aria-label="Empresa do documento" disabled={!!existenteVm?.empresa} className={`rounded border bg-background px-1 py-0.5 text-foreground ${!empresaFinal ? "border-destructive" : ""}`} value={empresaFinal ?? ""} onChange={(e) => setEmpresa(e.target.value)}>
              <option value="">Empresa…</option><option value="NRT">NRT</option><option value="LOG">LOG</option>
            </NativeSelect>
            <span>· lido por {leitura.leitor === "ia" ? "leitura assistida (IA)" : "modelo reconhecido do banco"}{existenteVm ? ` · atualiza o contrato ${existenteVm.numero} já cadastrado` : " · contrato novo"}</span></p>
        </div>
        <Button variant="ghost" size="sm" onClick={onFechar}>Fechar</Button>
      </div>
      {sugestao && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 p-2 text-sm">
          <span>Este documento parece ser do contrato <span className="font-semibold">{sugestao.numero}</span>. {sugestao.motivo} O nº lido ({valores.numero}) fica registrado como correção.</span>
          <Button size="sm" onClick={() => mudar("numero", sugestao.numero)}>Vincular ao contrato {sugestao.numero}</Button>
        </div>
      )}
      {empresaCnpj && empresaFinal && empresaCnpj !== empresaFinal && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">O CNPJ do tomador ({valores.cnpj_emitente}) é da {empresaCnpj}, mas a empresa escolhida é {empresaFinal}. Confira antes de gravar.</div>}
      {existenteVm?.empresa && empresaTela !== "TODAS" && existenteVm.empresa !== empresaTela && <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">Este contrato já está cadastrado na {existenteVm.empresa}; o documento será gravado nele.</div>}
      <Duplicidades itens={duplicidades} />
      {leitura.avisos.length > 0 && <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">{leitura.avisos.map((a, i) => <p key={i}>• {a}</p>)}</div>}

      {etapa === "revisao" ? (
        <>
          {GRUPOS.map((g) => (
            <div key={g.titulo} className="space-y-2">
              <h4 className="text-sm font-semibold text-muted-foreground">{g.titulo}</h4>
              <div className="grid gap-2 md:grid-cols-2">
                {g.campos.map((k) => {
                  const c = leitura.campos[k];
                  const alterado = String(texto[k] ?? "") !== fmtCampo(k, c.valor);
                  return (
                    <div key={k} className="rounded-md border p-2">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor={`c-${k}`} className="text-xs">{CAMPO_LABEL[k]}</Label>
                        {alterado ? <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">Corrigido</Badge> : c.valor != null ? <Badge variant="outline" className={CONF_TOM[c.confianca]}>{CONFIANCA_LABEL[c.confianca]}</Badge> : <span className="text-xs text-muted-foreground">não encontrado</span>}
                      </div>
                      <Input id={`c-${k}`} className="mt-1 h-8" type={CAMPOS_DATA.includes(k) ? "date" : "text"} inputMode={CAMPOS_MOEDA.includes(k) || CAMPOS_PERCENTUAIS.includes(k) ? "decimal" : undefined} value={texto[k] ?? ""} onChange={(e) => mudar(k, e.target.value)} />
                      {c.trecho && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">Origem: <mark className="rounded bg-warning/20 px-0.5 text-foreground">{c.trecho}</mark></p>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Percentuais em % (ex.: 14,39). Valores em reais. No BNDES/FINAME a "remuneração do BNDES" é o repasse e a "remuneração do banco" é a taxa do agente.</p>

          <div className="space-y-2">
            <div className="flex items-center justify-between"><h4 className="text-sm font-semibold text-muted-foreground">Bens financiados ({ativos.length})</h4>
              <Button size="sm" variant="outline" onClick={() => setAtivos((a) => [...a, { tipo: null, descricao: null, marca: null, modelo: null, ano_fabricacao: null, ano_modelo: null, chassi: null, placa: null, renavam: null, nota_fiscal: null, valor_unitario: null, carroceria: null }])}><Plus className="mr-1 h-4 w-4" />Bem</Button></div>
            {existenteVm?.ativos.length ? <p className="text-sm text-muted-foreground">O contrato já tem {existenteVm.ativos.length} bem(ns) cadastrado(s); edite-os na ficha do contrato.</p> : null}
            {!existenteVm?.ativos.length && ativos.length === 0 && <Pendencia>Nenhum bem — o contrato entrará com pendência</Pendencia>}
            {!existenteVm?.ativos.length && ativos.map((a, i) => (
              <div key={i} className="grid gap-2 rounded-md border p-2 sm:grid-cols-6">
                {(["descricao", "placa", "chassi", "nota_fiscal", "valor_unitario"] as const).map((k) => {
                  const vx = vinculados[i];
                  const daFrota = !!vx?.vinculo.veiculo && (k === "placa" || k === "chassi");
                  const valor = daFrota ? vx.ativo[k] : a[k];
                  return (
                  <div key={k} className={k === "descricao" ? "sm:col-span-2" : ""}>
                    <Label className="text-xs">{{ descricao: "Descrição", placa: "Placa", chassi: "Chassi", nota_fiscal: "Nota fiscal", valor_unitario: "Valor (R$)" }[k]}{daFrota && <span className="ml-1 text-success">· da frota</span>}</Label>
                    <Input readOnly={daFrota} className={`h-8 ${k === "chassi" ? "px-1.5 font-mono text-2xs tracking-tight" : ""} ${daFrota ? "border-success/50 bg-success/5" : ["placa", "chassi", "nota_fiscal"].includes(k) && !valor ? "border-destructive" : ""}`} value={valor == null ? "" : String(valor)}
                      onChange={(e) => setAtivos((l) => l.map((x, j) => (j === i ? { ...x, [k]: k === "valor_unitario" ? (e.target.value ? Number(e.target.value.replace(/\./g, "").replace(",", ".")) : null) : e.target.value || null } : x)))} />
                  </div>
                  );
                })}
                <div className="flex items-end justify-between gap-1 sm:col-span-6">
                  <span className="text-xs text-muted-foreground">{[a.tipo && TIPO_ATIVO_LABEL[a.tipo], a.marca, a.modelo, a.carroceria].filter(Boolean).join(" · ")}
                    <VinculoFrota v={vinculados[i]?.vinculo} /></span>
                  <Button size="icon" variant="ghost" aria-label="Remover bem" onClick={() => setAtivos((l) => l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </div>
          {garantias.length > 0 && <div className="text-sm"><h4 className="mb-1 font-semibold text-muted-foreground">Garantias e avalistas lidos</h4>{garantias.map((g, i) => <p key={i}>• {g.tipo.replace("_", " ")} {g.nome ?? ""} {g.documento ?? ""} {g.descricao ? `— ${g.descricao}` : ""}</p>)}</div>}
          {leitura.parcelas.length > 0 && <p className="text-sm">{leitura.parcelas.length} parcela(s) lidas do documento — serão conferidas na próxima etapa.</p>}
          <div className="flex justify-end gap-2">
            {faltando.length > 0 && <span className="self-center text-sm text-destructive">Preencha: {faltando.join(", ")}</span>}
            <Button disabled={faltando.length > 0} onClick={() => setEtapa("confirmacao")}>Revisado — conferir cronograma</Button>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-4">
            <Resumo label="Parcelas" valor={String(conf.parcelas.length)} sub={conf.parcelas[0]?.fonte === "calculado" ? "calculadas pelo contrato" : "do extrato do banco"} />
            <Resumo label="Valor financiado" valor={brl(conf.payload.contrato ? (conf.payload.contrato as { valor_financiado: number }).valor_financiado : null)} />
            <Resumo label="Correções manuais" valor={String(conf.correcoes.length)} sub="ficam registradas com seu usuário" />
            <Resumo label="Bem completo" valor={conf.ativoCompleto ? "Sim" : "Não"} sub={conf.ativoCompleto ? undefined : "entra com pendência em vermelho"} />
          </div>
          {conf.parcelas.some((p) => p.valor_liquidado) && (
            <div className="flex flex-wrap gap-2 text-sm">{Object.entries(faixas).map(([k, n]) => <Badge key={k} variant="outline" className={CONCILIACAO_TOM[k]}>{CONCILIACAO_LABEL[k as keyof typeof CONCILIACAO_LABEL]}: {n}</Badge>)}</div>
          )}
          {conf.avisos.length > 0 && <div className="text-sm text-muted-foreground">{conf.avisos.map((a, i) => <p key={i}>• {a}</p>)}</div>}
          <div>
            <h4 className="mb-1 text-sm font-semibold">Divergências encontradas ({conf.divergencias.length})</h4>
            {conf.divergencias.length === 0 ? <p className="flex items-center gap-1 text-sm text-success"><CheckCircle2 className="h-4 w-4" />Tudo confere dentro das tolerâncias.</p> : (
              <div className="space-y-1">{conf.divergencias.map((d, i) => <p key={i} className="rounded border p-2 text-sm"><span className="font-medium">{DIVERGENCIA_LABEL[d.tipo]}</span> — {d.motivo} <span className="text-xs text-muted-foreground">Sugestão: {ACAO_LABEL[d.acaoSugerida]}</span></p>)}</div>
            )}
          </div>
          {conf.parcelas.length > 0 && (
            <div className="max-h-80 overflow-auto rounded border">
              <Table>
                <TableHeader><TableRow><TableHead>Nº</TableHead><TableHead>Vencimento</TableHead><TableHead className="text-right">Principal</TableHead><TableHead className="text-right">Juros</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Pago</TableHead><TableHead>Conciliação</TableHead></TableRow></TableHeader>
                <TableBody>
                  {conf.parcelas.map((p) => (
                    <TableRow key={p.numero}>
                      <TableCell>{p.numero}</TableCell><TableCell>{dataBr(p.vencimento)}</TableCell>
                      <TableCell className="text-right tabular-nums">{brl(p.principal)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.juros)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.valor_liquidado ? brl(p.valor_liquidado) : "—"}</TableCell>
                      <TableCell>{p.valor_liquidado ? <span title={p.motivo ?? undefined}><Status dominio="conciliacao" valor={p.conciliacao} /></span> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <Button variant="outline" onClick={() => setEtapa("revisao")}>Voltar à revisão</Button>
            <Button onClick={confirmar} disabled={gravando || bloqueios.length > 0} title={bloqueios[0]?.motivo}>{gravando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Confirmar e gravar</Button>
          </div>
        </>
      )}
    </Card>
  );
}

/** Resultado da verificação de duplicidades (sempre visível na revisão). */
export function Duplicidades({ itens, vazio = "Sem duplicidades: arquivo, documento, contrato, bens e parcelas conferidos." }: { itens: Duplicidade[]; vazio?: string }) {
  if (!itens.length) return <p className="flex items-center gap-1 text-sm text-success"><CheckCircle2 className="h-4 w-4" />{vazio}</p>;
  const bloq = itens.some((d) => d.nivel === "bloqueio");
  return (
    <div className={`space-y-1 rounded-md border p-2 text-sm ${bloq ? "border-destructive/40 bg-destructive/10" : "border-warning/40 bg-warning/10"}`}>
      <p className="font-semibold">{bloq ? "Duplicidade — não pode ser gravado assim" : "Possível duplicidade — confira"}</p>
      {itens.map((d, i) => <p key={i}><Badge variant="outline" className={`mr-1 ${d.nivel === "bloqueio" ? "border-destructive/40 text-destructive" : "border-warning/40 text-warning-foreground"}`}>{d.nivel === "bloqueio" ? "Bloqueia" : "Atenção"}</Badge>{d.motivo}</p>)}
    </div>
  );
}

function VinculoFrota({ v }: { v?: ReturnType<typeof vincularFrota>[number]["vinculo"] }) {
  if (!v) return null;
  if (v.veiculo) {
    const trocou = v.placaInformada && v.placaInformada !== (v.veiculo.placa ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return <span className="block text-success">Ligado ao veículo {v.veiculo.placa} da frota{v.origem === "chassi" ? " pelo chassi" : " pela placa"}{v.veiculo.modelo ? ` · ${v.veiculo.modelo}` : ""}{trocou ? ` (placa do documento ${v.placaInformada} substituída pela cadastrada)` : ""}</span>;
  }
  if (v.chassiSemCadastro) return <span className="block text-warning-foreground">Chassi não cadastrado na frota — liga sozinho quando o veículo for cadastrado.</span>;
  return null;
}

function Resumo({ label, valor, sub }: { label: string; valor: string; sub?: string }) {
  return <div className="rounded-md border p-2"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold">{valor}</p>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>;
}

export function Etapas({ atual }: { atual: 1 | 2 | 3 | 4 }) {
  const nomes = ["Upload", "Leitura assistida", "Revisão", "Confirmação"];
  return (
    <ol className="flex flex-wrap gap-2 text-xs" aria-label="Etapas da importação">
      {nomes.map((n, i) => (
        <li key={n} className={`flex items-center gap-1 rounded-full border px-2 py-1 ${i + 1 === atual ? "border-primary bg-primary/10 font-semibold text-primary" : i + 1 < atual ? "border-success/40 text-success" : "text-muted-foreground"}`}>
          <span>{i + 1}.</span>{n}{i + 1 < atual ? " ✓" : ""}
        </li>
      ))}
    </ol>
  );
}

export function EnvioArquivos({ onLido }: { onLido: (imp: ImportacaoRow) => void }) {
  const lerArquivo = useLerArquivo();
  const inval = useInvalidarFinan();
  const [fila, setFila] = useState<{ nome: string; etapa: string; erro?: string; dup?: ImportacaoRow }[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const processar = async (files: File[]) => {
    for (const f of files) {
      setFila((q) => [...q, { nome: f.name, etapa: "Na fila…" }]);
    }
    for (const f of files) {
      const upd = (p: Partial<{ etapa: string; erro: string; dup: ImportacaoRow }>) => setFila((q) => q.map((x) => (x.nome === f.name ? { ...x, ...p } : x)));
      try {
        const r = await lerArquivo(f, (etapa) => upd({ etapa }));
        if ("duplicada" in r) { upd({ etapa: r.duplicada.status === "confirmado" ? `Já importado em ${dataBr(r.duplicada.confirmado_em ?? r.duplicada.created_at)}${r.duplicada.contrato_numero ? ` (contrato ${r.duplicada.contrato_numero})` : ""}.` : "Já lido — aguardando revisão.", dup: r.duplicada }); continue; }
        upd({ etapa: "Pronto para revisar." });
        await inval();
        onLido(r.importacao);
      } catch (e) { upd({ etapa: "Falhou", erro: e instanceof Error ? e.message : String(e) }); }
    }
  };
  return (
    <Card className="space-y-3 p-4">
      <Etapas atual={fila.some((x) => !x.erro && !x.dup && x.etapa !== "Pronto para revisar.") ? 2 : 1} />
      <label onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); processar([...e.dataTransfer.files]); }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm ${arrastando ? "border-primary bg-primary/5" : "border-border"}`}>
        <FileUp className="h-8 w-8 text-primary" />
        <span className="font-medium">Arraste contratos (CCB) e extratos de parcelas ou clique para escolher</span>
        <span className="text-muted-foreground">PDF (com texto ou escaneado), planilha Excel ou foto. Vários arquivos de uma vez.</span>
        <input type="file" multiple className="hidden" accept=".pdf,.xlsx,.xlsm,.csv,image/*" onChange={(e) => { processar([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>
      {fila.length > 0 && (
        <div className="space-y-1">
          {fila.map((x) => (
            <div key={x.nome} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
              <span className="truncate font-medium">{x.nome}</span>
              <span className={x.erro ? "text-destructive" : "text-muted-foreground"}>{x.erro ?? x.etapa}</span>
              {x.dup?.status === "lido" && <Button size="sm" variant="outline" onClick={() => onLido(x.dup!)}>Revisar</Button>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
