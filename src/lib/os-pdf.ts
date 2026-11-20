import { nomeRh } from "@/lib/nome-rh";
// PDF da O.S. completa (gerado no navegador): dados da O.S., checklist, mapa de cotação, ordem de compra
// (peças e serviços), fotos de antes e depois e assinaturas. Orçamentos/documentos em PDF entram depois como anexo
// (pdf-anexos), sem página de índice: a página de cada anexo aparece onde ele é citado ("anexo p. 8").
// Cada informação sai uma vez só: dados gerais em "Dados da O.S.", fornecedor/CNPJ/total na ordem de compra, situação no topo.
import { rotuloPapel, type PapelAssinatura } from "@/lib/os-assinatura";
import { aprovacaoDe, gruposOrdemCompra, menorOrcamento, totalItem, type ItemOrcamento } from "./os-compra";
import { SITUACAO_LABEL, agendamentoLabel, fmtData, textoNorauto, type LinhaPlanoVeiculo, type ProximaDaOs, CAUSAS_CORRETIVA } from "./manutencao";
import { itensAtestado, type Atestado } from "./os-documentos";
import { DOCUMENTO_LABEL, desenharDocumentosOs, type DadosDocumentosOs, type QualDocumento } from "./os-documentos-pdf";
import { ESTADO_LABEL, compararChecklists, documentosFaltando, rotuloDocumento, type ChecklistES, type LaudoItem } from "./os-corretiva";

export type ImagemPdf = { dataUrl: string; w: number; h: number };
export type DadosPdfOs = {
  os: {
    numero: number; tipo: string; status: string; planos: string[]; aberta_em: string; concluida_em: string | null;
    data_agendada: string | null; km_abertura: number | null; km_fechamento: number | null;
    fornecedor: string | null; fornecedor_telefone: string | null; descricao: string | null; observacoes: string | null;
    mecanico: string | null; lider: string | null; categoria: string | null; causa: string | null; prioridade: string | null;
    oc_numero: string | null; oc_emitida_em: string | null; orcamento_justificativa: string | null;
    oc_desconto?: number | null; oc_frete?: number | null;
  };
  veiculo: { placa: string; modelo: string | null; tag?: string | null } | null;
  contrato: { id: string; cnpj: string | null; contratada: string | null; numero_contrato: string | null } | null;
  checklist: { plano_codigo: string | null; codigo: string | null; descricao: string; feito: boolean; resultado?: string | null; medicao?: string | null }[];
  /** Identificação do ativo e rateio (pares rótulo/valor de identificacaoAtivo). */
  identificacao?: [string, string][];
  /** Responsabilidade contratual: natureza, quem paga, base contratual, local/autorização e alçada. */
  responsabilidade?: { natureza: string | null; pagador: string | null; base: string | null; local: string | null; autorizacao: string | null; limite: number | null; alcadaPor: string | null; total: number } | null;
  aceite?: { parecer: string; obs: string | null; por: string | null; em: string | null } | null;
  /** Nota fiscal e pagamento por fornecedor aprovado. */
  fiscal?: { orcamento_id: string | null; fornecedor: string; oc_numero: string | null; nf_numero: string | null; nf_serie: string | null; nf_emissao: string | null; nf_valor: number | null; nf_chave: string | null;
    pagamento_condicao: string | null; pagamento_vencimento: string | null; pagamento_data: string | null; pagamento_valor: number | null;
    nf2_numero?: string | null; nf2_serie?: string | null; nf2_emissao?: string | null; nf2_valor?: number | null; nf2_chave?: string | null; custo_justificativa?: string | null }[];
  /** Custo final validado (gravado na conclusão) — notas × ordens de compra. */
  custoFinal?: { nf: number; oc: number; validado_em: string | null } | null;
  /** Situação real da execução (ex.: "Execução concluída — aguardando encerramento"). */
  situacao?: string;
  orcamentos: {
    id: string; fornecedor: string; cnpj: string | null; telefone: string | null; numero: string | null; data_orcamento: string | null; prazo_dias: number | null;
    valor_pecas: number; valor_servicos: number; valor_total: number; valor_desconto?: number; valor_frete?: number; escolhido: boolean; arquivo_nome: string | null;
    itens: ItemOrcamento[]; itens_aprovados?: number[] | null; oc_numero?: string | null; oc_desconto?: number; oc_frete?: number; created_at?: string;
    garantia_pecas_dias?: number | null; garantia_servicos_dias?: number | null; garantia_km?: number | null; garantia_obs?: string | null;
    /** Reaproveitado de outra O.S. do mesmo modelo + plano (regra de 30 dias). */
    reuso_origem_numero?: number | null; reuso_base_em?: string | null;
  }[];
  itens: (ItemOrcamento & { id: string; orcamento_id: string | null; numero_serie?: string | null; lote?: string | null })[];
  /** Histórico da cotação (lançamentos, aprovações completas/parciais, retiradas, ajustes). */
  historico?: { created_at: string; usuario_nome: string | null; acao: string; aprovacao: string | null; fornecedor: string; qtd_itens: number | null; qtd_itens_orcamento: number | null; total: number | null; oc_numero: string | null; justificativa: string | null }[];
  fotos: { momento: "antes" | "depois"; compra_item_id: string | null; legenda: string | null; img: ImagemPdf | null }[];
  orcamentosImagens: { chave?: string; nome: string; img: ImagemPdf }[];
  rotulos: { tipo: string; status: string; causa?: string | null; prioridade?: string | null };
  /** Assinaturas eletrônicas feitas pelo link (mecânico executor e responsável Norauto). */
  assinaturas?: { papel: PapelAssinatura; nome: string; documento: string | null; assinado_em: string; png: string | null; codigo: string; ip: string | null }[];
  /** Plano de manutenção do veículo e próxima preventiva (mesmos itens desta O.S.), impressos acima das assinaturas. */
  proxima?: (ProximaDaOs & { linhas: LinhaPlanoVeiculo[] }) | null;
  /** Corretiva: sinistro e documentos, checklist de entrada/saída e relatório técnico de avarias. */
  corretiva?: {
    sinistro: { bo: string | null; data: string | null; local: string | null; condutor: string | null; terceiros: boolean; seguradora: string | null; numero: string | null; relato: string | null } | null;
    documentos: { id?: string; tipo: string; nome: string | null; created_at: string }[];
    entrada: (ChecklistES & { observacoes?: string | null }) | null;
    saida: (ChecklistES & { observacoes?: string | null }) | null;
    laudos: LaudoItem[];
  } | null;
  /** Página inicial de cada anexo no PDF final (chave = id do orçamento, `doc:<id do documento>`; NF do fornecedor = `doc:nf:<orcamento_id>`/`doc:nf2:<orcamento_id>`) e total de páginas. */
  anexos?: { inicio: Record<string, number>; total: number };
  /** "laudo" = Relatório técnico de avarias (sem cotação/OC; peça a peça com justificativa e fotos). */
  modo?: "os" | "laudo";
  /** Atestado de freio, rodas e direção (null = obrigatório e ainda não preenchido; ausente = não se aplica). */
  atestado?: Atestado | null;
  /** Documentos enviados como foto (B.O., CNH…): uma página por imagem no final. */
  documentosImagens?: { chave?: string; nome: string; img: ImagemPdf }[];
  /**
   * Documentos que vêm logo após a O.S. (plano de preventiva, atestado, plano de manutenção do veículo), cada um em página
   * própria com as mesmas assinaturas. O que vai num documento sai da O.S. (só fica a referência à página).
   */
  documentos?: { dados: DadosDocumentosOs; quais: QualDocumento[] } | null;
};
export type ResultadoPdfOs = { blob: Blob; paginas: number; paginasImagens: Record<string, number> };

