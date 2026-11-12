// Relatório "Veículos por contrato de locação" do sistema da locadora (browser-safe).
// Lê a planilha, casa cada placa com a frota e cada contrato comercial com um contrato do sistema
// e monta o plano de importação revisado na tela. A gravação é feita só pela RPC importar_relatorio_locacao.

export type LinhaLocacao = {
  linha: number;
  placa: string;
  montadora: string;
  modelo: string;
  renavam: string;
  chassi: string;
  km: number | null;
  kmEm: string | null; // ISO yyyy-mm-dd
  anoModelo: string;
  localizacao: string;
  proprietario: string;
  situacao: string;
  contratoComercial: string;
  tipoContrato: string;
  contratoLocacao: string;
  cnpjCliente: string;
  razaoSocial: string;
  nomeFantasia: string;
  inicio: string | null;
  termino: string | null;
  seguradora: string;
  unidadeVeiculo: string;
  unidadeOperacao: string;
  unidadeContrato: string;
};

export type ContratoRef = { id: string; numero_contrato: string | null; cod_sap: string | null; contratada: string; cnpj: string | null; status: string | null };
export type VeiculoRef = { id: string; placa: string; modelo: string | null; contract_id: string | null; filial_id: string | null; km_atual: number; ativo: boolean; observacoes: string | null };
export type FilialRef = { id: string; nome: string; cnpj: string | null; is_matriz: boolean; ativo: boolean; cidade?: string | null };
export type AliasRef = { cliente_cnpj: string; contrato_comercial: string; contract_id: string };

const COLUNAS: Record<keyof Omit<LinhaLocacao, "linha">, string[]> = {
  placa: ["placa"],
  montadora: ["montadora"],
  modelo: ["modelo"],
  renavam: ["renavam"],
  chassi: ["chassi"],
  km: ["km confirmado"],
  kmEm: ["km confirmado em"],
  anoModelo: ["ano modelo"],
  localizacao: ["localizacao do veiculo"],
  proprietario: ["proprietario"],
  situacao: ["situacao"],
  contratoComercial: ["contrato comercial"],
  tipoContrato: ["tipo de contrato"],
  contratoLocacao: ["contrato de locacao"],
  cnpjCliente: ["cpf / cnpj cliente", "cnpj cliente", "cpf/cnpj cliente"],
  razaoSocial: ["razao social cliente"],
  nomeFantasia: ["nome fantasia cliente"],
  inicio: ["inicio de contrato"],
  termino: ["termino do contrato"],
  seguradora: ["seguradora"],
  unidadeVeiculo: ["unidade do veiculo"],
  unidadeOperacao: ["unidade de operacao do veiculo"],
  unidadeContrato: ["unidade do contrato"],
};
const OBRIGATORIAS = ["placa", "contratoComercial", "cnpjCliente"] as const;

export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const normCab = (s: string) => semAcento(s).toLowerCase().replace(/\s+/g, " ").trim();
export const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
export const normPlacaLoc = (s: string) => semAcento(s).toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Converte o valor de uma célula (texto, número, data, rich text, fórmula) em texto. */
export function textoCelula(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("result" in o) return textoCelula(o.result);
    if ("text" in o) return textoCelula(o.text);
    return "";
  }
  return String(v);
}

