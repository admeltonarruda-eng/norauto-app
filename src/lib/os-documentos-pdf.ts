import { nomeRh } from "@/lib/nome-rh";
// Documentos para impressão junto com a O.S. (gerados no navegador): Plano de preventiva, Atestado de freio, rodas e direção
// e Plano de manutenção do veículo (histórico + programadas). As assinaturas são as mesmas da O.S. (link de assinatura).
import { rotuloPapel, type PapelAssinatura } from "@/lib/os-assinatura";
import { faixaLabel, itensAtestado, veiculoPesado, type Atestado, type Cronograma, type EstadoAtestado, type GrupoPlanoPreventiva } from "./os-documentos";
import { SITUACAO_LABEL, agendamentoLabel, fmtData, textoNorauto, type LinhaPlanoVeiculo, type ProximaDaOs } from "./manutencao";

export type QualDocumento = "preventiva" | "atestado" | "manutencao";
export const DOCUMENTO_LABEL: Record<QualDocumento, string> = {
  preventiva: "Plano de preventiva", atestado: "Atestado de freio, rodas e direção", manutencao: "Plano de manutenção do veículo",
};

export type AssinaturaDoc = { papel: PapelAssinatura; nome: string; documento: string | null; assinado_em: string; png: string | null; codigo: string };
export type HistoricoDoc = { numero: number; tipo: string; aberta_em: string; concluida_em: string | null; km: number | null; servico: string; fornecedor: string | null; status: string };
export type DadosDocumentosOs = {
  os: { numero: number; tipo: string; planos: string[]; aberta_em: string; concluida_em: string | null; data_agendada: string | null; km_abertura: number | null; km_fechamento: number | null;
    mecanico: string | null; lider: string | null; observacoes: string | null; fornecedor: string | null };
  veiculo: { placa: string; modelo: string | null; montadora: string | null; ano_modelo: string | null; chassi: string | null; tipo: string | null; tag: string | null; km_atual: number | null } | null;
  contrato: { id: string; cnpj: string | null; contratada: string | null; numero_contrato: string | null; unidade: string | null } | null;
  preventiva?: { grupos: GrupoPlanoPreventiva[]; kmProgramado: number | null } | null;
  atestado?: Atestado | null;
  manutencao?: { cronograma: Cronograma; linhas: LinhaPlanoVeiculo[]; historico: HistoricoDoc[]; proxima: ProximaDaOs | null } | null;
  /** Assinaturas já feitas na O.S. (preventiva: líder da oficina/fornecedor, assistente e gestor Norauto; demais: mecânico e responsável Norauto). */
  assinaturas: AssinaturaDoc[];
};

const NAVY: [number, number, number] = [37, 38, 122];
const km = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR")} km`);
const dataBr = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const dh = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
const hora = (s: string | null | undefined) => (s ? new Date(s).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "—");
const diaSp = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

type Logos = typeof import("./client-logo");
/** jsPDF já aberto (o da O.S. ou um novo) para desenhar os documentos nele. */
export type ContextoPdfDocumentos = {
  doc: import("jspdf").jsPDF; autoTable: typeof import("jspdf-autotable").default; logos: Logos; faixa: Awaited<ReturnType<Logos["prepararFaixaLogos"]>>;
};

/** Ordem dos documentos que acompanham a O.S. (atestado só quando exigido ou preenchido). */
export function documentosDaOs(tipo: string, comAtestado: boolean): QualDocumento[] {
  return [...(tipo === "preventiva" ? ["preventiva" as const] : []), ...(comAtestado ? ["atestado" as const] : []), "manutencao" as const];
}

export async function gerarPdfDocumentosOs(d: DadosDocumentosOs, quais: QualDocumento[]): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(d.contrato ? { contractId: d.contrato.id, cnpj: d.contrato.cnpj, nome: d.contrato.contratada } : null);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const { rodapes } = desenharDocumentosOs({ doc, autoTable, logos, faixa }, d, quais, false);
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140);
    doc.text(`${rodapes[p] ?? `O.S. nº ${d.os.numero}`} · gerado em ${new Date().toLocaleString("pt-BR")} · página ${p} de ${total}`, W / 2, H - 18, { align: "center" });
  }
  return doc.output("blob");
}

