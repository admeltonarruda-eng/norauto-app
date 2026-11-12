/**
 * Leitura da planilha de colaboradores do SGG (módulo puro, testável).
 * Recebe linhas já extraídas (cabeçalho → valor) e devolve colaboradores
 * com seus documentos (ASO, CNH, treinamentos) e erros por linha.
 *
 * Colunas de documento: se o cabeçalho tiver "validade"/"vencimento" o valor
 * é a validade; senão é a data de realização e a validade é calculada.
 */
import { validadeSugerida } from "./sgg-requisitos";

export type Celula = string | number | Date | null | undefined;
export type Linha = Record<string, Celula>;

export interface DocImport { tipo: string; emissao: string | null; validade: string | null; resultado?: string | null }
export interface ColabImport {
  linha: number;
  nome: string;
  cpf: string | null;
  funcao: string | null;
  contrato: string | null;
  admissao: string | null;
  cnh_numero: string | null;
  cnh_categoria: string | null;
  cnh_ear: boolean;
  empresa: string | null;
  matricula: string | null;
  situacao: string | null;
  tomador: string | null;
  data_nascimento: string | null;
  /** Fim do contrato de experiência (prorrogação, senão 1º vencimento) — só quando é depois da admissão. */
  fim_experiencia: string | null;
  responsavel: string | null;
  /** false quando a situação indica desligamento (demissão/demitido/desligado). */
  ativo: boolean;
  docs: DocImport[];
}

export const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const CAMPOS: Record<string, string[]> = {
  nome: ["nome", "colaborador", "funcionario", "nome completo"],
  cpf: ["cpf"],
  funcao: ["funcao", "cargo", "nome do cargo"],
  empresa: ["empresa", "empregador", "razao social"],
  matricula: ["matricula", "registro"],
  situacao: ["situacao", "status"],
  situacao2: ["coluna1", "situacao do colaborador", "situacao funcionario"],
  data_nascimento: ["data nascimento", "nascimento", "data de nascimento"],
  venc_prorrogacao: ["venc prorrogacao", "vencimento prorrogacao"],
  venc_contrato: ["venc do contrato", "vencimento do contrato", "venc contrato"],
  responsavel: ["responsavel"],
  tomador: ["tomador", "cliente", "tomador de servico"],
  contrato: ["contrato", "numero contrato", "n contrato", "cliente contrato"],
  admissao: ["admissao", "data admissao", "data de admissao"],
  cnh_numero: ["cnh", "numero cnh", "n cnh", "registro cnh"],
  cnh_categoria: ["categoria", "categoria cnh", "cat cnh"],
  cnh_ear: ["ear", "cnh ear"],
};

/** Palavras que identificam cada tipo de documento no cabeçalho. */
const DOCS: { tipo: string; chaves: string[] }[] = [
  { tipo: "cnh", chaves: ["validade cnh", "vencimento cnh", "cnh validade", "cnh vencimento"] },
  { tipo: "aso", chaves: ["aso"] },
  { tipo: "toxicologico", chaves: ["toxicologico", "toxico"] },
  { tipo: "curso_coletivo", chaves: ["coletivo", "transporte de passageiros", "curso passageiros"] },
  { tipo: "direcao_defensiva", chaves: ["defensiva"] },
  { tipo: "primeiros_socorros", chaves: ["primeiros socorros", "socorros"] },
  { tipo: "nr06", chaves: ["nr 06", "nr06", "nr 6", "epi"] },
  { tipo: "nr35", chaves: ["nr 35", "nr35", "altura"] },
  { tipo: "ordem_servico", chaves: ["ordem de servico", "integracao"] },
];

const pad = (n: number) => String(n).padStart(2, "0");

/** Aceita Date, serial do Excel, "dd/mm/aaaa", "dd/mm/aa" e "aaaa-mm-dd". */
export function dataIso(v: Celula): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const mes = Number(m[2]), dia = Number(m[1]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
    return `${ano}-${pad(mes)}-${pad(dia)}`;
  }
  return null;
}

