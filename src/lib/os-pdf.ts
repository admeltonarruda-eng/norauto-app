// PDF da O.S. completa (gerado no navegador): dados da O.S., checklist, mapa de cotação, ordem de compra
// (peças e serviços), fotos de antes e depois e assinaturas. Orçamentos em PDF entram como anexo depois (pdf-anexos).
import { totaisOrdemCompra, totalItem, menorOrcamento, acimaDoMenor, type ItemOrcamento } from "./os-compra";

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
  veiculo: { placa: string; modelo: string | null } | null;
  contrato: { id: string; cnpj: string | null; contratada: string | null; numero_contrato: string | null } | null;
  checklist: { plano_codigo: string | null; codigo: string | null; descricao: string; feito: boolean }[];
  orcamentos: { id: string; fornecedor: string; cnpj: string | null; telefone: string | null; numero: string | null; data_orcamento: string | null; prazo_dias: number | null; valor_pecas: number; valor_servicos: number; valor_total: number; valor_desconto?: number; valor_frete?: number; escolhido: boolean; arquivo_nome: string | null }[];
  itens: (ItemOrcamento & { id: string })[];
  fotos: { momento: "antes" | "depois"; compra_item_id: string | null; legenda: string | null; img: ImagemPdf | null }[];
  orcamentosImagens: { nome: string; img: ImagemPdf }[];
  rotulos: { tipo: string; status: string; causa?: string | null; prioridade?: string | null };
  /** Assinaturas eletrônicas feitas pelo link (mecânico executor e responsável Norauto). */
  assinaturas?: { papel: "mecanico" | "responsavel"; nome: string; documento: string | null; assinado_em: string; png: string | null; codigo: string; ip: string | null }[];
};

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

