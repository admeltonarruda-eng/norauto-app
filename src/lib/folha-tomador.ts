/**
 * Folha por tomador (browser-safe): leitura da folha analítica Nasajon/Persona e dos comprovantes Itaú SISPAG,
 * conciliação folha × pagamento, validações do fechamento, totais por tomador e regras do ciclo mensal.
 * Uma regra testada para importação, painel, extrato e bloqueio do fechamento.
 */
export type Celula = { x: number; s: string };
export type Linha = Celula[];
export type Empresa = "NRT" | "LOG";
export type TipoLanc = "rendimento" | "desconto";
export type Classe = "provento" | "desconto" | "encargo" | "beneficio" | "informativo";

export type LancFolha = { rubrica: string; tipo: TipoLanc; valor: number; referencia: number | null };
export type FuncFolha = {
  matricula: string; nome: string; cargo: string | null; admissao: string | null; situacao: string | null; salarioContratual: number | null;
  lotacaoCodigo: string; lotacaoNome: string; lancamentos: LancFolha[];
  rendimentos: number; descontos: number; liquido: number; baseInss: number; baseInssPatronal: number; baseIrrf: number; baseFgts: number; fgts: number;
};
export type ResumoLotacao = { codigo: string; nome: string; funcionarios: number | null; liquido: number | null; rendimentos: number | null; descontos: number | null; fgts: number | null };
export type FolhaLida = {
  empresaNome: string | null; cnpj: string | null; empresa: Empresa | null; competencia: string | null;
  funcionarios: FuncFolha[]; lotacoes: ResumoLotacao[]; geral: { funcionarios: number | null; liquido: number | null; rendimentos: number | null; descontos: number | null; fgts: number | null };
  rubricas: { codigo: string; descricao: string; tipo: TipoLanc }[];
  /** "lotacao" = folha por tomador (padrão); "departamento" = relatório sem tomador, cada colaborador precisa ser alocado. */
  agrupamento: "lotacao" | "departamento" | null;
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const NUM = /^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+(,\d+)?$/;
export const ehNumero = (s: string) => NUM.test(s.trim());
export const num = (s: string) => Number(s.trim().replace(/\./g, "").replace(",", "."));
const r2 = (v: number) => Math.round(v * 100) / 100;
const dataBr = (s: string) => { const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Empresa do grupo pelo CNPJ raiz (30.181.350 = LOG) ou pelo nome. */
export function empresaDe(cnpj: string | null, nome: string | null): Empresa | null {
  const raiz = (cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  if (raiz === "30181350") return "LOG";
  const n = sem(nome ?? "");
  if (n.includes("LOGISTICA")) return "LOG";
  if (n.includes("RENT A CAR")) return "NRT";
  return null;
}

/** Lê a folha analítica (linhas do PDF com posição x). Rubricas à esquerda da coluna "Descontos" são rendimentos. */
export function lerFolhaNasajon(linhas: Linha[]): FolhaLida {
  const out: FolhaLida = { empresaNome: null, cnpj: null, empresa: null, competencia: null, funcionarios: [], lotacoes: [], geral: { funcionarios: null, liquido: null, rendimentos: null, descontos: null, fgts: null }, rubricas: [], agrupamento: null };
  let lot = { codigo: "", nome: "" };
  let xDesc = 300;
  let f: FuncFolha | null = null;
  let modo: "fora" | "rubricas" | "totais" | "resumo" | "ignorar" = "fora";
  let resumoDe: ResumoLotacao | "geral" | null = null;
  let cargoPendente: string | null = null;
  let esperaFunc = false, esperaFgts = false, esperaGeralTotais = false;
  const rubSet = new Map<string, { codigo: string; descricao: string; tipo: TipoLanc }>();
  const resumoLot = (codigo: string, nome: string) => {
    let r = out.lotacoes.find((l) => l.codigo === codigo);
    if (!r) { r = { codigo, nome, funcionarios: null, liquido: null, rendimentos: null, descontos: null, fgts: null }; out.lotacoes.push(r); }
    return r;
  };
  const fechar = () => { if (f) { f.rendimentos = r2(f.rendimentos); f.descontos = r2(f.descontos); out.funcionarios.push(f); } f = null; };

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]; const s = l.map((c) => c.s); const t0 = s[0] ?? "";
    if (t0 === "Nasajon Sistemas") { if (!out.empresaNome) out.empresaNome = linhas[i + 1]?.map((c) => c.s).join(" ") ?? null; continue; }
    const cnpj = s.find((x) => x.startsWith("CNPJ"))?.match(/[\d./-]{14,}/)?.[0];
    if (cnpj) { if (!out.cnpj) out.cnpj = cnpj; continue; }
    const comp = t0.match(/Folha de Pagamento Analítica de (\p{L}+)\/(\d{4})/u);
    if (comp) { const m = MESES.indexOf(comp[1].toLowerCase()); if (m >= 0) out.competencia = `${comp[2]}-${String(m + 1).padStart(2, "0")}`; continue; }
    if (t0.startsWith("(Folha")) continue;
    const lm = t0.match(/^(Lotação|Departamento)\s*:\s*(\w+)\s*-\s*(.+)$/)?.slice(1);
    if (lm) { out.agrupamento = lm[0] === "Lotação" ? "lotacao" : "departamento"; lm.shift(); if (lot.codigo !== (/^\d+$/.test(lm[0]) ? lm[0].padStart(5, "0") : lm[0])) { fechar(); modo = "fora"; } lot = { codigo: /^\d+$/.test(lm[0]) ? lm[0].padStart(5, "0") : lm[0], nome: lm[1].trim() }; continue; }
    if (t0.startsWith("Resumo de Funcionários com Desconto Parcial") || t0.startsWith("Resumo Geral de Funcionários com Desconto")) { fechar(); modo = "ignorar"; continue; }
    if (t0 === "Resumo por Rubrica" || t0.startsWith("Resumo Geral da Folha")) {
      fechar(); modo = "resumo"; resumoDe = t0 === "Resumo por Rubrica" ? resumoLot(lot.codigo, lot.nome) : "geral"; continue;
    }
    // Totais da lotação/geral: "Funcionarios | Salário Líquido ..." e linha de FGTS
    if (s.includes("Funcionarios")) { esperaFunc = true; continue; }
    if (esperaFunc && l.every((c) => ehNumero(c.s)) && l.length >= 2) {
      const alvo = resumoDe === "geral" ? out.geral : resumoDe ?? resumoLot(lot.codigo, lot.nome);
      alvo.funcionarios = num(s[0]); alvo.liquido = num(s[1]); esperaFunc = false; continue;
    }
    if (s.includes("Total FGTS") && s.includes("Total Base FGTS")) { esperaFgts = true; continue; }
    if (esperaFgts && l.every((c) => ehNumero(c.s))) {
      const alvo = resumoDe === "geral" ? out.geral : resumoDe ?? resumoLot(lot.codigo, lot.nome);
      if (l.length >= 6) { alvo.fgts = num(s[5]); esperaFgts = false; }
      else if (l.length === 2 && resumoDe === "geral") { alvo.fgts = num(s[1]); } // geral quebra em 3 linhas; a última é o total
      continue;
    }
    // Início de funcionário: "123 - NOME" à esquerda
    const fm = t0.match(/^(\d+)\s*-\s*(.+)$/);
    if (fm && l[0].x < 120 && !ehNumero(t0)) {
      fechar(); modo = "fora"; esperaFunc = false; esperaFgts = false;
      f = { matricula: fm[1], nome: fm[2].trim(), cargo: s[1] ?? cargoPendente, admissao: null, situacao: null, salarioContratual: null, lotacaoCodigo: lot.codigo, lotacaoNome: lot.nome, lancamentos: [], rendimentos: 0, descontos: 0, liquido: 0, baseInss: 0, baseInssPatronal: 0, baseIrrf: 0, baseFgts: 0, fgts: 0 };
      cargoPendente = null; continue;
    }
    if (modo === "resumo") {
      if (l.length >= 3 && /^\d{3,5}$/.test(t0) && ehNumero(s[s.length - 1])) {
        const tipo: TipoLanc = l[l.length - 1].x < xDesc + 120 ? "rendimento" : "desconto";
        const r = { codigo: t0, descricao: s.slice(1, -1).join(" "), tipo };
        rubSet.set(`${r.tipo}|${r.descricao}`, r);
        continue;
      }
      if (l.length === 2 && l.every((c) => ehNumero(c.s))) {
        const alvo = resumoDe === "geral" ? out.geral : resumoDe;
        if (alvo && alvo.rendimentos === null) { alvo.rendimentos = num(s[0]); alvo.descontos = num(s[1]); }
        continue;
      }
      if (s[0] === "Rubrica" && s.includes("Rendimentos")) { const d = l.find((c) => c.s === "Descontos"); if (d) xDesc = d.x - 120; continue; }
      continue;
    }
    if (modo === "ignorar") continue;
    if (!f) { if (l.length === 1 && !ehNumero(t0)) cargoPendente = t0; continue; }
    if (t0 === "Sal.Contr.:") { f.salarioContratual = ehNumero(s[1] ?? "") ? num(s[1]) : null; const a = s.indexOf("Adm:"); f.admissao = a >= 0 ? dataBr(s[a + 1] ?? "") : null; continue; }
    if (t0 === "Rendimentos" && s.includes("Descontos")) { xDesc = l.find((c) => c.s === "Descontos")!.x; continue; }
    if (t0 === "Descrição") { modo = "rubricas"; continue; }
    if (t0 === "Salário Líquido") { modo = "totais"; continue; }
    if (modo === "totais") {
      if (l.every((c) => ehNumero(c.s)) && l.length >= 6) {
        [f.liquido, f.baseInss, f.baseInssPatronal, f.baseIrrf, f.baseFgts, f.fgts] = s.slice(0, 6).map(num);
        modo = "fora"; const atual = f; fechar(); void atual;
      }
      continue;
    }
    if (modo === "rubricas") {
      if (l.every((c) => ehNumero(c.s))) continue; // linha de total
      for (const lado of ["rendimento", "desconto"] as TipoLanc[]) {
        const cel = l.filter((c) => (lado === "rendimento" ? c.x < xDesc - 2 : c.x >= xDesc - 2));
        const txt = cel.filter((c) => !ehNumero(c.s)).map((c) => c.s).join(" ");
        const nums = cel.filter((c) => ehNumero(c.s)).map((c) => num(c.s));
        if (!txt || !nums.length) continue;
        f.lancamentos.push({ rubrica: txt, tipo: lado, valor: nums[0], referencia: nums[1] ?? null });
        if (lado === "rendimento") f.rendimentos += nums[0]; else f.descontos += nums[0];
      }
      continue;
    }
    if (l.length === 1 && !ehNumero(t0) && l[0].x > 300) { if (!f.situacao) f.situacao = t0; else cargoPendente = t0; }
  }
  fechar();
  out.empresa = empresaDe(out.cnpj, out.empresaNome);
  out.rubricas = [...rubSet.values()];
  return out;
}

/** Conferência da leitura: soma dos funcionários × totais impressos pelo sistema da folha. */
export function conferirFolha(f: FolhaLida) {
  const linhas = f.lotacoes.map((l) => {
    const fs = f.funcionarios.filter((x) => x.lotacaoCodigo === l.codigo);
    const liq = r2(fs.reduce((s, x) => s + x.liquido, 0));
    return { codigo: l.codigo, nome: l.nome, funcionarios: fs.length, esperadoFuncionarios: l.funcionarios, liquido: liq, esperadoLiquido: l.liquido, ok: (l.liquido === null || Math.abs(liq - l.liquido) < 0.05) && (l.funcionarios === null || l.funcionarios === fs.length) };
  });
  const liq = r2(f.funcionarios.reduce((s, x) => s + x.liquido, 0));
  const rend = r2(f.funcionarios.reduce((s, x) => s + x.rendimentos, 0));
  const desc = r2(f.funcionarios.reduce((s, x) => s + x.descontos, 0));
  const ok = linhas.every((l) => l.ok) && (f.geral.liquido === null || Math.abs(liq - f.geral.liquido) < 0.05) && (f.geral.rendimentos === null || Math.abs(rend - f.geral.rendimentos) < 0.05);
  return { linhas, liquido: liq, rendimentos: rend, descontos: desc, ok };
}

export type Comprovante = { pagina: number; empresaPagadora: string | null; favorecido: string; agencia: string | null; conta: string | null; valor: number; pagoEm: string | null; ctrl: string | null; autenticacao: string | null; info: string | null };

/** Lê os comprovantes Itaú SISPAG: um por página. */
export function lerComprovantesItau(paginas: Linha[][]): Comprovante[] {
  const out: Comprovante[] = [];
  paginas.forEach((ls, i) => {
    const s = ls.map((l) => l.map((c) => c.s));
    if (!s.some((l) => l.join(" ").includes("Comprovante de Transferência"))) { const g = lerComprovanteGenerico(s, i + 1); if (g) out.push(g); return; }
    let bloco: "deb" | "cred" | null = null;
    const c: Partial<Comprovante> = { pagina: i + 1, empresaPagadora: null, agencia: null, conta: null, pagoEm: null, ctrl: null, autenticacao: null, info: null };
    for (let k = 0; k < s.length; k++) {
      const l = s[k]; const t = l.join(" ");
      if (t.startsWith("Dados da conta debitada")) bloco = "deb";
      else if (t.startsWith("Dados da conta creditada")) bloco = "cred";
      else if (l[0] === "Nome da empresa:") c.empresaPagadora = l.slice(1).join(" ");
      else if (l[0] === "Nome:" && bloco === "cred") c.favorecido = l.slice(1).join(" ");
      else if (l[0] === "Agência:" && bloco === "cred") { c.agencia = l[1] ?? null; c.conta = l[l.indexOf("Conta corrente:") + 1]?.replace(/\s/g, "") ?? null; }
      else if (l[0] === "Valor:") c.valor = num((l[1] ?? "").replace("R$", ""));
      else if (t.startsWith("Transferência efetuada em")) {
        const m = t.match(/em (\d{2}\/\d{2}\/\d{4}) às (\d{2}:\d{2}:\d{2})/); if (m) c.pagoEm = `${dataBr(m[1])}T${m[2]}-03:00`;
        c.ctrl = t.match(/CTRL (\d+)/)?.[1] ?? null;
      } else if (t.startsWith("Autenticação")) c.autenticacao = (l[1] ?? s[k + 1]?.[0] ?? "").trim() || null;
      else if (t.startsWith("Informações fornecidas")) c.info = s[k + 1]?.join(" ") ?? null;
    }
    if (!c.favorecido) lerPixItau(s, c);
    if (c.favorecido && typeof c.valor === "number" && !isNaN(c.valor)) out.push(c as Comprovante);
  });
  return out;
}

/** Layout Itaú do Pix ("dados do pagador/recebedor", rótulos em minúsculas). Só roda quando o layout SISPAG não achou o favorecido. */
function lerPixItau(s: string[][], c: Partial<Comprovante>) {
  let bloco: "pag" | "rec" | null = null;
  const depois = (t: string, r: string) => t.slice(t.indexOf(r) + r.length).trim();
  for (let k = 0; k < s.length; k++) {
    const t = s[k].join(" ").replace(/\s+/g, " ").trim(); const low = t.toLowerCase();
    const prox = () => (s[k + 1]?.join(" ") ?? "").trim() || null;
    if (low.startsWith("dados do pagador")) bloco = "pag";
    else if (low.startsWith("dados do recebedor")) bloco = "rec";
    else if (low.startsWith("dados da transação")) bloco = null;
    else if (low.startsWith("nome do pagador:")) c.empresaPagadora = depois(t, ":") || null;
    else if (low.startsWith("nome do recebedor:")) c.favorecido = depois(t, ":");
    else if (low.startsWith("agência/conta:") && bloco === "rec") { const [a, b] = depois(t, ":").split("/"); c.agencia = a?.trim() || null; c.conta = b?.replace(/\s/g, "") || null; }
    else if (low.startsWith("valor:")) c.valor = num(depois(t, ":").replace("R$", ""));
    else if (low.startsWith("autenticação no comprovante:")) c.autenticacao = depois(t, ":") || prox();
    else if (low.startsWith("controle:")) c.ctrl = depois(t, ":") || prox();
    else if (low.startsWith("transação efetuada em")) { const m = t.match(/em (\d{2}\/\d{2}\/\d{4}) às (\d{2}:\d{2}:\d{2})/); if (m) c.pagoEm = `${dataBr(m[1])}T${m[2]}-03:00`; }
    else if (low.startsWith("data da transferência:") && !c.pagoEm) { const m = t.match(/(\d{2}\/\d{2}\/\d{4})/); if (m) c.pagoEm = `${dataBr(m[1])}T12:00:00-03:00`; }
    else if (low.startsWith("tipo de pagamento:")) c.info = depois(t, ":") || null;
  }
}

/** Rótulos usados por outros bancos (Bradesco, Santander, BB, Caixa, Inter, Nubank, Sicoob…) em Pix/TED/transferência. */
const ROT_NOME = /^(nome do (favorecido|recebedor|destinat[aá]rio|benefici[aá]rio)|favorecido|recebedor|destinat[aá]rio|benefici[aá]rio|para|quem recebeu|nome)\s*:?\s*/i;
const ROT_VALOR = /^(valor( da transfer[eê]ncia| do pix| pago| transferido| total)?|total)\s*:?\s*/i;
const ROT_PAGADOR = /^(nome do pagador|pagador|de|quem pagou|origem|nome da empresa)\s*:?\s*/i;
const ehNomePessoa = (t: string) => /[a-zà-ú]{2,}\s+[a-zà-ú]{2,}/i.test(t) && !/\d{3}/.test(t) && !/cpf|cnpj|ag[eê]ncia|conta|chave|banco|institui/i.test(t);

/** Leitor de comprovante Pix/transferência de outros bancos: só aceita a página quando acha um único favorecido e um valor. */
export function lerComprovanteGenerico(s: string[][], pagina: number): Comprovante | null {
  const linhas = s.map((l) => l.join(" ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const low = linhas.join("\n").toLowerCase();
  if (!/comprovante/.test(low) || !/pix|transfer[eê]ncia|\bted\b/.test(low)) return null;
  let bloco: "pag" | "rec" | null = null;
  const nomes = new Set<string>(); let valor: number | null = null; let pagador: string | null = null; let pagoEm: string | null = null; let ctrl: string | null = null;
  linhas.forEach((t, k) => {
    const lw = t.toLowerCase();
    if (/^(dados do |dados de )?(pagador|origem|quem pagou|de)\b:?$/.test(lw) || /^dados do pagador/.test(lw)) { bloco = "pag"; return; }
    if (/^(dados do |dados de )?(recebedor|favorecido|destino|destinat[aá]rio|quem recebeu|para)\b:?$/.test(lw) || /^dados do (recebedor|favorecido)/.test(lw)) { bloco = "rec"; return; }
    const resto = (re: RegExp) => { const r = t.replace(re, "").trim(); return r || (linhas[k + 1] ?? ""); };
    if (ROT_PAGADOR.test(t) && !/^nome\b/i.test(t)) { const v = resto(ROT_PAGADOR); if (ehNomePessoa(v) || /ltda|s\.?a\.?|eireli|me\b/i.test(v)) pagador = v; return; }
    if (ROT_NOME.test(t) && (bloco !== "pag" || !/^nome\s*:?/i.test(t))) { const v = resto(ROT_NOME); if (ehNomePessoa(v) && !/norauto/i.test(v)) nomes.add(v.toUpperCase()); return; }
    if (ROT_VALOR.test(t) && valor === null) { const m = resto(ROT_VALOR).match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/); if (m) valor = num(m[1]); return; }
    const d = t.match(/(\d{2}\/\d{2}\/\d{4})(?:\D{1,8}(\d{2}:\d{2}(?::\d{2})?))?/);
    if (d && !pagoEm && /data|efetuad|realizad|em\b|hor/i.test(t)) pagoEm = `${dataBr(d[1])}T${(d[2] ?? "12:00:00").padEnd(8, ":00")}-03:00`;
    const id = t.match(/(id da transa[cç][aã]o|identificador|autentica[cç][aã]o|controle|c[oó]digo)\s*:?\s*([A-Za-z0-9]{8,})/i); if (id && !ctrl) ctrl = id[2];
  });
  if (valor === null) { const m = low.match(/r\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/g); if (m && new Set(m).size === 1) valor = num(m[0].replace(/r\$\s*/, "")); }
  if (nomes.size !== 1 || valor === null || isNaN(valor)) return null;
  return { pagina, empresaPagadora: pagador, favorecido: [...nomes][0], agencia: null, conta: null, valor, pagoEm, ctrl, autenticacao: ctrl, info: /pix/.test(low) ? "PIX" : "TRANSFERÊNCIA" };
}

/** Motivo específico (e como corrigir) quando um PDF não rende nenhum comprovante nem folha. Só lê, não muda a leitura. */
export function motivoNaoLido(paginas: Linha[][]): { motivo: string; corrigir: string } {
  const textos = paginas.map((ls) => ls.map((l) => l.map((c) => c.s).join(" ")).join("\n"));
  const tudo = textos.join("\n");
  if (!tudo.replace(/\s/g, "").length) return { motivo: "O PDF não tem texto: é uma imagem ou foto digitalizada.", corrigir: "Baixe o comprovante de novo pelo internet banking do banco (opção \"Salvar PDF\" ou \"Compartilhar comprovante\"), em vez de escanear ou fotografar." };
  const low = tudo.toLowerCase();
  if (!low.includes("comprovante")) return { motivo: "O arquivo não é uma folha analítica nem um comprovante de pagamento.", corrigir: "Confira se escolheu o arquivo certo. Extratos de conta não são aceitos, envie os comprovantes de cada pagamento." };
  const itau = low.includes("itaú") || low.includes("itau") || low.includes("sispag");
  if (!/pix|transfer[eê]ncia|\bted\b/.test(low)) return { motivo: "É um comprovante, mas não de Pix nem de transferência.", corrigir: "Envie o comprovante de Pix ou de transferência (TED). Boletos, tributos e DOC ainda não são lidos." };
  const falta: string[] = [];
  const ls = tudo.split("\n").map((t) => t.trim());
  const nomesAchados = ls.filter((t) => ROT_NOME.test(t) && ehNomePessoa(t.replace(ROT_NOME, ""))).length;
  if (!nomesAchados && !/(^|\n)\s*(nome:|nome do recebedor:)/i.test(tudo)) falta.push("nome de quem recebeu");
  if (!/\d{1,3}(\.\d{3})*,\d{2}/.test(tudo)) falta.push("valor");
  return falta.length
    ? { motivo: `O comprovante foi reconhecido, mas falta: ${falta.join(" e ")}.`, corrigir: "O PDF pode estar cortado ou ter sido gerado sem esses dados. Baixe o comprovante completo de novo no banco e reenvie. Se continuar, mande o arquivo para o suporte interno ajustar a leitura." }
    : { motivo: itau ? "O comprovante foi reconhecido, mas os campos estão num formato diferente do esperado." : "Comprovante de outro banco com mais de um nome possível de quem recebeu, ou com rótulos que não reconheci.", corrigir: "Mande este PDF para ajustarmos a leitura. Enquanto isso, lance o pagamento à mão na conferência." };
}

/** Identidade do pagamento quando não há autenticação igual: favorecido + valor + dia do pagamento. */
export function chaveComprovante(c: { favorecido: string; valor: number; pagoEm: string | null }) {
  return c.pagoEm ? `${sem(c.favorecido).slice(0, 30)}|${Math.round(c.valor * 100)}|${c.pagoEm.slice(0, 10)}` : null;
}

/** Nome comparável (sem acento, caixa, espaços). */
export const normNomeFolha = sem;

/**
 * Casa comprovantes com funcionários da folha. O banco corta o nome em 30 letras, então compara pelo começo do nome.
 * Ordem: nome + líquido iguais → mesmo primeiro nome e ≥2 palavras em comum + líquido → vários comprovantes do mesmo
 * favorecido somando o líquido (pagamento dividido) → nome igual com valor diferente (divergente). Cada comprovante usado uma vez.
 */
export function conciliar<F extends { id: string; nome: string; liquido: number }, C extends { id: string; favorecido: string; valor: number }>(funcs: F[], comps: C[]) {
  const pares: { funcId: string; compId: string; status: "validado" | "divergente" }[] = [];
  const usadoC = (c: C) => pares.some((p) => p.compId === c.id);
  const usadoF = (f: F) => pares.some((p) => p.funcId === f.id);
  const igual = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const mesmoNome = (f: F, c: C) => { const a = sem(f.nome), b = sem(c.favorecido); const n = Math.min(a.length, b.length, 30); return n >= 8 && a.slice(0, n) === b.slice(0, n); };
  const tokens = (s: string) => sem(s).split(" ").filter((t) => t.length > 2);
  const parecido = (f: F, c: C) => { const a = tokens(f.nome), b = tokens(c.favorecido); return a[0] === b[0] && b.filter((t) => a.includes(t)).length >= 2; };
  const tentar = (cond: (f: F, c: C) => boolean, status: "validado" | "divergente") => {
    for (const c of comps) {
      if (usadoC(c)) continue;
      const cand = funcs.filter((f) => !usadoF(f) && cond(f, c));
      if (cand.length === 1) pares.push({ funcId: cand[0].id, compId: c.id, status });
    }
  };
  tentar((f, c) => mesmoNome(f, c) && igual(f.liquido, c.valor), "validado");
  tentar((f, c) => parecido(f, c) && igual(f.liquido, c.valor), "validado");
  // pagamento dividido em mais de uma transferência
  const grupos = new Map<string, C[]>();
  for (const c of comps) if (!usadoC(c)) grupos.set(sem(c.favorecido), [...(grupos.get(sem(c.favorecido)) ?? []), c]);
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const soma = g.reduce((s, c) => s + c.valor, 0);
    const cand = funcs.filter((f) => !usadoF(f) && (mesmoNome(f, g[0]) || parecido(f, g[0])) && igual(f.liquido, soma));
    if (cand.length === 1) for (const c of g) pares.push({ funcId: cand[0].id, compId: c.id, status: "validado" });
  }
  // um comprovante pagando mais de uma linha da folha da mesma pessoa (ex.: salário + férias numa transferência):
  // a soma dos líquidos precisa bater com o valor pago, e só vale se houver uma única combinação possível
  for (const c of comps) {
    if (usadoC(c)) continue;
    const cand = funcs.filter((f) => !usadoF(f) && f.liquido > 0 && (mesmoNome(f, c) || parecido(f, c))).slice(0, 12);
    if (cand.length < 2) continue;
    const achados: F[][] = [];
    for (let m = 1; m < 1 << cand.length && achados.length < 2; m++) {
      if ((m & (m - 1)) === 0) continue; // precisa de 2 ou mais linhas
      const g = cand.filter((_, i) => (m >> i) & 1);
      if (igual(g.reduce((s, f) => s + f.liquido, 0), c.valor)) achados.push(g);
    }
    if (achados.length === 1) for (const f of achados[0]) pares.push({ funcId: f.id, compId: c.id, status: "validado" });
  }
  // conferência por pessoa: um comprovante paga todas as linhas da mesma matrícula (vários tomadores, inclusive
  // linha negativa/zerada); vale quando a soma de todas as linhas bate com o valor pago
  for (const c of comps) {
    if (usadoC(c)) continue;
    const pessoas = new Map<string, F[]>();
    for (const f of funcs) {
      const m = (f as { matricula?: string }).matricula;
      if (!m || usadoF(f) || !(mesmoNome(f, c) || parecido(f, c))) continue;
      pessoas.set(m, [...(pessoas.get(m) ?? []), f]);
    }
    const ok = [...pessoas.values()].map((g) => { const m = (g[0] as { matricula?: string }).matricula; return funcs.filter((f) => !usadoF(f) && (f as { matricula?: string }).matricula === m); })
      .filter((g) => g.length >= 2 && igual(g.reduce((s, f) => s + f.liquido, 0), c.valor));
    if (ok.length === 1) for (const f of [...ok[0]].sort((a, b) => b.liquido - a.liquido)) pares.push({ funcId: f.id, compId: c.id, status: "validado" });
  }
  tentar((f, c) => mesmoNome(f, c) || parecido(f, c), "divergente");
  return pares;
}

/**
 * Sugestões para vincular manualmente um comprovante sem colaborador. Cruza: primeiro nome + sobrenomes (ignora DA/DE/DOS),
 * matrícula (linhas da mesma matrícula viram uma só sugestão e o líquido é somado), conta bancária já usada pela mesma pessoa
 * em outro comprovante e valor. Sem o primeiro nome e pelo menos um sobrenome em comum, não sugere (evita "1 palavra do nome").
 * Status ao vincular segue a regra do casamento automático: soma dos líquidos igual ao valor = validado, senão divergente.
 */
export function sugerirFuncionarios<F extends { id: string; nome: string; liquido: number; matricula?: string | null }>(
  c: { favorecido: string; valor: number; agencia?: string | null; conta?: string | null }, funcs: F[], max = 5,
  outros: { agencia?: string | null; conta?: string | null; matricula?: string | null }[] = [],
) {
  const LIGA = new Set(["DA", "DE", "DO", "DAS", "DOS", "E"]);
  const tk = (x: string) => sem(x).split(" ").filter((t) => t.length > 1 && !LIGA.has(t));
  const b = tk(c.favorecido);
  const contaN = (x?: string | null) => (x ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const minhaConta = contaN(c.agencia) + "/" + contaN(c.conta);
  const contaMat = new Set(outros.filter((o) => contaN(o.conta) && contaN(o.agencia) + "/" + contaN(o.conta) === minhaConta && o.matricula).map((o) => String(o.matricula).replace(/^0+/, "")));
  const grupos = new Map<string, F[]>();
  for (const f of funcs) { const k = f.matricula ? `m:${String(f.matricula).replace(/^0+/, "")}` : `i:${f.id}`; grupos.set(k, [...(grupos.get(k) ?? []), f]); }
  return [...grupos.entries()].map(([k, linhas]) => {
    const f = [...linhas].sort((x, y) => y.liquido - x.liquido)[0]!;
    const a = tk(f.nome);
    const primeiro = !!a[0] && a[0] === b[0];
    const sobrenomes = b.slice(1).filter((t) => a.slice(1).includes(t)).length;
    // Nome truncado no comprovante ("MEIRELES DA TRI"): última palavra do comprovante como começo de um sobrenome.
    const ult = b[b.length - 1] ?? "";
    const truncado = b.length > 2 && ult.length >= 2 && a.slice(1).some((t) => t !== ult && t.startsWith(ult));
    const n = Math.min(sem(f.nome).length, sem(c.favorecido).length, 30);
    const inicio = n >= 8 && sem(f.nome).slice(0, n) === sem(c.favorecido).slice(0, n);
    const conta = k.startsWith("m:") && contaMat.has(k.slice(2));
    const soma = linhas.reduce((s2, x) => s2 + x.liquido, 0);
    const valorIgual = Math.abs(soma - c.valor) < 0.01;
    const nomeOk = inicio || (primeiro && sobrenomes + (truncado ? 1 : 0) >= 1);
    if (!nomeOk && !conta) return null;
    const pontos = (inicio ? 6 : 0) + (primeiro ? 3 : 0) + sobrenomes * 2 + (truncado ? 1 : 0) + (conta ? 8 : 0) + (valorIgual ? 4 : 0);
    const motivo = [
      inicio ? "nome igual" : nomeOk ? `primeiro nome + ${sobrenomes + (truncado ? 1 : 0)} sobrenome(s)` : "",
      conta ? "mesma conta bancária" : "",
      linhas.length > 1 ? `${linhas.length} linhas da matrícula ${f.matricula}, soma ${soma.toFixed(2).replace(".", ",")}` : f.matricula ? `matrícula ${f.matricula}` : "",
      valorIgual ? "valor igual ao líquido" : "",
    ].filter(Boolean).join(" · ");
    return { f, linhas: linhas.map((x) => x.id), soma, pontos, valorIgual, motivo, status: (valorIgual ? "validado" : "divergente") as "validado" | "divergente" };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((x, y) => y.pontos - x.pontos).slice(0, max);
}

/** Linhas da folha pagas por um comprovante (principal + extras da mesma pessoa). */
export const funcsDoComprovante = (c: { funcionario_id: string | null; funcionarios_extra?: string[] | null }) =>
  c.funcionario_id ? [c.funcionario_id, ...(c.funcionarios_extra ?? []).filter((x) => x !== c.funcionario_id)] : [];

/**
 * Valor pago por linha da folha. Um comprovante ligado a várias linhas só credita cada uma pelo próprio líquido
 * quando a soma dos líquidos bate com o valor pago; senão o valor todo fica na principal (e aparece a divergência).
 */
export function pagoPorFuncionario(funcs: { id: string; liquido: number }[], comps: { valor: number; funcionario_id: string | null; funcionarios_extra?: string[] | null }[]) {
  const liq = new Map(funcs.map((f) => [f.id, f.liquido]));
  const pago = new Map<string, number>();
  const somar = (id: string, v: number) => pago.set(id, (pago.get(id) ?? 0) + v);
  for (const c of comps) {
    const ids = funcsDoComprovante(c);
    if (!ids.length) continue;
    const soma = ids.reduce((s, id) => s + (liq.get(id) ?? 0), 0);
    if (ids.length > 1 && Math.abs(soma - c.valor) < 0.01) ids.forEach((id) => somar(id, liq.get(id) ?? 0));
    else { somar(ids[0], c.valor); ids.slice(1).forEach((id) => somar(id, 0)); }
  }
  return pago;
}

export type Etapa = "preparacao" | "importacao" | "validacao" | "fechamento" | "comprovantes" | "distribuicao" | "encerrada";
export const ETAPAS: { key: Etapa; label: string; dia: string; responsavel: string }[] = [
  { key: "preparacao", label: "Preparação", dia: "D-6", responsavel: "Analista RH" },
  { key: "importacao", label: "Importação", dia: "D-5", responsavel: "Analista RH" },
  { key: "validacao", label: "Validação", dia: "D-4", responsavel: "Analista RH" },
  { key: "fechamento", label: "Rateio e fechamento", dia: "D-3", responsavel: "Analista + Coordenação" },
  { key: "comprovantes", label: "Comprovantes", dia: "D-2", responsavel: "Sistema" },
  { key: "distribuicao", label: "Aprovação e distribuição", dia: "D-1", responsavel: "Coordenação RH" },
  { key: "encerrada", label: "Encerramento e análise", dia: "D+1", responsavel: "Analista + Gestão" },
];
export const pctEtapa = (e: Etapa) => Math.round((ETAPAS.findIndex((x) => x.key === e) / (ETAPAS.length - 1)) * 100);

export type Pendencia = { chave: string; tipo: string; gravidade: "critica" | "aviso"; descricao: string; esperado?: number | null; apurado?: number | null };

/** Validações do fechamento (RF-05). Críticas bloqueiam o fechamento até serem resolvidas ou justificadas. */
export function validarCompetencia(p: {
  funcionarios: { id: string; nome: string; liquido: number; tomador_id: string | null }[];
  tomadores: { id: string; nome: string; interno: boolean; contract_id: string | null }[];
  rateios: { funcionario_id: string; percentual: number }[];
  rubricasSemClasse: string[];
  comprovantes: { id: string; favorecido: string; valor: number; funcionario_id: string | null; funcionarios_extra?: string[] | null; status: string }[];
  liquidoComprovantesExigido?: boolean;
}): Pendencia[] {
  const out: Pendencia[] = [];
  for (const f of p.funcionarios) if (!f.tomador_id) out.push({ chave: `sem_tomador:${f.id}`, tipo: "Colaborador sem tomador", gravidade: "critica", descricao: f.nome });
  const somas = new Map<string, number>();
  for (const r of p.rateios) somas.set(r.funcionario_id, (somas.get(r.funcionario_id) ?? 0) + r.percentual);
  for (const [fid, s] of somas) if (Math.abs(s - 100) > 0.01) out.push({ chave: `rateio:${fid}`, tipo: "Rateio diferente de 100%", gravidade: "critica", descricao: `${p.funcionarios.find((f) => f.id === fid)?.nome ?? fid}: ${String(r2(s)).replace(".", ",")}%`, apurado: r2(s), esperado: 100 });
  for (const r of p.rubricasSemClasse) out.push({ chave: `rubrica:${r}`, tipo: "Rubrica sem classificação", gravidade: "critica", descricao: r });
  const usados = new Set(p.tomadores.filter((t) => p.funcionarios.some((f) => f.tomador_id === t.id)).map((t) => t.id));
  for (const t of p.tomadores) if (usados.has(t.id) && !t.interno && !t.contract_id) out.push({ chave: `tomador_contrato:${t.id}`, tipo: "Tomador sem contrato vinculado", gravidade: "aviso", descricao: t.nome });
  if (p.comprovantes.length) {
    const pago = pagoPorFuncionario(p.funcionarios, p.comprovantes);
    for (const f of p.funcionarios) {
      if (f.liquido <= 0) continue;
      const v = pago.get(f.id);
      if (v === undefined) out.push({ chave: `sem_comprovante:${f.id}`, tipo: "Colaborador sem comprovante", gravidade: "critica", descricao: f.nome, esperado: f.liquido });
      else if (Math.abs(v - f.liquido) >= 0.01) out.push({ chave: `valor:${f.id}`, tipo: "Valor pago diferente do líquido", gravidade: "critica", descricao: f.nome, esperado: f.liquido, apurado: r2(v) });
    }
    for (const c of p.comprovantes) if (!c.funcionario_id) out.push({ chave: `comp_sem_func:${c.id}`, tipo: "Comprovante sem colaborador na folha", gravidade: "aviso", descricao: c.favorecido, apurado: c.valor });
  }
  return out;
}
export const bloqueiaFechamento = (pend: Pendencia[], tratadas: { chave: string; status: string }[]) =>
  pend.filter((p) => p.gravidade === "critica" && !tratadas.some((t) => t.chave === p.chave && (t.status === "justificada" || t.status === "resolvida")));

/** Classe padrão de uma rubrica pelo nome (aprendida e editável depois). */
export function classePadrao(descricao: string, tipo: TipoLanc): Classe {
  const d = sem(descricao);
  if (/FGTS|INSS PATRONAL/.test(d)) return "encargo";
  if (tipo === "desconto") return "desconto";
  if (/VALE|TICKET|CESTA|PLANO DE SAUDE|SALARIO FAMILIA|AUXILIO/.test(d)) return "beneficio";
  return "provento";
}

/** Totais de custo por tomador: proventos, benefícios, descontos, líquido e encargos (FGTS + INSS patronal estimado). Rateio reparte o funcionário. */
export const ALIQ_INSS_PATRONAL = 0.2;
export function custoPorTomador(p: {
  funcionarios: { id: string; tomador_id: string | null; liquido: number; fgts: number; base_inss_patronal: number }[];
  lancamentos: { funcionario_id: string; rubrica: string; tipo: TipoLanc; valor: number }[];
  classes: Map<string, Classe>; rateios: { funcionario_id: string; tomador_id: string; percentual: number }[];
}) {
  const t = new Map<string, { tomador_id: string; headcount: number; proventos: number; beneficios: number; descontos: number; liquido: number; fgts: number; inssPatronal: number; custo: number; compartilhados: number }>();
  const lancPor = new Map<string, typeof p.lancamentos>();
  for (const l of p.lancamentos) lancPor.set(l.funcionario_id, [...(lancPor.get(l.funcionario_id) ?? []), l]);
  for (const f of p.funcionarios) {
    const rs = p.rateios.filter((r) => r.funcionario_id === f.id);
    const partes = rs.length ? rs.map((r) => ({ tom: r.tomador_id, q: r.percentual / 100 })) : f.tomador_id ? [{ tom: f.tomador_id, q: 1 }] : [{ tom: "sem", q: 1 }];
    for (const { tom, q } of partes) {
      const a = t.get(tom) ?? { tomador_id: tom, headcount: 0, proventos: 0, beneficios: 0, descontos: 0, liquido: 0, fgts: 0, inssPatronal: 0, custo: 0, compartilhados: 0 };
      a.headcount += q; if (rs.length > 1) a.compartilhados += 1;
      for (const l of lancPor.get(f.id) ?? []) {
        const c = p.classes.get(l.rubrica) ?? classePadrao(l.rubrica, l.tipo);
        if (l.tipo === "desconto") a.descontos += l.valor * q;
        else if (c === "beneficio") a.beneficios += l.valor * q;
        else if (c !== "informativo") a.proventos += l.valor * q;
      }
      a.liquido += f.liquido * q; a.fgts += f.fgts * q; a.inssPatronal += f.base_inss_patronal * ALIQ_INSS_PATRONAL * q;
      t.set(tom, a);
    }
  }
  return [...t.values()].map((a) => {
    const x = { ...a, headcount: r2(a.headcount), proventos: r2(a.proventos), beneficios: r2(a.beneficios), descontos: r2(a.descontos), liquido: r2(a.liquido), fgts: r2(a.fgts), inssPatronal: r2(a.inssPatronal) };
    return { ...x, custo: r2(x.proventos + x.beneficios + x.fgts + x.inssPatronal) };
  }).sort((a, b) => b.custo - a.custo);
}

export const variacaoPct = (atual: number, anterior: number | null | undefined) => (anterior ? Math.round(((atual - anterior) / anterior) * 1000) / 10 : null);

/** Nome padrão do documento: tomador_competência_tipo (RF-08). */
export function nomeDocumento(tomador: string, competencia: string, tipo: string) {
  const limpa = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toUpperCase();
  return `${limpa(tomador)}_${competencia.slice(0, 7)}_${limpa(tipo)}.pdf`;
}