const NAVY: [number, number, number] = [37, 38, 122];
const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const km = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR")} km`);
const dataBr = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Reduz a imagem (máx. `max` px) para JPEG e devolve com as dimensões, para desenhar no PDF. */
export async function imagemParaPdf(blob: Blob, max = 1200): Promise<ImagemPdf> {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL("image/jpeg", 0.8), w: c.width, h: c.height };
}

/** "Aprovado completo" ou "Aprovado parcial (3 de 5 itens)". */
export const statusAprov = (o: { itens: ItemOrcamento[]; itens_aprovados?: number[] | null }) =>
  aprovacaoDe(o, o.itens_aprovados ?? []) === "completo" ? "Aprovado completo" : `Aprovado parcial (${o.itens_aprovados?.length ?? 0} de ${o.itens.length} itens)`;

export async function gerarPdfOs(d: DadosPdfOs): Promise<ResultadoPdfOs> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(d.contrato ? { contractId: d.contrato.id, cnpj: d.contrato.cnpj, nome: d.contrato.contratada } : null);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  const ultimoY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  let y = 0;
  const topo = () => { logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: M, altura: 30 }); };
  const novaPagina = () => { doc.addPage(); topo(); y = 64; };
  const garantir = (alt: number) => { if (y + alt > H - 40) novaPagina(); };
  const titulo = (t: string) => { garantir(44); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...NAVY); doc.text(t, M, y); y += 8; };
  const paragrafo = (t: string, tam = 8.5) => { doc.setFont("helvetica", "normal"); doc.setFontSize(tam); doc.setTextColor(30); const ls = doc.splitTextToSize(t, W - 2 * M); garantir(ls.length * 11 + 4); doc.text(ls, M, y); y += ls.length * 11 + 6; };
  const tabela = (head: string[], body: (string | number)[][], opts: { direita?: number[]; negritoUltima?: boolean; larguras?: Record<number, number> } = {}) => {
    autoTable(doc, {
      startY: y + 4, margin: { left: M, right: M, top: 60 }, head: [head], body,
      styles: { fontSize: 7.5, cellPadding: 2.5 }, headStyles: { fillColor: NAVY, fontSize: 7.5 },
      columnStyles: Object.fromEntries([
        ...(opts.direita ?? []).map((i) => [i, { halign: "right" as const }]),
        ...Object.entries(opts.larguras ?? {}).map(([i, w]) => [i, { cellWidth: w, ...((opts.direita ?? []).includes(Number(i)) ? { halign: "right" as const } : {}) }]),
      ]),
      didParseCell: (c) => {
        if (c.section === "head" && (opts.direita ?? []).includes(c.column.index)) c.cell.styles.halign = "right";
        if (opts.negritoUltima && c.section === "body" && c.row.index === body.length - 1) c.cell.styles.fontStyle = "bold";
      },
      didDrawPage: () => topo(),
    });
    y = ultimoY() + 16;
  };
  const campos = (pares: [string, string][], colunas = 3) => {
    const cw = (W - 2 * M) / colunas;
    for (let i = 0; i < pares.length; i += colunas) {
      garantir(14);
      pares.slice(i, i + colunas).forEach(([k, v], j) => {
        doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(110); doc.text(`${k}:`, M + j * cw, y);
        const kw = doc.getTextWidth(`${k}: `);
        doc.setTextColor(20); doc.setFont("helvetica", "bold");
        doc.text(doc.splitTextToSize(v, cw - kw - 6)[0] ?? "", M + j * cw + kw, y);
      });
      y += 13;
    }
    y += 4;
  };

  const paginasImagens: Record<string, number> = {};
  const pagAnexo = (chave: string | undefined) => { const p = chave ? d.anexos?.inicio[chave] : undefined; return p ? `anexo p. ${p}` : ""; };
  let nSec = 0;
  const sec = () => ++nSec;
  const laudo = d.modo === "laudo";
  const docs = !laudo && d.documentos?.quais.length ? d.documentos : null;
  const temDoc = (q: QualDocumento) => !!docs?.quais.includes(q);
  /** Página inicial do documento (2ª passada em diante; na 1ª fica a provisória para a largura do texto). */
  const pagDoc = (q: QualDocumento) => d.anexos?.inicio[`documento:${q}`] ?? 88;
  const cor = d.os.tipo === "corretiva" ? d.corretiva ?? null : null;
  const dh = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
  const checklistTabela = (c: ChecklistES & { observacoes?: string | null }) => {
    campos([["Hodômetro", km(c.km)], ["Combustível", c.combustivel ?? "—"], ["Responsável", nomeRh(c.responsavel)], ["Realizado em", dh(c.realizado_em)]], 4);
    tabela(["Item", "Estado", "Observação"], c.itens.map((i) => [i.descricao, ESTADO_LABEL[i.estado], i.obs ?? ""]), { larguras: { 0: 190, 1: 80 } });
    if (c.observacoes) paragrafo(`Observações: ${c.observacoes}`, 8);
  };

  // Cabeçalho
  topo();
  y = 70;
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...NAVY);
  doc.text(laudo ? `Relatório técnico de avarias — O.S. nº ${d.os.numero}` : `Ordem de serviço nº ${d.os.numero}`, W / 2, y, { align: "center" }); y += 15;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(80);
  const sub = `${d.veiculo?.placa ?? ""}${d.veiculo?.tag ? ` · TAG ${d.veiculo.tag}` : ""} ${d.veiculo?.modelo ?? ""} · ${d.rotulos.tipo}${d.os.tipo === "preventiva" && d.os.planos.length ? ` ${d.os.planos.join(" + ")}` : d.os.categoria ? ` — ${d.os.categoria}` : ""} · ${d.rotulos.status}`;
  doc.text(sub, W / 2, y, { align: "center" }); y += 22;

  titulo(`${sec()}. Dados da O.S.`); y += 8;
  // Placa/TAG/modelo já estão no subtítulo e na identificação do ativo; fornecedor, CNPJ e OC na ordem de compra.
  const temAprovado = d.orcamentos.some((o) => o.escolhido);
  const assinMecNome = d.assinaturas?.find((a) => a.papel === "mecanico")?.nome;
  campos([
    ["Abertura", dataBr(d.os.aberta_em)], ["Agendada para", dataBr(d.os.data_agendada)],
    ["Situação", d.os.concluida_em ? `Concluída em ${dataBr(d.os.concluida_em)}` : d.situacao ?? d.rotulos.status],
    ["Km abertura / encerramento", `${km(d.os.km_abertura)} / ${km(d.os.km_fechamento)}`],
    ["Mecânico executor", nomeRh(d.os.mecanico || assinMecNome, "Não informado")], ["Líder de oficina", nomeRh(d.os.lider, "Não informado")],
    ...(d.identificacao?.length ? [] : [["Contrato", d.contrato ? `${d.contrato.contratada ?? ""} · ${d.contrato.numero_contrato ?? ""}` : "Sem contrato"]] as [string, string][]),
    ...(temAprovado || laudo ? [] : [["Fornecedor", `${d.os.fornecedor ?? "—"}${d.os.fornecedor_telefone ? ` · ${d.os.fornecedor_telefone}` : ""}`]] as [string, string][]),
    ...(d.os.tipo === "corretiva" ? [["Causa", d.rotulos.causa ?? "—"], ["Prioridade", d.rotulos.prioridade ?? "—"]] as [string, string][] : []),
  ], 2);
  if (d.os.descricao) paragrafo(`${d.os.tipo === "corretiva" ? "Problema relatado" : "Observação"}: ${d.os.descricao}`);

  if (d.identificacao?.length) {
    titulo(`${sec()}. Identificação do ativo e rateio`); y += 8;
    campos(d.identificacao, 2);
  }
  if (d.responsabilidade) {
    const r = d.responsabilidade;
    titulo(`${sec()}. Responsabilidade contratual`); y += 8;
    campos([["Natureza da despesa", r.natureza ?? "Não informada"], ["Quem paga", r.pagador ?? "Não informado"],
      ["Local de execução", r.local ?? "Não informado"], ["Autorização do locador", r.autorizacao ?? (r.local ? "Não exigida" : "—")],
      ["Limite de alçada", r.limite ? `${brl(r.limite)}${r.total > r.limite ? ` — total ${brl(r.total)} acima, aprovado por ${r.alcadaPor ?? "PENDENTE"}` : " — dentro da alçada"}` : "Sem limite"]], 2);
    paragrafo(`Base contratual: ${r.base ?? "não informada"}`, 8);
  }

  // Sinistro e documentos mínimos
  if (cor && (cor.sinistro || cor.documentos.length)) {
    titulo(`${sec()}. ${cor.sinistro ? "Sinistro e documentos" : "Documentos da O.S."}`); y += 8;
    if (cor.sinistro) {
      const si = cor.sinistro;
      campos([["Boletim de ocorrência", si.bo ?? "—"], ["Data da ocorrência", dh(si.data)], ["Local", si.local ?? "—"], ["Condutor", si.condutor ?? "—"],
        ["Seguradora", si.seguradora ?? "—"], ["Nº do sinistro", si.numero ?? "—"], ["Terceiro envolvido", si.terceiros ? "Sim" : "Não"]], 2);
      if (si.relato) paragrafo(`Relato: ${si.relato}`);
    }
    if (cor.documentos.length) tabela(["Documento", "Arquivo", "Anexado em", "No PDF"], cor.documentos.map((x) => [rotuloDocumento(x.tipo), x.nome ?? "—", dh(x.created_at), pagAnexo(x.id && `doc:${x.id}`) || "—"]), { larguras: { 0: 150, 2: 80, 3: 56 } });
    const falta = documentosFaltando(!!cor.sinistro, cor.documentos);
    if (falta.length) paragrafo(`Documentos obrigatórios não anexados: ${falta.map((x) => x.rotulo).join(", ")}.`, 8);
  }

  let secChecklist = 0;
  if (d.checklist.length) {
    secChecklist = sec();
    titulo(`${secChecklist}. ${d.os.tipo === "corretiva" ? "Serviços executados" : "Checklist da preventiva"}`);
    if (d.os.tipo === "preventiva" && temDoc("preventiva")) {
      // O item a item (OK/NC/NA e medições) fica só na folha do plano de preventiva, logo após a O.S.
      y += 8;
      const nc = d.checklist.filter((i) => i.resultado === "Não conforme").length;
      const pend = d.checklist.filter((i) => !i.resultado).length;
      paragrafo(`${d.checklist.length} itens${nc ? ` · ${nc} não conforme(s)` : ""}${pend ? ` · ${pend} pendente(s)` : ""} — registrados item a item no Plano de manutenção preventiva (p. ${pagDoc("preventiva")}).`);
    } else tabela(["Plano", "Item", "Descrição", "Resultado", "Medição / evidência"], d.checklist.map((i) => [i.plano_codigo ?? "Corretiva", i.codigo ?? "", i.descricao, i.resultado ?? "Pendente", i.medicao ?? "—"]), { larguras: { 0: 54, 1: 30, 3: 70, 4: 150 } });
  }

  if (cor?.entrada) { titulo(`${sec()}. Checklist de entrada do veículo`); y += 8; checklistTabela(cor.entrada); }

  if (!laudo) {
  // Mapa de cotação
  titulo(`${sec()}. Mapa de cotação (${d.orcamentos.length} orçamento${d.orcamentos.length === 1 ? "" : "s"})`);
  if (d.orcamentos.length) {
    const menor = menorOrcamento(d.orcamentos);
    tabela(["Fornecedor", "CNPJ / telefone", "Nº / data", "Prazo", "Peças", "Serviços", "Desconto", "Frete", "Total", ""],
      d.orcamentos.map((o) => [o.fornecedor, [o.cnpj, o.telefone].filter(Boolean).join(" · ") || "—", `${o.numero ?? "—"} · ${dataBr(o.data_orcamento)}`,
        o.prazo_dias != null ? `${o.prazo_dias} dia(s)` : "—", brl(o.valor_pecas), brl(o.valor_servicos),
        o.valor_desconto ? `- ${brl(o.valor_desconto)}` : "—", o.valor_frete ? brl(o.valor_frete) : "—", brl(o.valor_total),
        [o.escolhido ? statusAprov(o) : "", menor?.id === o.id ? "Menor valor" : "", o.reuso_origem_numero != null ? `Reuso O.S. ${o.reuso_origem_numero}` : "", pagAnexo(o.id)].filter(Boolean).join(" · ")]),
      { direita: [4, 5, 6, 7, 8] });
    for (const o of d.orcamentos.filter((x) => x.reuso_origem_numero != null))
      paragrafo(`Orçamento de ${o.fornecedor} reaproveitado da O.S. nº ${o.reuso_origem_numero} (mesmo modelo e plano, aprovado em ${o.reuso_base_em ? new Date(o.reuso_base_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}; regra de reuso em 30 dias). Itens, valores e fotos das peças vieram dessa O.S. e estão marcados como reuso; o mapa de cotação completo está na O.S. de origem.`, 7.5);
    // Fornecedor e status já estão na tabela; aqui só a comparação com o menor orçamento (o total detalhado fica na ordem de compra).
    if (d.orcamentos.some((o) => o.escolhido) && menor && !menor.escolhido) {
      const g = gruposOrdemCompra(d.itens, d.orcamentos);
      const totalAprov = g.grupos.filter((x) => x.orc).reduce((s2, x) => s2 + x.total, 0);
      const dif = totalAprov - Number(menor.valor_total);
      paragrafo(`Total aprovado ${brl(totalAprov)}: ${dif > 0.009 ? `${brl(dif)} acima` : dif < -0.009 ? `${brl(-dif)} abaixo` : "igual"} do menor orçamento (${menor.fornecedor}, ${brl(menor.valor_total)}).`);
    }
    if (d.os.orcamento_justificativa) paragrafo(`Justificativa da escolha: ${d.os.orcamento_justificativa}`);
  } else { y += 8; paragrafo("Nenhum orçamento anexado."); }

  // Ordem de compra
  garantir(90);
  titulo(`${sec()}. Ordem de compra ${d.os.oc_numero ?? "(não emitida)"}${d.os.oc_emitida_em ? ` — emitida em ${dataBr(d.os.oc_emitida_em)}` : ""}`);
  y += 8;
  if (d.itens.length) {
    const g = gruposOrdemCompra(d.itens, d.orcamentos, { desconto: d.os.oc_desconto, frete: d.os.oc_frete });
    const serieLote = (i: ItemOrcamento & { numero_serie?: string | null; lote?: string | null }) =>
      i.tipo === "peca" ? [i.numero_serie ? `Série: ${i.numero_serie}` : "", i.lote ? `Lote: ${i.lote}` : ""].filter(Boolean).join(" · ") || "Série/lote: não informado" : "";
    const linha = (i: ItemOrcamento) => [i.tipo === "servico" ? "Serviço" : "Peça", i.codigo ?? "", [i.descricao, serieLote(i)].filter(Boolean).join("\n"), qtd(i.quantidade), i.unidade ?? "UN", brl(i.valor_unitario), brl(totalItem(i))];
    for (const gr of g.grupos) {
      if (!gr.itens.length && !gr.orc) continue;
      const o = gr.orc;
      if (o || g.grupos.length > 1) {
        garantir(70);
        doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(20);
        const tel = o ? o.telefone ?? (g.grupos.length === 1 ? d.os.fornecedor_telefone : null) : null;
        doc.text(o ? `${g.grupos.length > 1 && o.oc_numero ? `${o.oc_numero} — ` : ""}${o.fornecedor}${o.cnpj ? ` · CNPJ ${o.cnpj}` : ""}${tel ? ` · ${tel}` : ""} · ${statusAprov(o)}` : "Itens incluídos à mão (sem fornecedor)", M, y); y += 2;
      }
      tabela(["Tipo", "Código", "Descrição", "Qtd", "Un", "Valor unit.", "Total"], [...gr.itens.map(linha),
        ...(gr.pecas > 0 ? [["", "", "Subtotal de peças", "", "", "", brl(gr.pecas)]] : []),
        ...(gr.servicos > 0 ? [["", "", "Subtotal de serviços", "", "", "", brl(gr.servicos)]] : []),
        ...(gr.desconto > 0 ? [["", "", `Desconto (${((gr.desconto / (gr.bruto || 1)) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`, "", "", "", `- ${brl(gr.desconto)}`]] : []),
        ...(gr.frete > 0 ? [["", "", "Frete", "", "", "", brl(gr.frete)]] : []),
        ["", "", o ? `Total ${o.oc_numero ?? "da ordem de compra"}` : "Total", "", "", "", brl(gr.total)]],
        { direita: [3, 5, 6], negritoUltima: true, larguras: { 0: 44, 1: 54, 3: 36, 4: 28, 5: 64, 6: 70 } });
    }
    // Com uma OC só, o "Total OC-n" da tabela já é o total: não repete a linha de total geral.
    if (g.grupos.filter((x) => x.itens.length || x.orc).length > 1) {
      garantir(40);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(40);
      doc.text(`Peças e serviços: ${brl(g.totais.bruto)}${g.totais.desconto > 0 ? ` · Descontos: - ${brl(g.totais.desconto)}` : ""}${g.totais.frete > 0 ? ` · Fretes: ${brl(g.totais.frete)}` : ""}`, W - M, y, { align: "right" }); y += 13;
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
      doc.text(`Total geral das ordens de compra: ${brl(g.totais.total)}`, W - M, y, { align: "right" }); y += 20;
    } else y += 4;
  } else paragrafo("Sem peças ou serviços lançados.");

  // Nota fiscal, pagamento e garantia por fornecedor aprovado
  const aprovadosNf = d.orcamentos.filter((o) => o.escolhido);
  if (aprovadosNf.length) {
    titulo(`${sec()}. Nota fiscal, pagamento e garantia`);
    const dias = (v: number | null | undefined) => (v == null ? null : v === 0 ? "sem garantia" : `${v} dias`);
    tabela(["OC / fornecedor", "NF nº / série", "Emissão", "Valor NF", "Condição / vencimento", "Pagamento", "Garantia"], aprovadosNf.map((o) => {
      const f = d.fiscal?.find((x) => x.orcamento_id === o.id);
      const gar = [dias(o.garantia_pecas_dias) && `peças ${dias(o.garantia_pecas_dias)}`, dias(o.garantia_servicos_dias) && `serviços ${dias(o.garantia_servicos_dias)}`, o.garantia_km ? `${o.garantia_km.toLocaleString("pt-BR")} km` : null, o.garantia_obs].filter(Boolean).join(" · ");
      const n2 = f?.nf2_numero ? ` + ${f.nf2_numero}${f.nf2_serie ? ` / ${f.nf2_serie}` : ""}` : "";
      const v = f?.nf_valor != null ? (f.nf2_valor != null ? `${brl(f.nf_valor)} + ${brl(f.nf2_valor)}` : brl(f.nf_valor)) : "—";
      const pags = [pagAnexo(`doc:nf:${o.id}`), pagAnexo(`doc:nf2:${o.id}`)].filter(Boolean).join(", ");
      return [`${o.oc_numero ?? ""} ${o.fornecedor}`, f?.nf_numero ? `${f.nf_numero}${f.nf_serie ? ` / ${f.nf_serie}` : ""}${n2}${pags ? `\n(${pags})` : ""}` : "NÃO INFORMADA", `${dataBr(f?.nf_emissao)}${f?.nf2_emissao && f.nf2_emissao !== f.nf_emissao ? ` · ${dataBr(f.nf2_emissao)}` : ""}`, v,
        `${f?.pagamento_condicao ?? "—"}${f?.pagamento_vencimento ? ` · venc. ${dataBr(f.pagamento_vencimento)}` : ""}`,
        f?.pagamento_data ? `Pago em ${dataBr(f.pagamento_data)}${f.pagamento_valor != null ? ` (${brl(f.pagamento_valor)})` : ""}` : "A pagar", gar || "NÃO DECLARADA"];
    }), { direita: [3], larguras: { 0: 96, 2: 50, 3: 58, 6: 96 } });
    const chaves = (d.fiscal ?? []).flatMap((f) => [f.nf_chave, f.nf2_chave].filter(Boolean).map((c) => `${f.fornecedor} ${c}`));
    if (chaves.length) paragrafo(`Chaves de acesso: ${chaves.join("; ")}`, 7);
    const justs = (d.fiscal ?? []).filter((f) => (f.custo_justificativa ?? "").trim());
    if (justs.length) paragrafo(`Diferença NF × OC justificada: ${justs.map((f) => `${f.fornecedor} — ${f.custo_justificativa}`).join("; ")}`, 7);
    if (d.custoFinal) paragrafo(`Custo final ${d.custoFinal.validado_em ? `validado em ${dataBr(d.custoFinal.validado_em)}` : "(prévia, O.S. não concluída)"}: notas fiscais ${brl(d.custoFinal.nf)} · ordens de compra ${brl(d.custoFinal.oc)}.`, 8);
  }

  } // fim do bloco só da O.S. (cotação e ordem de compra)

  // Fotos antes e depois
  const comImg = d.fotos.filter((f) => f.img);
  const gruposFotos = new Map<string, typeof comImg>();
  for (const f of comImg) { const k = f.compra_item_id ?? ""; gruposFotos.set(k, [...(gruposFotos.get(k) ?? []), f]); }
  const nomeItem = (id: string) => d.itens.find((i) => i.id === id)?.descricao ?? "Peça";
  const cw = (W - 2 * M - 12) / 2, ch = 165;
  const desenhar = (f: (typeof comImg)[number] | undefined, x: number, rot: string) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(rot === "ANTES" ? 180 : 30, rot === "ANTES" ? 60 : 120, 40);
    doc.text(rot, x, y + 9);
    if (!f?.img) { doc.setDrawColor(210); doc.rect(x, y + 13, cw, ch); doc.setTextColor(150); doc.setFont("helvetica", "normal"); doc.text("Sem foto", x + cw / 2, y + 13 + ch / 2, { align: "center" }); return; }
    const s = Math.min(cw / f.img.w, ch / f.img.h);
    const iw = f.img.w * s, ih = f.img.h * s;
    doc.addImage(f.img.dataUrl, "JPEG", x + (cw - iw) / 2, y + 13 + (ch - ih) / 2, iw, ih);
    doc.setDrawColor(210); doc.rect(x, y + 13, cw, ch);
    if (f.legenda) { doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(80); doc.text(doc.splitTextToSize(f.legenda, cw)[0], x, y + 13 + ch + 9); }
  };
  const paresFotos = (fs: typeof comImg) => {
    const antes = fs.filter((f) => f.momento === "antes"), depois = fs.filter((f) => f.momento === "depois");
    const linhas = Math.max(antes.length, depois.length, 1);
    for (let i = 0; i < linhas; i++) {
      const legenda = !!(antes[i]?.legenda || depois[i]?.legenda);
      garantir(ch + (legenda ? 40 : 30));
      desenhar(antes[i], M, "ANTES");
      desenhar(depois[i], M + cw + 12, "DEPOIS");
      y += ch + (legenda ? 38 : 28);
    }
  };
  const tituloGrupo = (t: string) => { garantir(ch + 50); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(20); doc.text(t, M, y); y += 4; };
  const laudoDe = (id: string) => {
    const item = d.itens.find((i) => i.id === id);
    const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    return cor?.laudos.find((l) => l.compra_item_id === id) ?? (item ? cor?.laudos.find((l) => !l.compra_item_id && norm(l.peca) === norm(item.descricao)) : undefined);
  };

  if (laudo) {
    // Relatório técnico: peça a peça — avaria, causa, decisão, justificativa, valor e fotos de antes e depois.
    const pecas = d.itens.filter((i) => i.tipo === "peca");
    garantir(ch + 140);
    titulo(`${sec()}. Relatório técnico de avarias (${pecas.length} peça${pecas.length === 1 ? "" : "s"})`); y += 10;
    if (!pecas.length) paragrafo("Nenhuma peça na ordem de compra.");
    pecas.forEach((p, idx) => {
      const l = laudoDe(p.id);
      tituloGrupo(`${idx + 1}. ${p.descricao}${p.codigo ? ` (${p.codigo})` : ""} — ${qtd(p.quantidade)} ${p.unidade ?? "UN"} · ${brl(totalItem(p))}`);
      y += 8;
      if (l) {
        campos([["Avaria constatada", l.avaria], ["Causa", l.causa ? CAUSAS_CORRETIVA[l.causa] ?? l.causa : "—"], ["Decisão", l.decisao === "reparo" ? "Reparo" : "Troca da peça"]], 1);
        paragrafo(`Justificativa técnica: ${l.justificativa}`);
      } else paragrafo("Justificativa técnica não registrada.");
      paresFotos(gruposFotos.get(p.id) ?? []);
    });
    const gerais = gruposFotos.get("") ?? [];
    if (gerais.length) { tituloGrupo("Fotos gerais da O.S."); paresFotos(gerais); }
  } else {
    if (comImg.length) {
      garantir(165 + 90);
      titulo(`${sec()}. Fotos das peças — antes e depois`); y += 10;
      for (const [k, fs] of gruposFotos) { tituloGrupo(k ? nomeItem(k) : "Fotos gerais da O.S."); paresFotos(fs); }
    }
    // Relatório técnico resumido na O.S. (o completo, com as fotos por peça, sai no botão próprio)
    if (cor) {
      const pecas = d.itens.filter((i) => i.tipo === "peca");
      if (pecas.length) {
        titulo(`${sec()}. Relatório técnico de avarias`);
        tabela(["Peça", "Avaria constatada", "Causa", "Decisão", "Justificativa", "Fotos"], pecas.map((p) => {
          const l = laudoDe(p.id); const fs = gruposFotos.get(p.id) ?? [];
          return [p.descricao, l?.avaria ?? "—", l?.causa ? CAUSAS_CORRETIVA[l.causa] ?? l.causa : "—", l ? (l.decisao === "reparo" ? "Reparo" : "Troca") : "—", l?.justificativa ?? "Não registrada",
            `${fs.some((f) => f.momento === "antes") ? "antes: sim" : "antes: não"} / ${fs.some((f) => f.momento === "depois") ? "depois: sim" : "depois: não"}`];
        }), { larguras: { 0: 90, 2: 58, 3: 40, 5: 62 } });
      }
    }
  // Histórico da cotação
  if (d.historico?.length) {
    titulo(`${sec()}. Histórico da cotação e aprovações`);
    const acao = (h: NonNullable<DadosPdfOs["historico"]>[number]) => ({ incluido: "Orçamento lançado", excluido: "Orçamento excluído", retirado: "Aprovação retirada", ajuste: "Desconto/frete ajustado" } as Record<string, string>)[h.acao]
      ?? (h.aprovacao === "parcial" ? "Aprovado parcial" : "Aprovado completo");
    tabela(["Data e hora", "Usuário", "Ação", "Fornecedor", "Itens", "Valor", "OC", "Justificativa"],
      [...d.historico].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((h) => [
        new Date(h.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }), h.usuario_nome ?? "—", acao(h), h.fornecedor,
        h.qtd_itens_orcamento ? (h.acao === "incluido" || h.acao === "excluido" ? `${h.qtd_itens_orcamento}` : `${h.qtd_itens ?? 0} de ${h.qtd_itens_orcamento}`) : "Inteiro",
        brl(h.total), h.oc_numero ?? "—", h.justificativa ?? ""]),
      { direita: [5], larguras: { 0: 62, 4: 36, 5: 62, 6: 50 } });
  }

  }

  // Checklist de saída (liberação), comparado com a entrada
  if (cor?.saida) {
    titulo(`${sec()}. Checklist de saída do veículo — comparado com a entrada`); y += 8;
    campos([["Hodômetro", km(cor.saida.km)], ["Combustível", cor.saida.combustivel ?? "—"], ["Responsável", nomeRh(cor.saida.responsavel)], ["Realizado em", dh(cor.saida.realizado_em)]], 4);
    const res: Record<string, string> = { corrigido: "Corrigido", nova_avaria: "AVARIA NOVA", mantida: "Continua", ok: "OK" };
    tabela(["Item", "Entrada", "Saída", "Resultado", "Observação na saída"], compararChecklists(cor.entrada, cor.saida).map((c) => [
      c.descricao, c.entrada ? ESTADO_LABEL[c.entrada] : "—", c.saida ? ESTADO_LABEL[c.saida] : "—", res[c.resultado], c.saida === "avaria" ? cor.saida!.itens.find((i) => i.codigo === c.codigo)?.obs ?? "" : ""]),
      { larguras: { 0: 150, 1: 60, 2: 60, 3: 62 } });
    if (cor.saida.observacoes) paragrafo(`Observações: ${cor.saida.observacoes}`, 8);
  }

  // Plano de manutenção do veículo e próxima preventiva (acima das assinaturas)
  if (d.proxima && !laudo && !temDoc("manutencao")) {
    titulo(`${sec()}. Plano de manutenção do veículo e próxima preventiva${d.proxima.situacao === "agendada" ? " — agendada no sistema" : " — previsão (agenda ao concluir a O.S.)"}`);
    const desta = d.proxima.linhas.filter((l) => l.nestaOs);
    const outros = d.proxima.linhas.filter((l) => !l.nestaOs);
    if (desta.length) {
      tabela(["Plano", "Intervalo", "Próxima por km", "Próxima por data", "Situação"],
        desta.map((l) => [`${l.codigo} ${l.nome}`, l.intervalo, km(l.proximoKm), fmtData(l.proximaData), SITUACAO_LABEL[l.situacao]]),
        { larguras: { 2: 70, 3: 70, 4: 56 } });
    } else y += 8;
    if (outros.length) {
      const alerta = outros.filter((l) => l.situacao === "vencido" || l.situacao === "proximo");
      paragrafo(`Demais planos do veículo: ${outros.length}${alerta.length ? ` — vencidos ou próximos: ${alerta.slice(0, 8).map((l) => `${l.codigo} (${km(l.proximoKm)}${l.proximaData ? ` / ${fmtData(l.proximaData)}` : ""})`).join(", ")}${alerta.length > 8 ? ` e mais ${alerta.length - 8}` : ""}` : ", todos em dia"}. Detalhes na Agenda de preventivas.`, 7.5);
    }
    paragrafo(d.proxima.agendamentos.length
      ? `Próxima preventiva: ${d.proxima.agendamentos.map((a) => `${a.codigo} ${textoNorauto(a.nome)} — ${agendamentoLabel(a)}`).join("; ")}. Vale o que ocorrer primeiro: quilometragem ou data.`
      : "Os planos desta O.S. não se repetem (execução única).");
    // Itens da próxima = os mesmos do checklist: só cita a seção em vez de repetir a tabela inteira.
    const chaveItem = (i: { plano_codigo: string | null; codigo: string | null; descricao: string }) => `${i.plano_codigo ?? ""}|${i.codigo ?? ""}|${textoNorauto(i.descricao).trim().toLowerCase()}`;
    const doChecklist = new Set(d.checklist.map(chaveItem));
    const iguais = d.proxima.itens.length === d.checklist.length && d.proxima.itens.every((i) => doChecklist.has(chaveItem(i)));
    if (d.proxima.itens.length && iguais) {
      paragrafo(`Itens da próxima preventiva: os mesmos ${d.proxima.itens.length} itens do checklist desta O.S. (seção ${secChecklist}).`, 8);
    } else if (d.proxima.itens.length) {
      garantir(60);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(20);
      doc.text(`Itens da próxima preventiva — os mesmos da O.S. nº ${d.os.numero} (${d.proxima.itens.length})`, M, y); y += 2;
      tabela(["Plano", "Item", "Descrição"], d.proxima.itens.map((i) => [i.plano_codigo ?? "Adicional", i.codigo ?? "", textoNorauto(i.descricao)]), { larguras: { 0: 60, 1: 34 } });
    }
  }

  // Atestado de freio, rodas e direção (assinado junto com a O.S.)
  if (d.atestado !== undefined && !laudo && !temDoc("atestado")) {
    titulo(`${sec()}. Atestado de sistema de freio, rodas e direção`);
    if (d.atestado) {
      y += 8;
      campos([["Inspeção", dh(d.atestado.inspecao_em)], ["Responsável", `${d.atestado.responsavel ?? "—"}${d.atestado.funcao ? ` (${d.atestado.funcao})` : ""}`], ["Hodômetro", km(d.atestado.km)]]);
      const rot = { ok: "Conforme (OK)", nc: "NÃO CONFORME (NC)", na: "Não se aplica (NA)" } as const;
      tabela(["Item", "Avaliação", "Observação"], itensAtestado(d.atestado.itens).map((i) => [i.descricao, i.estado ? rot[i.estado] : "PENDENTE", i.obs ?? ""]), { larguras: { 0: 170, 1: 100 } });
      if (d.atestado.observacoes) paragrafo(`Observações: ${d.atestado.observacoes}`, 8);
    } else { y += 8; paragrafo("Atestado ainda não preenchido."); }
  }

  // Aceite técnico
  titulo(`${sec()}. Aceite técnico`); y += 8;
  if (d.aceite) {
    campos([["Parecer", d.aceite.parecer], ["Aceite dado por", d.aceite.por ?? "—"], ["Data", dh(d.aceite.em)]]);
    if (d.aceite.obs) paragrafo(`${d.aceite.parecer.startsWith("Aprovado com") ? "Ressalva" : "Observações"}: ${d.aceite.obs}`);
  } else paragrafo("Parecer técnico de aceite ainda não registrado.");

  // Encerramento e assinaturas
  // Mecânico, líder, km e situação já estão em "Dados da O.S.": aqui só as observações finais e as assinaturas.
  titulo(`${sec()}. ${laudo ? "Conclusão técnica e assinaturas" : "Encerramento e assinaturas"}`); y += 8;
  if (d.os.observacoes) paragrafo(`Observações: ${d.os.observacoes}`);
  if (docs) paragrafo(`Documentos desta O.S., cada um em página própria e com as mesmas assinaturas: ${docs.quais.map((q) => `${DOCUMENTO_LABEL[q]} (p. ${pagDoc(q)})`).join(" · ")}.`, 8);
  const assinMec = d.assinaturas?.find((a) => a.papel === "mecanico");
  const assinResp = d.assinaturas?.find((a) => a.papel === "responsavel");
  garantir(110); y += 52;
  const fornecedoresOs = d.orcamentos.filter((o) => o.escolhido).map((o) => o.fornecedor).join(" / ") || d.os.fornecedor;
  type BlocoAssin = [string, string | null | undefined, NonNullable<DadosPdfOs["assinaturas"]>[number] | undefined];
  // Preventiva: só líder da oficina/fornecedor, assistente de manutenção e gestor Norauto.
  const assinLider = d.assinaturas?.find((a) => a.papel === "lider");
  const assinAssist = d.assinaturas?.find((a) => a.papel === "assistente");
  const assin: BlocoAssin[] = d.os.tipo === "preventiva"
    ? [[rotuloPapel("lider", "preventiva"), assinLider?.nome ?? ([d.os.lider, fornecedoresOs].filter(Boolean).join(" / ") || null), assinLider],
       [rotuloPapel("assistente", "preventiva"), assinAssist?.nome, assinAssist],
       [rotuloPapel("responsavel", "preventiva"), assinResp?.nome, assinResp]]
    : [["Mecânico executor", assinMec?.nome ?? d.os.mecanico, assinMec], ["Líder de oficina", d.os.lider, undefined],
       [d.orcamentos.filter((o) => o.escolhido).length > 1 ? "Fornecedores" : "Fornecedor", fornecedoresOs, undefined], ["Responsável Norauto", assinResp?.nome, assinResp]];
  const aw = (W - 2 * M - (assin.length - 1) * 14) / assin.length;
  assin.forEach(([rot, nome, a], i) => {
    const x = M + i * (aw + 14);
    if (a?.png) {
      try {
        const p = doc.getImageProperties(a.png);
        const s = Math.min(aw / p.width, 44 / p.height);
        doc.addImage(a.png, "PNG", x + (aw - p.width * s) / 2, y - 2 - p.height * s, p.width * s, p.height * s);
      } catch { /* imagem inválida: fica só o nome */ }
    }
    doc.setDrawColor(60); doc.line(x, y, x + aw, y);
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(30); doc.text(rot, x + aw / 2, y + 10, { align: "center" });
    const linhasNome: string[] = nome ? nome.split(" / ").flatMap((n) => doc.splitTextToSize(n, aw) as string[]).slice(0, 4) : [];
    if (nome) { doc.setFont("helvetica", "normal"); doc.setTextColor(90); linhasNome.forEach((l, k) => doc.text(l, x + aw / 2, y + 20 + k * 9, { align: "center" })); }
    if (a) { doc.setFontSize(6.5); doc.setTextColor(30, 120, 40); doc.text(`Assinado em ${new Date(a.assinado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`, x + aw / 2, y + 29, { align: "center" }); }
  });
  y += 50 + Math.max(0, d.orcamentos.filter((o) => o.escolhido).length - 1) * 18;
  if (d.assinaturas?.length) {
    titulo("Registro das assinaturas eletrônicas");
    tabela(["Papel", "Nome", "CPF / matrícula", "Data e hora", "Endereço de acesso", "Código de conferência"],
      d.assinaturas.map((a) => [rotuloPapel(a.papel, d.os.tipo), a.nome, a.documento ?? "—",
        new Date(a.assinado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), a.ip ?? "—", a.codigo]));
    paragrafo("Assinaturas feitas pelo link individual enviado a cada assinante, após conferência dos serviços desta O.S.", 7.5);
  }

  // Documentos da O.S. logo após o relatório (antes dos anexos), com rodapé próprio de cada documento.
  const rodapesDocs: Record<number, string> = {};
  if (docs) {
    const r = desenharDocumentosOs({ doc, autoTable, logos, faixa }, docs.dados, docs.quais, true);
    Object.assign(rodapesDocs, r.rodapes);
    for (const [q, p] of Object.entries(r.inicio)) paginasImagens[`documento:${q}`] = p;
  }

  // Documentos enviados como foto (B.O., CNH, CRLV…): uma página por imagem.
  for (const o of d.documentosImagens ?? []) {
    novaPagina();
    if (o.chave) paginasImagens[o.chave] = doc.getNumberOfPages();
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...NAVY);
    doc.text(`Anexo — Documento: ${o.nome}`, M, y); y += 12;
    const s = Math.min((W - 2 * M) / o.img.w, (H - y - 40) / o.img.h);
    doc.addImage(o.img.dataUrl, "JPEG", M, y, o.img.w * s, o.img.h * s);
  }

  // Orçamentos enviados como foto: uma página por imagem (os PDFs entram depois como anexo).
  for (const o of laudo ? [] : d.orcamentosImagens) {
    novaPagina();
    if (o.chave) paginasImagens[o.chave] = doc.getNumberOfPages();
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...NAVY);
    doc.text(`Anexo — Orçamento: ${o.nome}`, M, y); y += 12;
    const s = Math.min((W - 2 * M) / o.img.w, (H - y - 40) / o.img.h);
    doc.addImage(o.img.dataUrl, "JPEG", M, y, o.img.w * s, o.img.h * s);
  }

  // Numeração única do arquivo inteiro (relatório + anexos em PDF juntados depois).
  const paginas = doc.getNumberOfPages();
  const total = Math.max(paginas, d.anexos?.total ?? 0);
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p); doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140);
    doc.text(`${rodapesDocs[p] ?? `O.S. nº ${d.os.numero}`} · gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · página ${p} de ${total}`, W / 2, H - 18, { align: "center" });
  }
  return { blob: doc.output("blob"), paginas, paginasImagens };
}