export async function gerarPdfOs(d: DadosPdfOs): Promise<Blob> {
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

  // Cabeçalho
  topo();
  y = 70;
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...NAVY);
  doc.text(`Ordem de serviço nº ${d.os.numero}`, W / 2, y, { align: "center" }); y += 15;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(80);
  const sub = `${d.veiculo?.placa ?? ""} ${d.veiculo?.modelo ?? ""} · ${d.rotulos.tipo}${d.os.tipo === "preventiva" && d.os.planos.length ? ` ${d.os.planos.join(" + ")}` : d.os.categoria ? ` — ${d.os.categoria}` : ""} · ${d.rotulos.status}`;
  doc.text(sub, W / 2, y, { align: "center" }); y += 22;

  titulo("1. Dados da O.S."); y += 8;
  campos([
    ["Abertura", dataBr(d.os.aberta_em)], ["Agendada para", dataBr(d.os.data_agendada)], ["Conclusão", d.os.concluida_em ? dataBr(d.os.concluida_em) : "—"],
    ["Km abertura", km(d.os.km_abertura)], ["Km encerramento", km(d.os.km_fechamento)], ["Ordem de compra", d.os.oc_numero ?? "Não emitida"],
    ["Contrato", d.contrato ? `${d.contrato.contratada ?? ""} · ${d.contrato.numero_contrato ?? ""}` : "Sem contrato"],
    ["Fornecedor", `${d.os.fornecedor ?? "—"}${d.os.fornecedor_telefone ? ` · ${d.os.fornecedor_telefone}` : ""}`],
    ...(d.os.tipo === "corretiva" ? [["Causa", d.rotulos.causa ?? "—"], ["Prioridade", d.rotulos.prioridade ?? "—"]] as [string, string][] : []),
  ], 2);
  if (d.os.descricao) paragrafo(`${d.os.tipo === "corretiva" ? "Problema relatado" : "Observação"}: ${d.os.descricao}`);

  if (d.checklist.length) {
    titulo(d.os.tipo === "corretiva" ? "2. Serviços executados" : "2. Checklist da preventiva");
    tabela(["Plano", "Item", "Descrição", "Situação"], d.checklist.map((i) => [i.plano_codigo ?? "Corretiva", i.codigo ?? "", i.descricao, i.feito ? "Feito" : "Pendente"]), { larguras: { 0: 60, 1: 34, 3: 52 } });
  }

  // Mapa de cotação
  titulo(`3. Mapa de cotação (${d.orcamentos.length} orçamento${d.orcamentos.length === 1 ? "" : "s"})`);
  if (d.orcamentos.length) {
    const menor = menorOrcamento(d.orcamentos);
    tabela(["Fornecedor", "CNPJ / telefone", "Nº / data", "Prazo", "Peças", "Serviços", "Desconto", "Frete", "Total", ""],
      d.orcamentos.map((o) => [o.fornecedor, [o.cnpj, o.telefone].filter(Boolean).join(" · ") || "—", `${o.numero ?? "—"} · ${dataBr(o.data_orcamento)}`,
        o.prazo_dias != null ? `${o.prazo_dias} dia(s)` : "—", brl(o.valor_pecas), brl(o.valor_servicos),
        o.valor_desconto ? `- ${brl(o.valor_desconto)}` : "—", o.valor_frete ? brl(o.valor_frete) : "—", brl(o.valor_total),
        [o.escolhido ? "ESCOLHIDO" : "", menor?.id === o.id ? "Menor valor" : ""].filter(Boolean).join(" · ")]),
      { direita: [4, 5, 6, 7, 8] });
    const esc = d.orcamentos.find((o) => o.escolhido);
    const acima = esc ? acimaDoMenor(d.orcamentos, esc.id) : null;
    if (esc) paragrafo(`Fornecedor escolhido: ${esc.fornecedor} (${brl(esc.valor_total)})${acima ? ` — ${brl(acima.valor)} (${(acima.pct * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%) acima do menor orçamento.` : " — menor valor da cotação."}`);
    if (d.os.orcamento_justificativa) paragrafo(`Justificativa da escolha: ${d.os.orcamento_justificativa}`);
  } else { y += 8; paragrafo("Nenhum orçamento anexado."); }

  // Ordem de compra
  garantir(90);
  titulo(`4. Ordem de compra ${d.os.oc_numero ?? "(não emitida)"}${d.os.oc_emitida_em ? ` — emitida em ${dataBr(d.os.oc_emitida_em)}` : ""}`);
  y += 8;
  if (d.itens.length) {
    const t = totaisOrdemCompra(d.itens, d.os.oc_desconto, d.os.oc_frete);
    const linha = (i: ItemOrcamento) => [i.codigo ?? "", i.descricao, qtd(i.quantidade), i.unidade ?? "UN", brl(i.valor_unitario), brl(totalItem(i))];
    const pecas = d.itens.filter((i) => i.tipo === "peca"), servs = d.itens.filter((i) => i.tipo === "servico");
    if (pecas.length) { paragrafo("Peças", 9); y -= 6; tabela(["Código", "Peça", "Qtd", "Un", "Valor unit.", "Total"], [...pecas.map(linha), ["", "Subtotal de peças", "", "", "", brl(t.pecas)]], { direita: [2, 4, 5], negritoUltima: true, larguras: { 0: 60, 2: 40, 3: 30, 4: 70, 5: 74 } }); }
    if (servs.length) { paragrafo("Serviços", 9); y -= 6; tabela(["Código", "Serviço", "Qtd", "Un", "Valor unit.", "Total"], [...servs.map(linha), ["", "Subtotal de serviços", "", "", "", brl(t.servicos)]], { direita: [2, 4, 5], negritoUltima: true, larguras: { 0: 60, 2: 40, 3: 30, 4: 70, 5: 74 } }); }
    garantir(60);
    if (t.desconto > 0 || t.frete > 0) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(40);
      doc.text(`Peças e serviços: ${brl(t.bruto)}`, W - M, y, { align: "right" }); y += 12;
      if (t.desconto > 0) { doc.setTextColor(30, 120, 40); doc.text(`Desconto: - ${brl(t.desconto)} (${((t.desconto / t.bruto) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`, W - M, y, { align: "right" }); y += 12; }
      if (t.frete > 0) { doc.setTextColor(40); doc.text(`Frete: ${brl(t.frete)}`, W - M, y, { align: "right" }); y += 12; }
      y += 2;
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
    doc.text(`Total da ordem de compra: ${brl(t.total)}`, W - M, y, { align: "right" }); y += 20;
  } else paragrafo("Sem peças ou serviços lançados.");

  // Fotos antes e depois
  const comImg = d.fotos.filter((f) => f.img);
  if (comImg.length) {
    garantir(165 + 90);
    titulo("5. Fotos das peças — antes e depois"); y += 10;
    const grupos = new Map<string, typeof comImg>();
    for (const f of comImg) { const k = f.compra_item_id ?? ""; grupos.set(k, [...(grupos.get(k) ?? []), f]); }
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
    for (const [k, fs] of grupos) {
      const antes = fs.filter((f) => f.momento === "antes"), depois = fs.filter((f) => f.momento === "depois");
      const linhas = Math.max(antes.length, depois.length);
      garantir(ch + 50);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(20);
      doc.text(k ? nomeItem(k) : "Fotos gerais da O.S.", M, y); y += 4;
      for (let i = 0; i < linhas; i++) {
        garantir(ch + 30);
        desenhar(antes[i], M, "ANTES");
        desenhar(depois[i], M + cw + 12, "DEPOIS");
        y += ch + 28;
      }
    }
  }

  // Encerramento e assinaturas
  titulo("6. Encerramento"); y += 8;
  campos([["Mecânico executor", d.os.mecanico ?? "—"], ["Líder de oficina", d.os.lider ?? "—"], ["Km encerramento", km(d.os.km_fechamento)]]);
  if (d.os.observacoes) paragrafo(`Observações: ${d.os.observacoes}`);
  const assinMec = d.assinaturas?.find((a) => a.papel === "mecanico");
  const assinResp = d.assinaturas?.find((a) => a.papel === "responsavel");
  garantir(110); y += 52;
  const assin: [string, string | null | undefined, NonNullable<DadosPdfOs["assinaturas"]>[number] | undefined][] = [
    ["Mecânico executor", assinMec?.nome ?? d.os.mecanico, assinMec], ["Líder de oficina", d.os.lider, undefined],
    ["Fornecedor", d.orcamentos.find((o) => o.escolhido)?.fornecedor ?? d.os.fornecedor, undefined], ["Responsável Norauto", assinResp?.nome, assinResp]];
  const aw = (W - 2 * M - 3 * 14) / 4;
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
    if (nome) { doc.setFont("helvetica", "normal"); doc.setTextColor(90); doc.text(doc.splitTextToSize(nome, aw)[0], x + aw / 2, y + 20, { align: "center" }); }
    if (a) { doc.setFontSize(6.5); doc.setTextColor(30, 120, 40); doc.text(`Assinado em ${new Date(a.assinado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`, x + aw / 2, y + 29, { align: "center" }); }
  });
  y += 50;
  if (d.assinaturas?.length) {
    titulo("Registro das assinaturas eletrônicas");
    tabela(["Papel", "Nome", "CPF / matrícula", "Data e hora", "Endereço de acesso", "Código de conferência"],
      d.assinaturas.map((a) => [a.papel === "mecanico" ? "Mecânico executor" : "Responsável Norauto", a.nome, a.documento ?? "—",
        new Date(a.assinado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), a.ip ?? "—", a.codigo]));
    paragrafo("Assinaturas feitas pelo link individual enviado a cada assinante, após conferência dos serviços desta O.S.", 7.5);
  }

  // Orçamentos enviados como foto: uma página por imagem (os PDFs entram depois como anexo).
  for (const o of d.orcamentosImagens) {
    novaPagina();
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...NAVY);
    doc.text(`Anexo — Orçamento: ${o.nome}`, M, y); y += 12;
    const s = Math.min((W - 2 * M) / o.img.w, (H - y - 40) / o.img.h);
    doc.addImage(o.img.dataUrl, "JPEG", M, y, o.img.w * s, o.img.h * s);
  }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140);
    doc.text(`O.S. nº ${d.os.numero} · gerado em ${new Date().toLocaleString("pt-BR")} · página ${p} de ${total}`, W / 2, H - 18, { align: "center" });
  }
  return doc.output("blob");
}