const texto = (v: Celula) => {
  if (v == null) return null;
  const s = v instanceof Date ? dataIso(v) ?? "" : String(v).trim();
  return s ? s : null;
};

export const cpfLimpo = (v: Celula) => {
  const d = String(v ?? "").replace(/\D/g, "");
  if (!d) return null;
  return d.padStart(11, "0").slice(-11);
};

function achaCampo(cab: string): string | null {
  const n = norm(cab);
  for (const [campo, aliases] of Object.entries(CAMPOS)) if (aliases.includes(n)) return campo;
  return null;
}

function achaDoc(cab: string): { tipo: string; ehValidade: boolean } | null {
  const n = norm(cab);
  const ehValidade = /valid|venc/.test(n);
  for (const d of DOCS) {
    if (d.chaves.some((k) => n.includes(k))) {
      if (d.tipo === "cnh" && !ehValidade) return null;
      return { tipo: d.tipo, ehValidade };
    }
  }
  return null;
}

/** Abas conhecidas da planilha de efetivo → razão social. */
const EMPRESAS_ABA: Record<string, string> = {
  nrt: "Norauto Rent a Car Ltda",
  log: "Norauto Logística & Navegação Ltda",
};
export const empresaDaAba = (aba: string) => EMPRESAS_ABA[norm(aba)] ?? aba.trim();

/** Razão social padrão das duas empresas Norauto, venha "NORAUTO RENT A CAR", "NRT", "NORAUTO LOGISTICA" ou "LOG". */
export function empresaCanonica(v: string | null | undefined): string | null {
  const n = norm(v ?? "");
  if (!n) return null;
  if (n === "nrt" || n.includes("rent a car")) return EMPRESAS_ABA.nrt;
  if (n === "log" || (n.includes("norauto") && n.includes("logistica"))) return EMPRESAS_ABA.log;
  return (v ?? "").trim();
}
const pareceEmpresa = (v: string | null) => /norauto|ltda|\bs\/?a\b|eireli/i.test(v ?? "");

export const situacaoInativa = (s: string | null | undefined) => /demiss|demitid|deslig|rescis/i.test(s ?? "");

/**
 * Liga o tomador ao contrato só quando o nome bate com UM único contrato
 * (prefixo do nome do cliente). Cliente com 2+ contratos fica sem vínculo,
 * para não atribuir a pessoa ao contrato errado.
 */
export function casarTomador(tomador: string | null | undefined, contratos: { id: string; contratada: string }[]): string | null {
  const t = norm(tomador ?? "");
  if (t.length < 4) return null;
  const achados = contratos.filter((c) => norm(c.contratada).startsWith(t));
  return achados.length === 1 ? achados[0].id : null;
}

