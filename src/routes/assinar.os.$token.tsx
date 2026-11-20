import { createFileRoute } from "@tanstack/react-router";
import { urlSegura } from "@/lib/url-segura";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SignaturePad } from "@/components/frota/SignaturePad";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { assinarOs, dadosAssinaturaOs } from "@/lib/os-assinatura.functions";
import { PAPEIS_ASSINATURA, codigoAssinatura, papelNaFrase, rotuloPapel } from "@/lib/os-assinatura";
import { aprovacaoDe, gruposOrdemCompra, menorOrcamento, totalItem } from "@/lib/os-compra";
import { ProximaPreventivaOs } from "@/components/manutencao/ProximaPreventiva";
import { ESTADO_LABEL, compararChecklists, laudoDaPeca, rotuloDocumento } from "@/lib/os-corretiva";
import { CAUSAS_CORRETIVA, textoNorauto } from "@/lib/manutencao";
import { LOCAL_LABEL, NATUREZA_LABEL, PARECER_LABEL, RESPONSAVEL_LABEL, RESULTADO_LABEL, itemSemEvidencia, type LocalExecucao, type Natureza, type Parecer, type ResponsavelPagamento, type Resultado } from "@/lib/os-conformidade";

export const Route = createFileRoute("/assinar/os/$token")({
  ssr: false,
  component: AssinarOs,
  head: () => ({
    meta: [
      { title: "Assinar ordem de serviço | Norauto" },
      { name: "description", content: "Confira os serviços da ordem de serviço e assine eletronicamente pelo link enviado pela Norauto." },
      { property: "og:title", content: "Assinar ordem de serviço | Norauto" },
      { property: "og:description", content: "Assinatura eletrônica da O.S. de manutenção pelo mecânico e pelo responsável Norauto." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const dataBr = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const km = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR")} km`);
const dia = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const brl = (v: number | null | undefined) => Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

type Dados = Extract<Awaited<ReturnType<typeof dadosAssinaturaOs>>, { encontrado: true }>;

/** Mapa de cotação, ordem(ns) de compra com valores e fotos de antes/depois — o mesmo conteúdo da O.S. oficial em PDF. */
function ValoresEFotos({ r }: { r: Dados }) {
  const menor = menorOrcamento(r.orcamentos);
  const g = gruposOrdemCompra(r.compra, r.orcamentos, { desconto: r.os.oc_desconto, frete: r.os.oc_frete });
  const temOc = r.compra.length > 0;
  const nomeItem = new Map(r.compra.map((i) => [i.id, i.descricao]));
  const grupos = new Map<string, Dados["fotos"]>();
  for (const f of r.fotos) { const k = f.compra_item_id ?? ""; grupos.set(k, [...(grupos.get(k) ?? []), f]); }
  const foto = (f: Dados["fotos"][number] | undefined, lado: "antes" | "depois") => (
    <figure className="min-w-0 space-y-1">
      <figcaption className={`text-center text-xs font-bold uppercase ${lado === "antes" ? "text-muted-foreground" : "text-primary"}`}>{lado === "antes" ? "Antes" : "Depois"}</figcaption>
      {f?.url ? (
        <a href={urlSegura(f.url)} target="_blank" rel="noreferrer" className="block aspect-[4/3] overflow-hidden rounded-md border bg-muted">
          <img src={f.url} alt={`${lado === "antes" ? "Antes" : "Depois"}${f.legenda ? ` — ${f.legenda}` : ""}`} loading="lazy" className="h-full w-full object-contain" />
        </a>
      ) : (
        <div className="grid aspect-[4/3] place-items-center rounded-md border border-dashed text-xs text-muted-foreground">{f ? "Foto indisponível" : `Sem foto do ${lado}`}</div>
      )}
      {f?.legenda && <p className="text-center text-xs text-muted-foreground">{f.legenda}</p>}
    </figure>
  );

  return (
    <>
      {r.orcamentos.length > 0 && (
        <section>
          <h2 className="mb-1 text-sm font-bold uppercase text-primary">Mapa de cotação ({r.orcamentos.length} orçamento{r.orcamentos.length === 1 ? "" : "s"})</h2>
          <ul className="space-y-2">
            {r.orcamentos.map((o) => (
              <li key={o.id} className={`rounded-md border p-2 text-sm ${o.escolhido ? "border-success/50 bg-success/5" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <p className="font-semibold">{o.fornecedor}</p>
                    <p className="text-xs text-muted-foreground">
                      {[o.numero ? `nº ${o.numero}` : null, o.data_orcamento ? dia(o.data_orcamento) : null, o.prazo_dias != null ? `prazo ${o.prazo_dias} dia(s)` : null, o.cnpj, o.telefone].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                  <p className="shrink-0 text-base font-bold">{brl(o.valor_total)}</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Peças {brl(o.valor_pecas)} · Serviços {brl(o.valor_servicos)}
                  {o.valor_desconto > 0 && <> · Desconto − {brl(o.valor_desconto)}</>}
                  {o.valor_frete > 0 && <> · Frete {brl(o.valor_frete)}</>}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  {o.escolhido && <span className="rounded bg-success/15 px-1.5 py-0.5 font-semibold text-success">Aprovado {aprovacaoDe(o, o.itens_aprovados ?? [])}{o.oc_numero ? ` · ${o.oc_numero}` : ""}</span>}
                  {menor?.id === o.id && <span className="rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">Menor valor</span>}
                  {o.arquivo_url && <a href={urlSegura(o.arquivo_url)} target="_blank" rel="noreferrer" className="font-medium text-primary underline">Ver orçamento original</a>}
                </div>
              </li>
            ))}
          </ul>
          {r.os.orcamento_justificativa && <p className="mt-1 text-xs"><b>Justificativa da escolha:</b> {r.os.orcamento_justificativa}</p>}
        </section>
      )}

      {temOc && (
        <section>
          <h2 className="mb-1 text-sm font-bold uppercase text-primary">
            Ordem de compra {g.grupos.length === 1 ? r.os.oc_numero ?? g.grupos[0].orc?.oc_numero ?? "" : "(por fornecedor)"}
            {r.os.oc_emitida_em ? ` — emitida em ${dataBr(r.os.oc_emitida_em).slice(0, 10)}` : ""}
          </h2>
          <div className="space-y-3">
            {g.grupos.filter((gr) => gr.itens.length).map((gr, k) => (
              <div key={k} className="overflow-hidden rounded-md border text-sm">
                {gr.orc && <p className="bg-muted/60 px-2 py-1 text-xs font-semibold">{gr.orc.oc_numero ? `${gr.orc.oc_numero} · ` : ""}{gr.orc.fornecedor} · aprovação {gr.aprovacao}</p>}
                <ul className="divide-y">
                  {gr.itens.map((i) => (
                    <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-2 py-1.5">
                      <span className="min-w-0">
                        <span className="text-xs text-muted-foreground">{i.tipo === "servico" ? "Serviço" : "Peça"}{i.codigo ? ` · ${i.codigo}` : ""}</span>
                        <span className="block">{i.descricao}</span>
                        <span className="text-xs text-muted-foreground">{qtd(i.quantidade)} {i.unidade ?? "UN"} × {brl(i.valor_unitario)}</span>
                      </span>
                      <span className="self-center font-semibold">{brl(totalItem(i))}</span>
                    </li>
                  ))}
                </ul>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t bg-muted/30 px-2 py-1.5 text-xs">
                  {gr.pecas > 0 && <><dt>Subtotal de peças</dt><dd className="text-right">{brl(gr.pecas)}</dd></>}
                  {gr.servicos > 0 && <><dt>Subtotal de serviços</dt><dd className="text-right">{brl(gr.servicos)}</dd></>}
                  {gr.desconto > 0 && <><dt>Desconto</dt><dd className="text-right">− {brl(gr.desconto)}</dd></>}
                  {gr.frete > 0 && <><dt>Frete</dt><dd className="text-right">{brl(gr.frete)}</dd></>}
                  <dt className="text-sm font-bold">Total{gr.orc?.oc_numero ? ` ${gr.orc.oc_numero}` : ""}</dt><dd className="text-right text-sm font-bold">{brl(gr.total)}</dd>
                </dl>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between rounded-md bg-primary px-3 py-2 text-primary-foreground">
            <span className="text-sm font-semibold">Total {g.grupos.filter((x) => x.itens.length).length > 1 ? "geral das ordens de compra" : "da O.S."}</span>
            <span className="text-lg font-bold">{brl(g.totais.total)}</span>
          </div>
        </section>
      )}

      {r.fotos.length > 0 && (
        <section>
          <h2 className="mb-1 text-sm font-bold uppercase text-primary">Fotos de antes e depois ({r.fotos.length})</h2>
          <div className="space-y-3">
            {[...grupos.entries()].map(([k, fs]) => {
              const antes = fs.filter((f) => f.momento === "antes"), depois = fs.filter((f) => f.momento === "depois");
              const pares = Array.from({ length: Math.max(antes.length, depois.length) }, (_, i) => [antes[i], depois[i]] as const);
              return (
                <div key={k || "geral"} className="space-y-2 rounded-md border p-2">
                  <p className="text-sm font-semibold">{k ? nomeItem.get(k) ?? "Item da ordem de compra" : "Fotos gerais da O.S."}</p>
                  {pares.map(([a, d], i) => (
                    <div key={i} className="grid grid-cols-2 gap-2">{foto(a, "antes")}{foto(d, "depois")}</div>
                  ))}
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Toque em uma foto para ver em tamanho real.</p>
        </section>
      )}
      {r.os.observacoes && <p className="text-sm"><b>Observações:</b> {r.os.observacoes}</p>}
    </>
  );
}

/** Corretiva: sinistro, documentos, checklist de entrada × saída e a justificativa técnica de cada peça. */
function CorretivaResumo({ r }: { r: Dados }) {
  const c = r.corretiva;
  if (!c) return null;
  const comp = compararChecklists(c.entrada, c.saida);
  const pecas = r.compra.filter((i) => i.tipo === "peca");
  const res: Record<string, string> = { corrigido: "Corrigido", nova_avaria: "Avaria nova", mantida: "Continua", ok: "OK" };
  return (
    <>
      {(c.sinistro || c.documentos.length > 0) && (
        <section className="space-y-1">
          <h2 className="text-sm font-bold uppercase text-primary">{c.sinistro ? "Sinistro" : "Documentos"}</h2>
          {c.sinistro && <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Boletim de ocorrência</dt><dd>{c.sinistro.bo ?? "—"}</dd>
            <dt className="text-muted-foreground">Ocorrência</dt><dd>{dataBr(c.sinistro.data)}{c.sinistro.local ? ` · ${c.sinistro.local}` : ""}</dd>
            <dt className="text-muted-foreground">Condutor</dt><dd>{c.sinistro.condutor ?? "—"}</dd>
            <dt className="text-muted-foreground">Seguradora / nº sinistro</dt><dd>{[c.sinistro.seguradora, c.sinistro.numero].filter(Boolean).join(" · ") || "—"}</dd>
          </dl>}
          {c.sinistro?.relato && <p className="text-sm"><b>Relato:</b> {c.sinistro.relato}</p>}
          {c.documentos.length > 0 && <p className="text-xs text-muted-foreground">Documentos anexados: {c.documentos.map((d) => rotuloDocumento(d.tipo)).join(", ")}.</p>}
        </section>
      )}
      {pecas.length > 0 && (
        <section>
          <h2 className="mb-1 text-sm font-bold uppercase text-primary">Relatório técnico de avarias</h2>
          <ul className="space-y-1.5">{pecas.map((p) => {
            const l = laudoDaPeca(p, c.laudos);
            return <li key={p.id} className="rounded-md border p-2 text-sm">
              <p className="font-semibold">{p.descricao}{l ? ` — ${l.decisao === "reparo" ? "reparo" : "troca"}` : ""}</p>
              {l ? <><p><span className="text-muted-foreground">Avaria:</span> {l.avaria}{l.causa ? ` (${CAUSAS_CORRETIVA[l.causa] ?? l.causa})` : ""}</p><p><span className="text-muted-foreground">Justificativa:</span> {l.justificativa}</p></>
                : <p className="text-muted-foreground">Justificativa não registrada.</p>}
            </li>;
          })}</ul>
        </section>
      )}
      {(c.entrada || c.saida) && (
        <section>
          <h2 className="mb-1 text-sm font-bold uppercase text-primary">Checklist do veículo — entrada × saída</h2>
          <p className="mb-1 text-xs text-muted-foreground">Entrada: {c.entrada ? `${c.entrada.km?.toLocaleString("pt-BR") ?? "—"} km · ${c.entrada.responsavel ?? "—"}` : "não feito"} · Saída: {c.saida ? `${c.saida.km?.toLocaleString("pt-BR") ?? "—"} km · ${c.saida.responsavel ?? "—"}` : "não feito"}</p>
          <ul className="divide-y rounded-md border text-xs">{comp.filter((x) => x.resultado !== "ok").map((x) => (
            <li key={x.codigo} className="flex justify-between gap-2 px-2 py-1"><span>{x.descricao}</span>
              <span className={x.resultado === "nova_avaria" ? "font-semibold text-destructive" : x.resultado === "corrigido" ? "text-success" : "text-muted-foreground"}>
                {x.entrada ? ESTADO_LABEL[x.entrada] : "—"} → {x.saida ? ESTADO_LABEL[x.saida] : "—"} · {res[x.resultado]}</span></li>))}
            {!comp.some((x) => x.resultado !== "ok") && <li className="px-2 py-1 text-muted-foreground">Sem avarias registradas.</li>}
          </ul>
        </section>
      )}
    </>
  );
}

function AssinarOs() {
  const { token } = Route.useParams();
  const buscar = useServerFn(dadosAssinaturaOs);
  const enviar = useServerFn(assinarOs);
  const valido = /^[a-f0-9]{64}$/.test(token);
  const q = useQuery({ queryKey: ["assinar-os", token], enabled: valido, retry: false, queryFn: () => buscar({ data: { token } }) });
  const [nome, setNome] = useState<string | null>(null);
  const [documento, setDocumento] = useState("");
  const [png, setPng] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ assinado_em: string; conteudo_hash: string } | null>(null);
  const r = q.data;

  const aviso = (t: string) => (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /><span>{t}</span>
    </div>
  );
  const nomeAtual = nome ?? (r?.encontrado ? r.nome : "");

  const confirmar = async () => {
    setErro(null);
    if (nomeAtual.trim().length < 3) return setErro("Informe seu nome completo.");
    if (!png) return setErro("Faça sua assinatura no quadro.");
    if (!aceite) return setErro("Marque a declaração para assinar.");
    setSalvando(true);
    try {
      const res = await enviar({ data: { token, nome: nomeAtual.trim(), documento: documento.trim() || undefined, assinatura: png, declaracao: true } });
      setFeito(res);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível registrar a assinatura.");
    } finally { setSalvando(false); }
  };

  return (
    <div className="flex min-h-screen items-start justify-center bg-muted/40 p-3 pt-6 sm:pt-10">
      <Card className="w-full max-w-3xl space-y-4 p-3 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b pb-3">
          <img src={logoNorauto.url} alt="Norauto" className="h-10" />
          {r?.encontrado && r.contrato?.logo && <img src={r.contrato.logo} alt={r.contrato.contratada ?? "Cliente"} className="h-10 max-w-[140px] object-contain" />}
        </div>
        {!valido && aviso("Link de assinatura inválido. Confira se o endereço foi copiado inteiro.")}
        {valido && q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando a O.S.…</p>}
        {valido && (q.isError || (r && !r.encontrado)) && aviso("Link de assinatura não encontrado. Peça um novo link à Norauto.")}
        {r?.encontrado && (
          <>
            <div>
              <h1 className="text-xl font-bold">Ordem de serviço nº {r.os.numero}</h1>
              <p className="text-sm text-muted-foreground">
                {r.veiculo?.placa}{r.veiculo?.tag ? ` · TAG ${r.veiculo.tag}` : ""} {r.veiculo?.modelo} · {r.os.tipo === "corretiva" ? `Corretiva${r.os.categoria ? ` — ${r.os.categoria}` : ""}` : `Preventiva ${r.os.planos.join(" + ")}`}
              </p>
              {r.contrato && <p className="text-sm text-muted-foreground">{r.contrato.contratada} · Contrato {r.contrato.numero_contrato}</p>}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Abertura</dt><dd>{dataBr(r.os.aberta_em).slice(0, 10)}</dd>
              <dt className="text-muted-foreground">Km abertura / encerramento</dt><dd>{km(r.os.km_abertura)} / {km(r.os.km_fechamento)}</dd>
              <dt className="text-muted-foreground">Mecânico executor</dt><dd>{r.os.mecanico ?? "—"}</dd>
              <dt className="text-muted-foreground">Líder de oficina</dt><dd>{r.os.lider ?? "—"}</dd>
              <dt className="text-muted-foreground">Fornecedor / oficina</dt><dd>{r.os.fornecedor ?? "—"}{r.os.fornecedor_telefone ? ` · ${r.os.fornecedor_telefone}` : ""}</dd>
              {r.os.data_agendada && <><dt className="text-muted-foreground">Agendada para</dt><dd>{dia(r.os.data_agendada)}</dd></>}
              {r.os.concluida_em && <><dt className="text-muted-foreground">Concluída em</dt><dd>{dataBr(r.os.concluida_em).slice(0, 10)}</dd></>}
            </dl>
            {r.os.descricao && <p className="text-sm"><b>{r.os.tipo === "corretiva" ? "Problema relatado:" : "Observação:"}</b> {r.os.descricao}</p>}

            <section>
              <h2 className="mb-1 text-sm font-bold uppercase text-primary">Identificação do ativo</h2>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 rounded-md border p-2 text-sm sm:grid-cols-2">
                {r.identificacao.map(([k, v]) => <div key={k}><dt className="inline text-muted-foreground">{k}: </dt><dd className="inline font-medium">{v}</dd></div>)}
              </dl>
            </section>
            <section>
              <h2 className="mb-1 text-sm font-bold uppercase text-primary">Responsabilidade contratual</h2>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 rounded-md border p-2 text-sm sm:grid-cols-2">
                <div><dt className="inline text-muted-foreground">Natureza: </dt><dd className="inline">{r.responsabilidade.natureza ? NATUREZA_LABEL[r.responsabilidade.natureza as Natureza] ?? r.responsabilidade.natureza : "—"}</dd></div>
                <div><dt className="inline text-muted-foreground">Quem paga: </dt><dd className="inline">{r.responsabilidade.pagador ? RESPONSAVEL_LABEL[r.responsabilidade.pagador as ResponsavelPagamento] ?? r.responsabilidade.pagador : "—"}</dd></div>
                <div><dt className="inline text-muted-foreground">Local de execução: </dt><dd className="inline">{r.responsabilidade.local ? LOCAL_LABEL[r.responsabilidade.local as LocalExecucao] ?? r.responsabilidade.local : "—"}</dd></div>
                {r.responsabilidade.autorizacao_por && <div><dt className="inline text-muted-foreground">Autorizado por: </dt><dd className="inline">{r.responsabilidade.autorizacao_por}{r.responsabilidade.autorizacao_em ? ` em ${dia(r.responsabilidade.autorizacao_em)}` : ""}</dd></div>}
                <div className="sm:col-span-2"><dt className="inline text-muted-foreground">Base contratual: </dt><dd className="inline">{r.responsabilidade.base ?? "—"}</dd></div>
              </dl>
            </section>

            <section>
              <h2 className="mb-1 text-sm font-bold uppercase text-primary">Serviços da O.S. ({r.itens.filter((i) => !itemSemEvidencia(i)).length}/{r.itens.length} com resultado e medição)</h2>
              <ul className="divide-y rounded-md border text-sm">
                {r.itens.map((i, k) => (
                  <li key={k} className="flex items-start gap-2 px-2 py-1.5">
                    {!itemSemEvidencia(i) ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                    <span className="w-10 shrink-0 text-muted-foreground">{i.codigo}</span>
                    <span className="min-w-0 flex-1">
                      <span className={i.resultado ? "" : "text-muted-foreground"}>{textoNorauto(i.descricao)}</span>
                      <span className="block text-xs text-muted-foreground">{i.resultado ? RESULTADO_LABEL[i.resultado as Resultado] ?? i.resultado : "Sem resultado"}{i.medicao ? ` — ${i.medicao}` : ""}</span>
                    </span>
                  </li>
                ))}
                {!r.itens.length && <li className="px-2 py-1.5 text-muted-foreground">Nenhum item listado.</li>}
              </ul>
            </section>
            <ValoresEFotos r={r} />
            {r.fiscal.length > 0 && (
              <section>
                <h2 className="mb-1 text-sm font-bold uppercase text-primary">Nota fiscal</h2>
                <ul className="divide-y rounded-md border text-sm">
                  {r.fiscal.map((f, k) => <li key={k} className="px-2 py-1.5">{f.oc_numero ?? ""} {f.fornecedor}: NF {f.nf_numero ?? "não informada"}{f.nf2_numero ? ` + ${f.nf2_numero}` : ""}{f.nf_emissao ? ` de ${dia(f.nf_emissao)}` : ""}{f.nf_valor != null ? ` · ${(f.nf_valor + (f.nf2_valor ?? 0)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}{f.pagamento_vencimento ? ` · vencimento ${dia(f.pagamento_vencimento)}` : ""}</li>)}
                </ul>
              </section>
            )}
            <section>
              <h2 className="mb-1 text-sm font-bold uppercase text-primary">Aceite técnico</h2>
              <p className="rounded-md border p-2 text-sm">{r.aceite ? <><b>{PARECER_LABEL[r.aceite.parecer as Parecer] ?? r.aceite.parecer}</b>{r.aceite.por ? ` — ${r.aceite.por}` : ""}{r.aceite.obs ? `: ${r.aceite.obs}` : ""}</> : "Parecer de aceite ainda não registrado."}</p>
            </section>
            {r.atestado && (
              <section>
                <h2 className="mb-1 text-sm font-bold uppercase text-primary">Atestado de freio, rodas e direção</h2>
                <p className="mb-1 text-xs text-muted-foreground">Inspeção em {dataBr(r.atestado.inspecao_em)} por {r.atestado.responsavel ?? "—"}{r.atestado.funcao ? ` (${r.atestado.funcao})` : ""}{r.atestado.km != null ? ` · ${km(r.atestado.km)}` : ""}</p>
                <ul className="divide-y rounded-md border text-sm">
                  {r.atestado.itens.map((i) => (
                    <li key={i.codigo} className="flex items-start justify-between gap-2 px-2 py-1">
                      <span>{i.descricao}{i.obs ? <span className="block text-xs text-muted-foreground">{i.obs}</span> : null}</span>
                      <b className={i.estado === "nc" ? "text-destructive" : i.estado ? "" : "text-muted-foreground"}>{i.estado ? i.estado.toUpperCase() : "—"}</b>
                    </li>
                  ))}
                </ul>
                {r.atestado.observacoes && <p className="mt-1 text-xs"><b>Observações:</b> {r.atestado.observacoes}</p>}
              </section>
            )}
            <CorretivaResumo r={r} />
            {r.plano && <ProximaPreventivaOs linhas={r.plano.linhas} proxima={r.plano.proxima} numeroOs={r.os.numero} />}

            {(feito || r.situacao === "assinado") ? (
              <div className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm">
                <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <span>
                  <b>O.S. assinada</b> por {feito ? nomeAtual : r.assinado_nome} como {papelNaFrase(r.papel, r.os.tipo)} em {dataBr(feito?.assinado_em ?? r.assinado_em)}.
                  <br />Código de conferência: <span className="font-mono">{codigoAssinatura(feito?.conteudo_hash ?? r.conteudo_hash)}</span>. Você já pode fechar esta página.
                </span>
              </div>
            ) : r.situacao === "cancelado" ? aviso("Este link foi cancelado. Peça um novo link à Norauto.")
              : r.situacao === "expirado" ? aviso(`Este link venceu em ${dataBr(r.expira_em)}. Peça um novo link à Norauto.`)
              : r.os.status === "cancelada" ? aviso("Esta O.S. foi cancelada e não precisa mais de assinatura.")
              : (
                <section className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
                  <h2 className="font-semibold">Assinatura — {rotuloPapel(r.papel, r.os.tipo)}</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><Label htmlFor="nome">Nome completo</Label><Input id="nome" value={nomeAtual} onChange={(e) => setNome(e.target.value)} /></div>
                    <div><Label htmlFor="doc">CPF ou matrícula (opcional)</Label><Input id="doc" value={documento} onChange={(e) => setDocumento(e.target.value)} /></div>
                  </div>
                  <div><Label>Sua assinatura</Label><SignaturePad nome={nomeAtual} onChange={setPng} tamanho="grande" /></div>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={aceite} onCheckedChange={(v) => setAceite(!!v)} className="mt-0.5" />
                    <span>{PAPEIS_ASSINATURA[r.papel].declaracao}</span>
                  </label>
                  {erro && aviso(erro)}
                  <Button className="w-full" size="lg" disabled={salvando} onClick={confirmar}>
                    {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Assinar O.S. nº {r.os.numero}
                  </Button>
                  <p className="text-xs text-muted-foreground">Link válido até {dataBr(r.expira_em)}. Registramos data, hora e endereço de acesso junto com a assinatura.</p>
                </section>
              )}
          </>
        )}
      </Card>
    </div>
  );
}