/** Data ISO (yyyy-mm-dd) de uma célula: Date, "2026-11-06 10:30", "06/11/2026" ou número serial do Excel. */
export function dataCelula(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = textoCelula(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

function numeroKm(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null;
  const s = textoCelula(v).trim();
  if (!s) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Lê as linhas da planilha (primeira linha com "Placa" e "Contrato Comercial" é o cabeçalho). */
export function lerRelatorioLocacao(raw: unknown[][]): { linhas: LinhaLocacao[]; ignoradas: number } {
  const iCab = raw.slice(0, 30).findIndex((r) => {
    const c = (r ?? []).map((x) => normCab(textoCelula(x)));
    return c.includes("placa") && c.includes("contrato comercial");
  });
  if (iCab < 0) throw new Error("Cabeçalho não encontrado: a planilha precisa das colunas Placa e Contrato Comercial (relatório de veículos por contrato de locação).");
  const cab = (raw[iCab] ?? []).map((x) => normCab(textoCelula(x)));
  const idx = {} as Record<keyof typeof COLUNAS, number>;
  for (const [k, nomes] of Object.entries(COLUNAS)) idx[k as keyof typeof COLUNAS] = cab.findIndex((c) => nomes.includes(c));
  const faltam = OBRIGATORIAS.filter((k) => idx[k] < 0);
  if (faltam.length) throw new Error(`Colunas obrigatórias ausentes: ${faltam.join(", ")}.`);

  const linhas: LinhaLocacao[] = [];
  let ignoradas = 0;
  for (let i = iCab + 1; i < raw.length; i++) {
    const r = raw[i] ?? [];
    const cel = (k: keyof typeof COLUNAS) => (idx[k] >= 0 ? r[idx[k]] : undefined);
    const txt = (k: keyof typeof COLUNAS) => textoCelula(cel(k)).replace(/\s+/g, " ").trim();
    const placa = normPlacaLoc(txt("placa"));
    if (!placa) { if (r.some((x) => textoCelula(x).trim())) ignoradas++; continue; }
    if (placa.length !== 7) { ignoradas++; continue; }
    linhas.push({
      linha: i + 1, placa,
      montadora: txt("montadora"), modelo: txt("modelo"), renavam: txt("renavam"), chassi: txt("chassi"),
      km: numeroKm(cel("km")), kmEm: dataCelula(cel("kmEm")), anoModelo: txt("anoModelo"),
      localizacao: txt("localizacao"), proprietario: txt("proprietario"), situacao: txt("situacao").toUpperCase(),
      contratoComercial: txt("contratoComercial"), tipoContrato: txt("tipoContrato"), contratoLocacao: txt("contratoLocacao"),
      cnpjCliente: txt("cnpjCliente"), razaoSocial: txt("razaoSocial"), nomeFantasia: txt("nomeFantasia"),
      inicio: dataCelula(cel("inicio")), termino: dataCelula(cel("termino")), seguradora: txt("seguradora"),
      unidadeVeiculo: txt("unidadeVeiculo"), unidadeOperacao: txt("unidadeOperacao"), unidadeContrato: txt("unidadeContrato"),
    });
  }
  return { linhas, ignoradas };
}

/** Chave do contrato comercial da locadora (cliente + contrato), usada para lembrar o vínculo escolhido. */
export function chaveAlias(cnpj: string, contratoComercial: string) {
  return `${digitos(cnpj)}|${semAcento(contratoComercial).toUpperCase().replace(/\s+/g, " ").trim()}`;
}

export type ComoCasou = "lembrado" | "cnpj_numero" | "raiz_numero" | "cnpj_unico" | "raiz_unica";
export const COMO_LABEL: Record<ComoCasou, string> = {
  lembrado: "Vínculo lembrado",
  cnpj_numero: "CNPJ + número",
  raiz_numero: "Raiz do CNPJ + número",
  cnpj_unico: "Único contrato do CNPJ",
  raiz_unica: "Único contrato do cliente",
};

function mesmoNumero(contratoComercial: string, c: ContratoRef) {
  const dn = digitos(contratoComercial);
  if (dn.length < 4) return false;
  return [c.numero_contrato, c.cod_sap].some((x) => {
    const dc = digitos(x);
    return dc.length >= 4 && (dc.includes(dn) || dn.includes(dc));
  });
}

/** Casa o contrato comercial da locadora com um contrato do sistema: vínculo lembrado, depois CNPJ/raiz + número, depois contrato único do CNPJ/raiz. */
export function casarContrato(l: Pick<LinhaLocacao, "cnpjCliente" | "contratoComercial">, contratos: ContratoRef[], aliases: AliasRef[]):
  { contract_id: string | null; como: ComoCasou | null; candidatos: string[] } {
  const chave = chaveAlias(l.cnpjCliente, l.contratoComercial);
  const lembrado = aliases.find((a) => chaveAlias(a.cliente_cnpj, a.contrato_comercial) === chave && contratos.some((c) => c.id === a.contract_id));
  if (lembrado) return { contract_id: lembrado.contract_id, como: "lembrado", candidatos: [lembrado.contract_id] };
  const cn = digitos(l.cnpjCliente);
  if (cn.length < 11) return { contract_id: null, como: null, candidatos: [] };
  const raiz = cn.length === 14 ? cn.slice(0, 8) : cn;
  const doCnpj = contratos.filter((c) => digitos(c.cnpj) === cn);
  const daRaiz = contratos.filter((c) => (digitos(c.cnpj).length === 14 ? digitos(c.cnpj).slice(0, 8) : digitos(c.cnpj)) === raiz);
  const passos: [ContratoRef[], ComoCasou][] = [
    [doCnpj.filter((c) => mesmoNumero(l.contratoComercial, c)), "cnpj_numero"],
    [daRaiz.filter((c) => mesmoNumero(l.contratoComercial, c)), "raiz_numero"],
    [doCnpj, "cnpj_unico"],
    [daRaiz, "raiz_unica"],
  ];
  for (const [lista, como] of passos) if (lista.length === 1) return { contract_id: lista[0].id, como, candidatos: [lista[0].id] };
  return { contract_id: null, como: null, candidatos: daRaiz.map((c) => c.id) };
}

/** Filial da Norauto pela unidade do relatório: CNPJ no texto, senão "MATRIZ" (sem Logística) = matriz, senão cidade/nome. */
export function filialDaUnidade(texto: string, filiais: FilialRef[]): string | null {
  if (!texto) return null;
  const ativas = filiais.filter((f) => f.ativo);
  const cnpjs = texto.match(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g) ?? [];
  for (const c of cnpjs) {
    const f = ativas.find((x) => digitos(x.cnpj) === digitos(c));
    if (f) return f.id;
  }
  const t = semAcento(texto).toUpperCase();
  const logistica = t.includes("LOGISTICA");
  if (!logistica && t.includes("MATRIZ")) return ativas.find((f) => f.is_matriz)?.id ?? null;
  const porNome = ativas.filter((f) => {
    const n = semAcento(f.nome).toUpperCase();
    if (n.includes("LOGISTICA") !== logistica) return false;
    const cidade = semAcento(f.cidade ?? n.split(/FILIAL|—|-/).pop() ?? "").toUpperCase().trim();
    return cidade.length >= 4 && t.includes(cidade);
  });
  return porNome.length === 1 ? porNome[0].id : null;
}

/** Troca (ou acrescenta) um campo "Nome: valor" nas observações de procedência, sem mexer nos demais. */
export function definirCampoObs(obs: string | null, campo: string, valor: string): string {
  const v = valor.replace(/;/g, ",").trim();
  const base = obs ?? "";
  if (!v) return base;
  const re = new RegExp(`(^|[;—]\\s*)${campo}: [^;]*`);
  if (re.test(base)) return base.replace(re, (_m, pre) => `${pre}${campo}: ${v}`);
  return base ? `${base}; ${campo}: ${v}` : `${campo}: ${v}`;
}

const brData = (iso: string) => iso.split("-").reverse().join("/");

/** Observações atualizadas com a situação do relatório (procedência importada — lida por relatorios-frota). */
export function observacoesDoRelatorio(obs: string | null, l: LinhaLocacao, dataRelatorio: string): string {
  let o = obs && obs.trim() ? obs : `Importado do relatório de locação ${brData(dataRelatorio)} — Montadora: ${l.montadora}; Chassi: ${l.chassi}; Renavam: ${l.renavam}; Ano Modelo: ${l.anoModelo}`;
  o = definirCampoObs(o, "Situação", l.situacao || "LOCADO");
  o = definirCampoObs(o, "Localização do Veículo", l.localizacao);
  o = definirCampoObs(o, "Cliente", l.nomeFantasia || l.razaoSocial);
  o = definirCampoObs(o, "Contrato de Locação", l.contratoLocacao);
  o = definirCampoObs(o, "Contrato Comercial", l.contratoComercial);
  return o;
}

/** Veículo que saiu do relatório e foi liberado do contrato volta para disponível. */
export function observacoesLiberado(obs: string | null) {
  let o = definirCampoObs(obs, "Situação", "DISPONÍVEL");
  o = definirCampoObs(o, "Localização do Veículo", "NO PÁTIO");
  return o;
}

export type ItemPlano = {
  l: LinhaLocacao;
  veiculo: VeiculoRef | null;
  acao: "atualizar" | "novo" | "duplicada";
  chave: string;
  contratoNovo: string | null;
  como: ComoCasou | null;
  candidatos: string[];
  contratoAtual: string | null;
  mudaContrato: boolean;   // tinha outro contrato
  ganhaContrato: boolean;  // não tinha contrato
  kmSobe: boolean;
  filialRelatorio: string | null;
  filialDiverge: boolean;
  reativa: boolean;
};

export type Plano = {
  itens: ItemPlano[];
  foraDoRelatorio: VeiculoRef[]; // ativos com contrato (ou LOCADO) que não aparecem no relatório
  dataRelatorio: string;
};

const situacaoObs = (o: string | null) => (o?.match(/Situação: ([^;]+)/)?.[1] ?? "").trim().toUpperCase();

/**
 * Plano de importação. `escolhas` = contrato escolhido na tela por chave de contrato comercial
 * (vale sobre o casamento automático e é lembrado nas próximas importações).
 */
export function planejarImportacao(
  linhas: LinhaLocacao[], veiculos: VeiculoRef[], contratos: ContratoRef[], aliases: AliasRef[], filiais: FilialRef[],
  escolhas: Record<string, string | null> = {}, hoje = new Date().toISOString().slice(0, 10),
): Plano {
  const porPlaca = new Map(veiculos.map((v) => [normPlacaLoc(v.placa), v]));
  const vistas = new Set<string>();
  const itens: ItemPlano[] = linhas.map((l) => {
    const veiculo = porPlaca.get(l.placa) ?? null;
    const chave = chaveAlias(l.cnpjCliente, l.contratoComercial);
    const auto = casarContrato(l, contratos, aliases);
    const escolhido = chave in escolhas ? escolhas[chave] : undefined;
    const contratoNovo = escolhido !== undefined ? escolhido : auto.contract_id;
    const como = escolhido !== undefined ? (escolhido ? "lembrado" : null) : auto.como;
    const filialRelatorio = filialDaUnidade(l.unidadeOperacao || l.unidadeVeiculo, filiais);
    const dup = vistas.has(l.placa);
    vistas.add(l.placa);
    const atual = veiculo?.contract_id ?? null;
    return {
      l, veiculo, chave, contratoNovo, como, candidatos: auto.candidatos, contratoAtual: atual,
      acao: dup ? "duplicada" : veiculo ? "atualizar" : "novo",
      mudaContrato: !!veiculo && !!atual && !!contratoNovo && atual !== contratoNovo,
      ganhaContrato: !!contratoNovo && !atual,
      kmSobe: !!veiculo && l.km != null && l.km > veiculo.km_atual,
      filialRelatorio,
      filialDiverge: !!veiculo && !!filialRelatorio && !!veiculo.filial_id && veiculo.filial_id !== filialRelatorio,
      reativa: !!veiculo && !veiculo.ativo,
    };
  });
  const noRelatorio = new Set(linhas.map((l) => l.placa));
  const foraDoRelatorio = veiculos.filter((v) => v.ativo && !noRelatorio.has(normPlacaLoc(v.placa))
    && (!!v.contract_id || situacaoObs(v.observacoes) === "LOCADO"));
  const datas = linhas.map((l) => l.kmEm).filter((d): d is string => !!d).sort();
  return { itens, foraDoRelatorio, dataRelatorio: datas[datas.length - 1] ?? hoje };
}

export type GrupoContrato = { chave: string; cliente: string; cnpj: string; contratoComercial: string; qtd: number; contract_id: string | null; como: ComoCasou | null; candidatos: string[] };

/** Agrupa as linhas por contrato comercial (cliente + contrato) para revisão do vínculo. */
export function gruposDeContrato(plano: Plano): GrupoContrato[] {
  const m = new Map<string, GrupoContrato>();
  for (const it of plano.itens) {
    if (it.acao === "duplicada") continue;
    const g = m.get(it.chave);
    if (g) { g.qtd++; continue; }
    m.set(it.chave, {
      chave: it.chave, cliente: it.l.nomeFantasia || it.l.razaoSocial, cnpj: it.l.cnpjCliente, contratoComercial: it.l.contratoComercial,
      qtd: 1, contract_id: it.contratoNovo, como: it.como, candidatos: it.candidatos,
    });
  }
  return [...m.values()].sort((a, b) => Number(!!a.contract_id) - Number(!!b.contract_id) || a.cliente.localeCompare(b.cliente));
}

export function resumoPlano(plano: Plano) {
  const it = plano.itens.filter((i) => i.acao !== "duplicada");
  return {
    linhas: plano.itens.length,
    encontrados: it.filter((i) => i.acao === "atualizar").length,
    novos: it.filter((i) => i.acao === "novo").length,
    duplicadas: plano.itens.length - it.length,
    vinculados: it.filter((i) => i.contratoNovo).length,
    ganhaContrato: it.filter((i) => i.ganhaContrato).length,
    trocas: it.filter((i) => i.mudaContrato).length,
    semContrato: it.filter((i) => !i.contratoNovo).length,
    kmSobe: it.filter((i) => i.kmSobe).length,
    filialDiverge: it.filter((i) => i.filialDiverge).length,
    foraDoRelatorio: plano.foraDoRelatorio.length,
  };
}

/** Renavam com 11 dígitos: tira o ".0" de número do Excel e repõe zeros à esquerda; inválido = null. */
export function normRenavam(v: string | null | undefined): string | null {
  const d = (v ?? "").trim().replace(/\.0+$/, "").replace(/\D/g, "");
  return d.length >= 9 && d.length <= 11 ? d.padStart(11, "0") : null;
}

/** Chassi só com letras e números, em maiúsculas; inválido (menos de 11 caracteres) = null. */
export function normChassi(v: string | null | undefined): string | null {
  const c = semAcento(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length >= 11 ? c : null;
}

/** Campos de cadastro do veículo vindos do relatório (gravados em colunas próprias pela RPC). */
export function dadosCadastro(l: LinhaLocacao) {
  const ano = l.anoModelo.match(/\d{4}/)?.[0] ?? null;
  return {
    montadora: l.montadora || null,
    ano_modelo: ano,
    chassi: normChassi(l.chassi),
    renavam: normRenavam(l.renavam),
    proprietario: l.proprietario || null,
    seguradora: l.seguradora || null,
    locacao_cliente_nome: l.nomeFantasia || l.razaoSocial || null,
    locacao_tipo_contrato: l.tipoContrato || null,
    locacao_termino: l.termino,
  };
}