/**
 * Desenha os documentos, cada um começando em página própria. `continuar` = o jsPDF já tem páginas (a O.S.): o primeiro
 * documento abre página nova. Devolve o rótulo de rodapé de cada página desenhada e a página inicial de cada documento.
 */
export function desenharDocumentosOs(ctx: ContextoPdfDocumentos, d: DadosDocumentosOs, quais: QualDocumento[], continuar: boolean) {
  const { doc, autoTable, logos, faixa } = ctx;
  const inicio: Partial<Record<QualDocumento, number>> = {};
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  const ultimoY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const rodapes: Record<number, string> = {};
  let atual = "";
  let y = continuar ? 1 : 0;
  const topo = () => { logos.desenharFaixaLogos(doc, faixa, { top: 14, margin: M, altura: 30 }); rodapes[doc.getNumberOfPages()] = atual; };
  const novaPagina = () => { doc.addPage(); topo(); y = 64; };
  const garantir = (alt: number) => { if (y + alt > H - 40) novaPagina(); };
  const titulo = (t: string) => { garantir(40); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(t, M, y); y += 6; };
  const paragrafo = (t: string, tam = 8.5) => { doc.setFont("helvetica", "normal"); doc.setFontSize(tam); doc.setTextColor(30); const ls = doc.splitTextToSize(t, W - 2 * M); garantir(ls.length * 11 + 4); doc.text(ls, M, y); y += ls.length * 11 + 6; };
  // Valor longo quebra em até 2 linhas (a linha cresce junto) em vez de ser cortado.
  const campos = (pares: [string, string][], colunas = 3) => {
    const cw = (W - 2 * M) / colunas;
    const linhas: { k: string; kw: number; ls: string[] }[][] = [];
    for (let i = 0; i < pares.length; i += colunas) linhas.push(pares.slice(i, i + colunas).map(([k, v]) => {
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5);
      const kw = doc.getTextWidth(`${k}: `);
      doc.setFont("helvetica", "bold"); doc.setFontSize(8);
      return { k, kw, ls: (doc.splitTextToSize(v || "—", cw - kw - 10) as string[]).slice(0, 2) };
    }));
    const alturas = linhas.map((l) => 16 + (Math.max(...l.map((c) => c.ls.length)) - 1) * 9);
    const total = alturas.reduce((a, b) => a + b, 0);
    garantir(total + 8);
    doc.setDrawColor(200); doc.rect(M, y - 10, W - 2 * M, total + 4);
    linhas.forEach((l, li) => {
      l.forEach(({ k, kw, ls }, j) => {
        doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(110); doc.text(`${k}:`, M + 4 + j * cw, y);
        doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.setFontSize(8);
        ls.forEach((t, n) => doc.text(t, M + 4 + j * cw + kw, y + n * 9));
      });
      y += alturas[li];
    });
    y += 6;
  };
  const tabela = (head: string[], body: (string | number)[][], opts: { centro?: number[]; larguras?: Record<number, number>; cor?: (lin: number, col: number) => [number, number, number] | null; fonte?: number; grupo?: (lin: number) => boolean } = {}) => {
    autoTable(doc, {
      startY: y + 2, margin: { left: M, right: M, top: 60 }, head: [head], body,
      styles: { fontSize: opts.fonte ?? 7.5, cellPadding: 2.5, lineColor: [205, 205, 215], lineWidth: 0.4 }, headStyles: { fillColor: NAVY, fontSize: opts.fonte ?? 7.5 },
      columnStyles: Object.fromEntries([
        ...(opts.centro ?? []).map((i) => [i, { halign: "center" as const }]),
        ...Object.entries(opts.larguras ?? {}).map(([i, w]) => [i, { cellWidth: w, ...((opts.centro ?? []).includes(Number(i)) ? { halign: "center" as const } : {}) }]),
      ]),
      didParseCell: (c) => {
        if (c.section === "head" && (opts.centro ?? []).includes(c.column.index)) c.cell.styles.halign = "center";
        if (c.section === "body" && opts.grupo?.(c.row.index)) { c.cell.styles.fillColor = [232, 233, 246]; c.cell.styles.fontStyle = "bold"; c.cell.styles.textColor = NAVY; }
        const f = c.section === "body" ? opts.cor?.(c.row.index, c.column.index) : null;
        if (f) { c.cell.styles.fillColor = f; c.cell.styles.fontStyle = "bold"; }
      },
      didDrawPage: () => topo(),
    });
    y = ultimoY() + 14;
  };
  const cabecalho = (t: string, sub: string) => {
    if (doc.getNumberOfPages() > 1 || y > 0) { doc.addPage(); }
    topo(); y = 68;
    inicio[qAtual] = doc.getNumberOfPages();
    doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(...NAVY);
    doc.splitTextToSize(t, W - 2 * M).forEach((l: string) => { doc.text(l, W / 2, y, { align: "center" }); y += 15; });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90);
    doc.text(sub, W / 2, y, { align: "center" }); y += 20;
  };
  const assinMec = d.assinaturas.find((a) => a.papel === "mecanico");
  const assinResp = d.assinaturas.find((a) => a.papel === "responsavel");
  const assinLider = d.assinaturas.find((a) => a.papel === "lider");
  const assinAssist = d.assinaturas.find((a) => a.papel === "assistente");
  // Mesmas assinaturas da O.S.: na preventiva são o líder da oficina/fornecedor, o assistente de manutenção e o gestor Norauto.
  const blocosOs = (rotOficina: string, nomeOficina: string | null | undefined) => d.os.tipo === "preventiva"
    ? [{ rot: rotuloPapel("lider", "preventiva"), nome: assinLider?.nome ?? d.os.lider ?? d.os.fornecedor, a: assinLider },
       { rot: rotuloPapel("assistente", "preventiva"), nome: assinAssist?.nome ?? null, a: assinAssist },
       { rot: rotuloPapel("responsavel", "preventiva"), nome: assinResp?.nome ?? null, a: assinResp }]
    : [{ rot: rotOficina, nome: nomeOficina, a: assinMec }, { rot: "Responsável Norauto", nome: null, a: assinResp }];
  const assinar = (blocos: { rot: string; nome: string | null | undefined; a?: AssinaturaDoc }[]) => {
    garantir(120); y += 54;
    const aw = (W - 2 * M - (blocos.length - 1) * 18) / blocos.length;
    blocos.forEach(({ rot, nome, a }, i) => {
      const x = M + i * (aw + 18);
      if (a?.png) {
        try {
          const p = doc.getImageProperties(a.png);
          const s = Math.min(aw / p.width, 46 / p.height);
          doc.addImage(a.png, "PNG", x + (aw - p.width * s) / 2, y - 2 - p.height * s, p.width * s, p.height * s);
        } catch { /* imagem inválida: fica só o nome */ }
      }
      doc.setDrawColor(60); doc.line(x, y, x + aw, y);
      doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(30); doc.text(rot, x + aw / 2, y + 10, { align: "center" });
      doc.setFont("helvetica", "normal"); doc.setTextColor(90);
      if (a?.nome ?? nome) doc.text(doc.splitTextToSize(a?.nome ?? nome ?? "", aw)[0], x + aw / 2, y + 19, { align: "center" });
      doc.setFontSize(6.5);
      // Texto quebrado na largura do bloco: com 3 assinaturas não invade o bloco vizinho nem a margem.
      const status = a ? `Assinado na O.S. em ${dh(a.assinado_em)} · código ${a.codigo}` : "Assinatura pendente na O.S. — data: ____/____/______";
      if (a) doc.setTextColor(30, 120, 40); else doc.setTextColor(150);
      (doc.splitTextToSize(status, aw) as string[]).slice(0, 2).forEach((l, k) => doc.text(l, x + aw / 2, y + 28 + k * 8, { align: "center" }));
    });
    y += 48;
    doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(120);
    doc.text(`Assinaturas eletrônicas da O.S. nº ${d.os.numero} (link individual de cada assinante) — as mesmas da ordem de serviço.`, M, y); y += 10;
  };
  const v = d.veiculo;
  // "TOYOTA (AUTOMÓVEIS)" + "TOYOTA HILUX…": o modelo já traz a marca, então sai só o modelo (cabe no campo, sem repetir).
  const marca1 = (v?.montadora ?? "").trim().split(/\s+/)[0]?.toUpperCase() ?? "";
  const veicNome = (v?.modelo && marca1 && v.modelo.toUpperCase().startsWith(marca1) ? v.modelo : [v?.montadora, v?.modelo].filter(Boolean).join(" ")) || "—";
  const unidade = [d.contrato?.contratada, d.contrato?.unidade].filter(Boolean).join(" · ") || "Norauto";
  const X = (m: EstadoAtestado | null, alvo: EstadoAtestado) => (m === alvo ? "X" : "");
  const corMarca: Record<EstadoAtestado, [number, number, number]> = { ok: [214, 240, 220], nc: [250, 214, 214], na: [236, 236, 236] };

  let qAtual: QualDocumento = quais[0] ?? "manutencao";
  for (const q of quais) {
    qAtual = q;
    atual = `O.S. nº ${d.os.numero} · ${DOCUMENTO_LABEL[q]}`;

    if (q === "preventiva" && d.preventiva) {
      cabecalho("PLANO DE MANUTENÇÃO PREVENTIVA DE VEÍCULOS / EQUIPAMENTOS", `O.S. nº ${d.os.numero} · Preventiva ${d.os.planos.join(" + ")}`);
      campos([["Prefixo / TAG", v?.tag ?? "—"], ["Veículo / equipamento", veicNome], ["Ano", v?.ano_modelo ?? "—"], ["Placa", v?.placa ?? "—"],
        ["Plano", d.os.planos.join(" + ") || "—"], ["Data", dataBr(d.os.concluida_em ?? d.os.data_agendada ?? d.os.aberta_em)],
        ["Km / horímetro programado", km(d.preventiva.kmProgramado)], ["Km / horímetro executado", km(d.os.km_fechamento)], ["Unidade usuária", unidade]], 3);
      let n = 0;
      const corpo: (string | number)[][] = [];
      const grupoLinhas = new Set<number>();
      const marcas: (EstadoAtestado | null)[] = [];
      for (const g of d.preventiva.grupos) {
        grupoLinhas.add(corpo.length); marcas.push(null);
        corpo.push(["", `Plano ${g.nome}`, "OK", "NC", "NA", ""]);
        for (const i of g.itens) { n++; marcas.push(i.marca); corpo.push([n, i.descricao, X(i.marca, "ok"), X(i.marca, "nc"), X(i.marca, "na"), i.medicao ?? ""]); }
      }
      titulo(`Tarefas: ${d.preventiva.grupos.length} plano(s), ${n} item(ns)`);
      tabela(["Nº", "Itens verificados", "OK", "NC", "NA", "Medição / observação"], corpo, {
        centro: [0, 2, 3, 4], larguras: { 0: 22, 2: 24, 3: 24, 4: 24, 5: 150 }, grupo: (l) => grupoLinhas.has(l),
        cor: (l, c) => { const m = marcas[l]; return m && ((m === "ok" && c === 2) || (m === "nc" && c === 3) || (m === "na" && c === 4)) ? corMarca[m] : null; },
      });
      titulo("Observações"); y += 6;
      // Junto da O.S. as observações gerais já saem no encerramento: aqui só a referência, sem repetir o texto.
      paragrafo(continuar && d.os.observacoes ? `Observações gerais no encerramento da O.S. nº ${d.os.numero}.` : d.os.observacoes ? textoNorauto(d.os.observacoes) : "Sem observações.");
      assinar(blocosOs("Responsável pela manutenção — oficina", d.os.mecanico));
    }

    if (q === "atestado") {
      const a = d.atestado;
      cabecalho("ATESTADO DE SISTEMA DE FREIO, RODAS E DIREÇÃO", `${veiculoPesado(v?.tipo) ? "Veículo pesado" : "Veículo leve e EMS"} · O.S. nº ${d.os.numero}`);
      titulo("Descrição"); y += 8;
      campos([["Tipo", v?.tipo ?? "—"], ["Km", km(a?.km ?? d.os.km_fechamento ?? d.os.km_abertura)], ["Fabricante / modelo", veicNome], ["Ano", v?.ano_modelo ?? "—"],
        ["Unidade usuária", unidade], ["Identificação / prefixo / TAG", v?.tag ?? "—"], ["Placa", v?.placa ?? "—"], ["Chassi", v?.chassi ?? "—"]], 2);
      titulo("Avaliação técnica");
      const itens = itensAtestado(a?.itens ?? []);
      tabela(["Descrição", "Conforme (OK)", "Não conforme (NC)", "Não se aplica (NA)", "Observação"], itens.map((i) => [i.descricao, X(i.estado, "ok"), X(i.estado, "nc"), X(i.estado, "na"), i.obs ?? ""]), {
        centro: [1, 2, 3], larguras: { 0: 150, 1: 62, 2: 70, 3: 70 }, fonte: 8,
        cor: (l, c) => { const m = itens[l]?.estado; return m && ((m === "ok" && c === 1) || (m === "nc" && c === 2) || (m === "na" && c === 3)) ? corMarca[m] : null; },
      });
      if (!a) paragrafo("Atestado ainda não preenchido na O.S. — marque cada item à mão.", 8);
      if (a?.observacoes) paragrafo(`Observações: ${a.observacoes}`);
      const nc = itens.filter((i) => i.estado === "nc");
      if (nc.length) paragrafo(`Itens não conformes: ${nc.map((i) => `${i.descricao}${i.obs ? ` (${i.obs})` : ""}`).join("; ")}.`, 8);
      titulo("Inspeção executada"); y += 8;
      campos([["Data da inspeção", diaSp(a?.inspecao_em)], ["Horário", hora(a?.inspecao_em)], ["Responsável pela inspeção", a?.responsavel ?? "—"], ["Função", a?.funcao ?? "—"]], 2);
      assinar(blocosOs("Responsável pela inspeção", a?.responsavel ?? d.os.mecanico));
    }

    if (q === "manutencao" && d.manutencao) {
      const mt = d.manutencao;
      cabecalho("PLANO DE MANUTENÇÃO DO VEÍCULO — HISTÓRICO E PRÓXIMAS PREVENTIVAS", `${v?.placa ?? ""}${v?.tag ? ` · TAG ${v.tag}` : ""} · emitido com a O.S. nº ${d.os.numero} em ${new Date().toLocaleDateString("pt-BR")}`);
      campos([["Placa", v?.placa ?? "—"], ["Veículo", veicNome], ["Chassi", v?.chassi ?? "—"], ["Ano", v?.ano_modelo ?? "—"], ["Hodômetro atual", km(v?.km_atual)],
        ["TAG", v?.tag ?? "—"], ["Unidade usuária", unidade], ["Contrato", d.contrato?.numero_contrato ?? "—"], ["Responsável", nomeRh(d.os.lider)]], 3);

      titulo("1. Cronograma por quilometragem — executadas (histórico) e programadas");
      const fx = mt.cronograma.faixas;
      const corpo = mt.cronograma.linhas.map((l) => [`${l.codigo} — ${l.nome}`, ...l.celulas.map((c) => [c.executadas.length ? `OS ${c.executadas.join(", ")}` : "", c.prevista === "vencida" ? "VENCIDA" : c.prevista === "prevista" ? "PROG." : ""].filter(Boolean).join("\n"))]);
      if (corpo.length) {
        const colW = (W - 2 * M - 122) / fx.length;
        tabela(["Plano", ...fx.map((f) => `${faixaLabel(f).replace(" mil km", "")}\nmil km${f.atual ? "\n(atual)" : ""}`)], corpo, {
          fonte: 6.3, centro: fx.map((_, i) => i + 1), larguras: { 0: 122, ...Object.fromEntries(fx.map((_, i) => [i + 1, colW])) },
          cor: (l, c) => {
            if (c === 0) return null;
            const cel = mt.cronograma.linhas[l]?.celulas[c - 1];
            if (!cel) return null;
            if (cel.prevista === "vencida") return [250, 214, 214];
            if (cel.executadas.length) return [214, 240, 220];
            if (cel.prevista) return [219, 228, 250];
            return fx[c - 1]?.atual ? [248, 246, 230] : null;
          },
        });
        paragrafo("Legenda: OS nº = preventiva executada nessa faixa de km (histórico) · PROG. = próxima execução programada · VENCIDA = programada já ultrapassada pelo hodômetro atual. Vale o que ocorrer primeiro: km ou data.", 7);
        const ant = mt.cronograma.linhas.filter((l) => l.anteriores > 0);
        if (ant.length) paragrafo(`Execuções anteriores ao quadro: ${ant.map((l) => `${l.codigo} (${l.anteriores})`).join(", ")}.`, 7);
        const tempo = mt.cronograma.linhas.filter((l) => l.semKm && l.proximaData);
        if (tempo.length) paragrafo(`Planos por prazo: ${tempo.map((l) => `${l.codigo} ${l.nome} — próxima em ${fmtData(l.proximaData)}`).join("; ")}.`, 7.5);
      } else paragrafo("Nenhum plano de manutenção se aplica a este veículo.");

      titulo("2. Próximas preventivas programadas");
      if (mt.linhas.length) {
        tabela(["Plano", "Intervalo", "Última execução", "Próxima por km", "Próxima por data", "Situação"],
          mt.linhas.map((l) => [`${l.codigo} ${l.nome}${l.nestaOs ? " (nesta O.S.)" : ""}`, l.intervalo, km(l.ultimaKm), km(l.proximoKm), fmtData(l.proximaData), SITUACAO_LABEL[l.situacao]]),
          { larguras: { 1: 92, 2: 62, 3: 62, 4: 60, 5: 50 } });
      } else { y += 8; paragrafo("Sem planos programados."); }
      if (mt.proxima?.agendamentos.length) paragrafo(`Próxima preventiva ${mt.proxima.situacao === "agendada" ? "agendada no sistema" : "prevista (agenda ao concluir a O.S.)"}: ${mt.proxima.agendamentos.map((a) => `${a.codigo} — ${agendamentoLabel(a)}`).join("; ")}.`);
      // Mesmo arquivo com a folha da preventiva e itens iguais: cita a folha em vez de repetir a lista.
      const norm = (t: string) => textoNorauto(t).trim().toLowerCase();
      const daFolha = (d.preventiva?.grupos ?? []).flatMap((g) => g.itens.map((i) => norm(i.descricao)));
      const iguais = !!mt.proxima?.itens.length && quais.includes("preventiva") && inicio.preventiva != null
        && mt.proxima.itens.length === daFolha.length && mt.proxima.itens.every((i) => daFolha.includes(norm(i.descricao)));
      if (iguais) paragrafo(`Itens da próxima preventiva: os mesmos ${mt.proxima!.itens.length} itens do Plano de manutenção preventiva desta O.S. (p. ${inicio.preventiva}).`, 8);
      else if (mt.proxima?.itens.length) {
        titulo(`Itens da próxima preventiva — os mesmos da O.S. nº ${d.os.numero} (${mt.proxima.itens.length})`);
        tabela(["Plano", "Item", "Descrição"], mt.proxima.itens.map((i) => [i.plano_codigo ?? "Adicional", i.codigo ?? "", textoNorauto(i.descricao)]), { larguras: { 0: 60, 1: 34 }, fonte: 7 });
      }

      titulo(`3. Histórico de manutenção do veículo (${mt.historico.length} O.S.)`);
      if (mt.historico.length) {
        tabela(["O.S.", "Tipo", "Abertura", "Conclusão", "Km", "Planos / serviço", "Fornecedor", "Situação"],
          mt.historico.map((h) => [h.numero, h.tipo, dataBr(h.aberta_em), h.concluida_em ? dataBr(h.concluida_em) : "—", km(h.km), h.servico, h.fornecedor ?? "—", h.status]),
          { larguras: { 0: 30, 1: 50, 2: 48, 3: 48, 4: 52, 7: 52 }, fonte: 7 });
      } else { y += 8; paragrafo("Nenhuma O.S. registrada para este veículo."); }
      assinar(blocosOs("Responsável pela manutenção — oficina", d.os.mecanico));
    }
  }

  return { rodapes, inicio };
}