export function lerColaboradores(linhas: Linha[], primeiraLinha = 2, empresaPadrao: string | null = null): { colaboradores: ColabImport[]; erros: { linha: number; msg: string }[] } {
  const colaboradores: ColabImport[] = [];
  const erros: { linha: number; msg: string }[] = [];
  const vistos = new Set<string>();

  linhas.forEach((row, i) => {
    const linha = primeiraLinha + i;
    const out: ColabImport = { linha, nome: "", cpf: null, funcao: null, contrato: null, admissao: null, cnh_numero: null, cnh_categoria: null, cnh_ear: false, empresa: empresaPadrao, matricula: null, situacao: null, tomador: null, data_nascimento: null, fim_experiencia: null, responsavel: null, ativo: true, docs: [] };
    const extra: Record<string, Celula> = {};
    const docs = new Map<string, DocImport>();

    for (const [cab, valor] of Object.entries(row)) {
      const doc = achaDoc(cab);
      if (doc) {
        if (doc.tipo === "aso" && valor != null && /apto|inapto/i.test(String(valor)) && !dataIso(valor)) {
          const d = docs.get("aso") ?? { tipo: "aso", emissao: null, validade: null };
          d.resultado = /inapto/i.test(String(valor)) ? "Inapto" : "Apto";
          docs.set("aso", d);
          continue;
        }
        const iso = dataIso(valor);
        if (valor != null && valor !== "" && !iso) { erros.push({ linha, msg: `Data inválida em "${cab}": ${String(valor)}` }); continue; }
        if (!iso) continue;
        const d = docs.get(doc.tipo) ?? { tipo: doc.tipo, emissao: null, validade: null };
        if (doc.ehValidade) d.validade = iso; else d.emissao = iso;
        docs.set(doc.tipo, d);
        continue;
      }
      const campo = achaCampo(cab);
      if (!campo) continue;
      if (campo === "situacao2" || campo === "venc_prorrogacao" || campo === "venc_contrato") extra[campo] = valor;
      else if (campo === "data_nascimento") out.data_nascimento = dataIso(valor);
      else if (campo === "cpf") out.cpf = cpfLimpo(valor);
      else if (campo === "admissao") out.admissao = dataIso(valor);
      else if (campo === "cnh_ear") out.cnh_ear = /^(s|sim|x|1|true)$/i.test(String(valor ?? "").trim());
      else if (campo === "cnh_categoria") out.cnh_categoria = texto(valor)?.toUpperCase() ?? null;
      else if (campo === "empresa") out.empresa = texto(valor) ?? empresaPadrao;
      else if (campo === "matricula") out.matricula = valor == null || valor === "" ? null : String(valor).trim();
      else (out as unknown as Record<string, string | null>)[campo] = texto(valor);
    }

    if (!out.nome) {
      if (Object.values(row).some((v) => v != null && String(v).trim() !== "")) erros.push({ linha, msg: "Linha sem nome — ignorada" });
      return;
    }
    // Planilha do RH: a coluna "Situação" traz a empresa e a situação vem na coluna seguinte ("Coluna1").
    if (pareceEmpresa(out.situacao)) { out.empresa = out.situacao; out.situacao = texto(extra.situacao2); }
    else if (!out.situacao && extra.situacao2 != null) out.situacao = texto(extra.situacao2);
    out.empresa = empresaCanonica(out.empresa);
    const fim = dataIso(extra.venc_prorrogacao) ?? dataIso(extra.venc_contrato);
    out.fim_experiencia = fim && out.admissao && fim > out.admissao ? fim : null;
    out.ativo = !situacaoInativa(out.situacao);
    if (out.tomador) out.tomador = out.tomador.replace(/[\s-]+$/, "").trim() || null;
    if (out.funcao) out.funcao = out.funcao.replace(/[\s-]+$/, "").replace(/\s{2,}/g, " ").trim();
    if (out.cpf && out.cpf.length !== 11) erros.push({ linha, msg: `CPF inválido: ${out.cpf}` });
    const chave = out.cpf ?? norm(out.nome);
    if (vistos.has(chave)) { erros.push({ linha, msg: `${out.nome} repetido na planilha — mantida a primeira linha` }); return; }
    vistos.add(chave);
    // "EAR" escrito na categoria (ex.: "D EAR") também conta.
    if (out.cnh_categoria && /EAR/.test(out.cnh_categoria)) { out.cnh_ear = true; out.cnh_categoria = out.cnh_categoria.replace(/\s*EAR\s*/g, "").trim() || null; }

    for (const d of docs.values()) {
      if (!d.validade && d.emissao) d.validade = validadeSugerida(d.tipo, d.emissao);
      if (d.emissao || d.validade) out.docs.push(d);
    }
    colaboradores.push(out);
  });

  return { colaboradores, erros };
}

/** Cabeçalho do modelo de planilha oferecido para download. */
export const MODELO_COLUNAS = [
  "Nome", "CPF", "Função", "Contrato", "Admissão", "CNH", "Categoria CNH", "EAR", "Validade CNH",
  "Data ASO", "Resultado ASO", "Data toxicológico", "Data curso coletivo", "Data direção defensiva",
  "Data NR 06", "Data primeiros socorros", "Data integração",
];
