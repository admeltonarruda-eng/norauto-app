/** Cadastro em massa de itens de EPI/uniforme a partir de planilha ou texto colado. Browser-safe e testado. */
import { caDigitos } from "./epi-ca";

export type TamanhoTipoLote = "unico" | "calcado" | "vestuario" | "camisa" | "luva";
export type LinhaItemLote = {
  linha: number; nome: string; categoria: "epi" | "uniforme"; ca_numero: string | null; troca_dias: number | null;
  qtd_padrao: number; tamanho_tipo: TamanhoTipoLote; estoque_minimo: number; custo_unitario: number | null; fabricante: string | null;
  erros: string[]; avisos: string[]; acao: "novo" | "atualizar" | "ignorar";
};

const sem = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export const chaveNomeItem = (s: string) => sem(s).replace(/\s+/g, " ").toUpperCase();

const COLUNAS: Record<string, string[]> = {
  nome: ["nome", "item", "descricao", "epi", "produto", "material"],
  categoria: ["tipo", "categoria", "grupo"],
  ca: ["ca", "n ca", "nº ca", "no ca", "numero ca", "certificado", "c.a."],
  troca: ["troca", "troca (dias)", "prazo", "prazo troca", "dias", "vida util", "periodicidade"],
  qtd: ["qtd", "quantidade", "qtd padrao", "qtde"],
  tamanho: ["tamanho", "grade", "tipo tamanho"],
  estoque: ["estoque", "estoque minimo", "minimo", "est min"],
  custo: ["custo", "custo unitario", "valor", "preco", "valor unitario"],
  fabricante: ["fabricante", "marca", "modelo"],
};
function mapear(cab: string[]) {
  const m: Record<string, number> = {};
  cab.forEach((c, i) => {
    const n = sem(c).replace(/[^a-z0-9º. ()]/g, " ").replace(/\s+/g, " ").trim();
    for (const [k, al] of Object.entries(COLUNAS)) if (m[k] === undefined && al.some((a) => n === a || n.startsWith(a + " ") || (a.length > 3 && n.includes(a)))) { m[k] = i; break; }
  });
  return m;
}
const numero = (v: unknown) => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/[R$\s]/g, "");
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : NaN;
};
function tamanhoDe(v: string, nome: string): TamanhoTipoLote {
  const t = sem(v + " " + nome);
  if (/calcad|bota|botina|sapato|tenis/.test(t)) return "calcado";
  if (/luva/.test(t)) return "luva";
  if (/camis|jaquet|colete|blus|moletom/.test(t)) return "camisa";
  if (/calca|bermuda|vestuar/.test(t)) return "vestuario";
  return "unico";
}
/** Converte troca escrita em meses/anos/dias para dias ("6 meses" → 180, "1 ano" → 365, "90" → 90). */
export function trocaEmDias(v: unknown): number | null {
  const s = sem(v);
  if (!s) return null;
  const n = Number((s.match(/\d+([.,]\d+)?/)?.[0] ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return NaN;
  if (/ano/.test(s)) return Math.round(n * 365);
  if (/mes/.test(s)) return Math.round(n * 30);
  if (/sem/.test(s)) return Math.round(n * 7);
  return Math.round(n);
}

/** Lê a grade (1ª linha = cabeçalho) e devolve as linhas validadas. `existentes` = nomes já cadastrados (viram "atualizar"). */
export function lerItensLote(grade: unknown[][], existentes: string[] = []): { linhas: LinhaItemLote[]; erroCabecalho: string | null } {
  const [cab, ...corpo] = grade;
  const m = mapear((cab ?? []).map((c) => String(c ?? "")));
  if (m.nome === undefined) return { linhas: [], erroCabecalho: "Não achei a coluna do nome do item (ex.: Item, Nome ou Descrição)." };
  const ja = new Set(existentes.map(chaveNomeItem));
  const vistos = new Set<string>();
  const linhas: LinhaItemLote[] = [];
  corpo.forEach((r, i) => {
    const g = (k: string) => (m[k] === undefined ? "" : r[m[k]]);
    const nome = String(g("nome") ?? "").trim().replace(/\s+/g, " ");
    if (!nome) return;
    const erros: string[] = []; const avisos: string[] = [];
    const tipoTxt = sem(g("categoria"));
    const ca = caDigitos(g("ca")) || null;
    const categoria: "epi" | "uniforme" = /unif|vestim|fard/.test(tipoTxt) ? "uniforme" : /epi|protec|seguranc/.test(tipoTxt) || ca ? "epi" : (/camisa|calca|bone|cracha|jaqueta|polo/.test(sem(nome)) ? "uniforme" : "epi");
    const troca = trocaEmDias(g("troca"));
    if (Number.isNaN(troca)) erros.push("Prazo de troca inválido");
    else if (troca !== null && (troca < 1 || troca > 3650)) erros.push("Prazo de troca entre 1 e 3650 dias");
    const qtd = numero(g("qtd"));
    if (Number.isNaN(qtd)) erros.push("Quantidade inválida");
    const est = numero(g("estoque"));
    if (Number.isNaN(est)) erros.push("Estoque mínimo inválido");
    const custo = numero(g("custo"));
    if (Number.isNaN(custo) || (custo !== null && custo < 0)) erros.push("Custo inválido");
    if (categoria === "epi" && !ca) avisos.push("EPI sem nº de CA — não poderá ser liberado");
    if (troca === null) avisos.push("Sem prazo de troca");
    const k = chaveNomeItem(nome);
    if (vistos.has(k)) erros.push("Item repetido na planilha");
    vistos.add(k);
    linhas.push({
      linha: i + 2, nome: nome.slice(0, 120), categoria, ca_numero: categoria === "epi" ? ca : null,
      troca_dias: Number.isNaN(troca) ? null : troca, qtd_padrao: Math.max(1, Math.min(50, Math.round(Number.isNaN(qtd) || qtd === null ? 1 : qtd))),
      tamanho_tipo: tamanhoDe(String(g("tamanho") ?? ""), nome), estoque_minimo: Math.max(0, Math.round(Number.isNaN(est) || est === null ? 0 : est)),
      custo_unitario: Number.isNaN(custo) ? null : custo, fabricante: String(g("fabricante") ?? "").trim() || null,
      erros, avisos, acao: erros.length ? "ignorar" : ja.has(k) ? "atualizar" : "novo",
    });
  });
  return { linhas, erroCabecalho: null };
}

/** Situação de liberação de um item (mesma regra do banco). */
export type SituacaoLiberacao = "liberado" | "pronto" | "pendente";
export function pendenciasLiberacao(i: { categoria: string; ca_numero: string | null; ca_validade: string | null; foto_path?: string | null; ca_situacao?: string | null }, caNaBase: boolean, hoje: string): string[] {
  const p: string[] = [];
  if (!i.foto_path) p.push("sem foto");
  if (i.categoria === "epi") {
    if (!i.ca_numero) p.push("sem nº de CA");
    else if (!caNaBase) p.push("CA não encontrado na base oficial");
    if (!i.ca_validade) p.push("CA sem validade");
    else if (i.ca_validade < hoje) p.push("CA vencido");
  }
  return p;
}
export function situacaoLiberacao(liberado: boolean, pend: string[]): SituacaoLiberacao {
  return liberado ? "liberado" : pend.length ? "pendente" : "pronto";
}

/** Casa arquivos de foto com itens: nome do arquivo contendo o nº do CA, senão o nome do item. */
export function casarFotos<I extends { id: string; nome: string; ca_numero: string | null }>(arquivos: string[], itens: I[]) {
  return arquivos.map((arq) => {
    const base = arq.replace(/\.[^.]+$/, "");
    const dig = (base.match(/\d{3,6}/g) ?? []).map(caDigitos);
    const porCa = itens.filter((i) => i.ca_numero && dig.includes(caDigitos(i.ca_numero)));
    if (porCa.length === 1) return { arquivo: arq, item: porCa[0], por: "CA" as const };
    const k = chaveNomeItem(base.replace(/[_-]+/g, " "));
    const porNome = itens.filter((i) => chaveNomeItem(i.nome) === k);
    if (porNome.length === 1) return { arquivo: arq, item: porNome[0], por: "nome" as const };
    return { arquivo: arq, item: null, por: porCa.length > 1 ? ("ambiguo" as const) : ("nenhum" as const) };
  });
}

/** Grupos do painel de EPIs não liberados. Um item pode estar em "foto" e "ca" ao mesmo tempo; "aprovacao" = tudo certo, falta só liberar. */
export type GrupoNaoLiberado = "foto" | "ca" | "aprovacao";
export function gruposNaoLiberado(liberado: boolean, pend: string[]): GrupoNaoLiberado[] {
  if (liberado) return [];
  const g: GrupoNaoLiberado[] = [];
  if (pend.includes("sem foto")) g.push("foto");
  if (pend.some((p) => p !== "sem foto")) g.push("ca");
  if (!g.length) g.push("aprovacao");
  return g;
}

/** Dias até o vencimento do CA quando está entre hoje e o limite de aviso (inclusive); senão null. */
export function diasParaVencerCa(i: { categoria: string; ca_validade: string | null }, hoje: string, limiteDias: number): number | null {
  if (i.categoria !== "epi" || !i.ca_validade || i.ca_validade < hoje) return null;
  const d = Math.round((Date.parse(i.ca_validade) - Date.parse(hoje)) / 86400000);
  return d <= limiteDias ? d : null;
}
export const AVISO_CA_DIAS = 60;
