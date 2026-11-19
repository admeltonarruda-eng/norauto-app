// Regras (browser-safe) para anexar fichas antigas de EPI/uniforme (PDF ou foto, preenchidas no papel):
// achar o colaborador e o item do catálogo, sugerir o motivo, barrar linhas já lançadas ou repetidas
// e validar cada linha antes de gravar. A IA só lê o arquivo; quem decide o que entra é a pessoa na revisão.
import { normNome } from "./colaborador-vinculo";
import type { Categoria, EntregaEpi, ItemEpi, Motivo, TamanhoTipo } from "./epi";

export type LinhaLida = {
  data: string | null; item: string; ca: string | null; quantidade: number | null; tamanho: string | null;
  categoria: Categoria | null; motivo: string | null; devolucao: string | null; assinada: boolean | null; observacao: string | null; responsavel?: string | null;
};
export type FichaLida = {
  nome: string | null; cpf: string | null; matricula: string | null; funcao: string | null; admissao: string | null;
  empresa: string | null; data_ficha: string | null; linhas: LinhaLida[];
};

type ColabBusca = { id: string; nome: string; cpf: string | null; matricula: string | null; ativo: boolean };
export type ColabAchado = { id: string; por: "cpf" | "matricula" | "nome" | "nome_parcial" };

const digitos = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

/** CPF → matrícula com o mesmo primeiro nome → nome igual → nome contido; só aceita quando há um único candidato. */
export function acharColaborador(f: Pick<FichaLida, "nome" | "cpf" | "matricula">, colabs: ColabBusca[]): ColabAchado | null {
  const cpf = digitos(f.cpf);
  if (cpf.length === 11) {
    const c = colabs.filter((x) => digitos(x.cpf) === cpf);
    if (c.length === 1) return { id: c[0].id, por: "cpf" };
  }
  const nome = normNome(f.nome);
  const mat = String(f.matricula ?? "").trim().replace(/^0+/, "");
  if (mat && nome) {
    const c = colabs.filter((x) => String(x.matricula ?? "").trim().replace(/^0+/, "") === mat && normNome(x.nome).split(" ")[0] === nome.split(" ")[0]);
    if (c.length === 1) return { id: c[0].id, por: "matricula" };
  }
  if (!nome) return null;
  const unico = (lista: ColabBusca[]) => {
    if (lista.length === 1) return lista[0];
    const ativos = lista.filter((x) => x.ativo);
    return ativos.length === 1 ? ativos[0] : null;
  };
  const igual = unico(colabs.filter((x) => normNome(x.nome) === nome));
  if (igual) return { id: igual.id, por: "nome" };
  const partes = nome.split(" ").filter((p) => p.length > 2);
  if (partes.length >= 2) {
    const contido = unico(colabs.filter((x) => { const n = ` ${normNome(x.nome)} `; return partes.every((p) => n.includes(` ${p} `)); }));
    if (contido) return { id: contido.id, por: "nome_parcial" };
  }
  return null;
}

const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "c", "com", "para", "tipo", "par", "pares", "un", "und", "unid"]);
const tokens = (s: string) => normNome(s).split(" ").filter((t) => t.length > 1 && !PALAVRAS_VAZIAS.has(t));

export type ItemAchado = { id: string; por: "ca" | "aprendido" | "nome" | "parecido" };
/** Texto lido → item do catálogo, aprendido nas fichas já conferidas (chave = normNome do texto). */
export type Apelidos = Map<string, string>;
/** Mesmo nº de CA → mesmo nome → nome parecido (≥ 60% das palavras em comum, sem empate). Só itens ativos. */
export function acharItem(l: Pick<LinhaLida, "item" | "ca" | "categoria">, itens: Pick<ItemEpi, "id" | "nome" | "ca_numero" | "categoria" | "ativo">[], apelidos?: Apelidos): ItemAchado | null {
  const ativos = itens.filter((i) => i.ativo && (!l.categoria || i.categoria === l.categoria));
  const ca = digitos(l.ca);
  if (ca) {
    const c = ativos.filter((i) => digitos(i.ca_numero) === ca);
    if (c.length === 1) return { id: c[0].id, por: "ca" };
  }
  const n = normNome(l.item);
  const ap = apelidos?.get(n);
  if (ap && itens.some((i) => i.id === ap && i.ativo)) return { id: ap, por: "aprendido" };
  const igual = ativos.filter((i) => normNome(i.nome) === n);
  if (igual.length === 1) return { id: igual[0].id, por: "nome" };
  const t = new Set(tokens(l.item));
  if (!t.size) return null;
  const notas = ativos.map((i) => {
    const ti = new Set(tokens(i.nome));
    const comum = [...t].filter((x) => ti.has(x) || [...ti].some((y) => y.length > 3 && x.length > 3 && (y.startsWith(x) || x.startsWith(y)))).length;
    return { i, nota: comum / Math.max(t.size, ti.size), cobre: comum === t.size };
  });
  const bons = notas.filter((x) => x.nota >= 0.6).sort((a, b) => b.nota - a.nota);
  if (bons.length && (bons.length === 1 || bons[0].nota > bons[1].nota)) return { id: bons[0].i.id, por: "parecido" };
  // Nome curto no papel ("Botina") contido no nome de um único item do catálogo.
  const cobrem = notas.filter((x) => x.cobre);
  if (cobrem.length === 1) return { id: cobrem[0].i.id, por: "parecido" };
  return null;
}

/** Tipo de tamanho para criar um item novo no catálogo a partir do nome lido. */
export function tamanhoTipoSugerido(nome: string): TamanhoTipo {
  const n = normNome(nome);
  if (/\b(bota|botina|sapato|calcado|tenis|coturno)\b/.test(n)) return "calcado";
  if (/\bluvas?\b/.test(n)) return "luva";
  if (/\b(calca|bermuda)\b/.test(n)) return "calca";
  if (/\b(camisa|camiseta|jaqueta|blusa|japona|colete|jaleco|macacao|polo|uniforme)\b/.test(n)) return "camisa";
  return "unico";
}

const MOTIVOS: [RegExp, Motivo][] = [
  [/\b(perda|perdeu|extravi|furt|roub)/, "perda"],
  [/\b(dano|danific|rasg|quebr|furad)/, "dano"],
  [/\b(desgast|gast|velh)/, "desgaste"],
  [/\btamanho\b/, "tamanho"],
  [/\b(troca|substitu|reposi|vencid|prazo|periodic)/, "troca_prazo"],
  [/\b(primeira|inicial|admiss|1a|novo colaborador)/, "primeira"],
];
export function motivoDoTexto(t: string | null | undefined): Motivo | null {
  const n = normNome(t);
  if (!n) return null;
  for (const [re, m] of MOTIVOS) if (re.test(n)) return m;
  return null;
}

/** Data ISO válida (AAAA-MM-DD), não futura e não antes de 1990. */
export function dataValida(d: string | null | undefined, hoje: string) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d && d <= hoje && d >= "1990-01-01";
}

export type NovoItem = { nome: string; categoria: Categoria; tamanho_tipo: TamanhoTipo; ca_numero: string };
export type LinhaRevisao = {
  k: number; lida: LinhaLida;
  data: string; item_id: string | null; novo: NovoItem | null; por: ItemAchado["por"] | null;
  ca: string; quantidade: number; tamanho: string; motivo: Motivo; devolucao: string; incluir: boolean; responsavel: string;
};

type Existente = Pick<EntregaEpi, "item_id" | "entregue_em" | "quantidade"> & { anulada_em?: string | null };
/** Mesma entrega = mesmo item, mesma data e mesma quantidade (para o mesmo colaborador). */
export const chaveEntregaImportada = (item: string, data: string, qtd: number) => `${item}|${data}|${Math.round(qtd)}`;

/** Linhas para revisão: item achado (ou novo a criar), motivo do texto ou 1ª entrega/troca, linhas duplicadas desmarcadas. */
export function linhasIniciais(f: FichaLida, itens: Pick<ItemEpi, "id" | "nome" | "ca_numero" | "categoria" | "ativo">[], existentes: Existente[], hoje: string, apelidos?: Apelidos): LinhaRevisao[] {
  const linhas: LinhaRevisao[] = f.linhas.filter((l) => l.item?.trim()).map((l, k) => {
    const achado = acharItem(l, itens, apelidos);
    const categoria: Categoria = l.categoria ?? "epi";
    // Coluna de data em branco: vale a data da ficha (dia em que o colaborador assinou o recebimento).
    const data = dataValida(l.data, hoje) ? l.data! : dataValida(f.data_ficha, hoje) ? f.data_ficha! : "";
    const devol = dataValida(l.devolucao, hoje) ? l.devolucao! : "";
    return {
      k, lida: l, data, item_id: achado?.id ?? null, por: achado?.por ?? null,
      novo: achado ? null : { nome: l.item.trim().replace(/\s+/g, " ").slice(0, 120), categoria, tamanho_tipo: tamanhoTipoSugerido(l.item), ca_numero: digitos(l.ca) ? String(l.ca).trim() : "" },
      ca: String(l.ca ?? "").trim(), quantidade: Math.max(1, Math.min(50, Math.round(Number(l.quantidade) || 1))),
      tamanho: String(l.tamanho ?? "").trim().toUpperCase(), motivo: motivoDoTexto(l.motivo) ?? "primeira", devolucao: devol, incluir: true, responsavel: String(l.responsavel ?? "").trim(),
    };
  });
  // Motivo sem texto: a primeira vez que o item aparece (no sistema ou na ficha) é "primeira entrega"; as seguintes, troca.
  const jaTeve = new Set(existentes.map((e) => e.item_id));
  for (const l of [...linhas].sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999") || a.k - b.k)) {
    const chave = l.item_id ?? `novo:${normNome(l.novo?.nome)}`;
    if (!motivoDoTexto(l.lida.motivo)) l.motivo = jaTeve.has(chave) ? "troca_prazo" : "primeira";
    jaTeve.add(chave);
  }
  for (const c of conferirLinhas(linhas, existentes, hoje)) if (c.duplicada) linhas[linhas.findIndex((l) => l.k === c.k)].incluir = false;
  return linhas;
}

export type Conferencia = { k: number; bloqueios: string[]; duplicada: null | "ja_lancada" | "repetida" };
/** Bloqueios que impedem gravar a linha e duplicidade contra o que já está no sistema e dentro da própria ficha. */
export function conferirLinhas(linhas: LinhaRevisao[], existentes: Existente[], hoje: string): Conferencia[] {
  const noSistema = new Set(existentes.filter((e) => !e.anulada_em).map((e) => chaveEntregaImportada(e.item_id, e.entregue_em, Number(e.quantidade))));
  const vistos = new Set<string>();
  return linhas.map((l) => {
    const b: string[] = [];
    if (!l.data) b.push("Informe a data da entrega");
    else if (!dataValida(l.data, hoje)) b.push("Data inválida ou futura");
    if (!l.item_id && !l.novo?.nome.trim()) b.push("Escolha o item do catálogo");
    if (!l.item_id && l.novo && l.novo.nome.trim().length < 2) b.push("Nome do item novo muito curto");
    if (!Number.isInteger(l.quantidade) || l.quantidade < 1 || l.quantidade > 50) b.push("Quantidade entre 1 e 50");
    if (l.devolucao && l.data && l.devolucao < l.data) b.push("Devolução antes da entrega");
    if (l.devolucao && !dataValida(l.devolucao, hoje)) b.push("Data de devolução inválida");
    let duplicada: Conferencia["duplicada"] = null;
    const item = l.item_id ?? `novo:${normNome(l.novo?.nome)}`;
    if (l.data) {
      const chave = chaveEntregaImportada(item, l.data, l.quantidade);
      if (l.item_id && noSistema.has(chave)) duplicada = "ja_lancada";
      else if (vistos.has(chave)) duplicada = "repetida";
      if (l.incluir && !duplicada) vistos.add(chave);
    }
    return { k: l.k, bloqueios: b, duplicada };
  });
}

/** Linhas que serão gravadas: marcadas, sem bloqueio e sem duplicidade. */
export function linhasParaGravar(linhas: LinhaRevisao[], existentes: Existente[], hoje: string) {
  const c = new Map(conferirLinhas(linhas, existentes, hoje).map((x) => [x.k, x]));
  return linhas.filter((l) => l.incluir && !c.get(l.k)!.bloqueios.length && !c.get(l.k)!.duplicada);
}

/** SHA-256 em hexadecimal — impressão digital do arquivo para barrar a mesma ficha anexada duas vezes. */
export async function sha256Hex(buf: ArrayBuffer) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type CampoCadastro = "nome" | "cpf" | "funcao" | "matricula" | "admissao";
export type ComparacaoCampo = { campo: CampoCadastro; ficha: string | null; cadastro: string | null; situacao: "igual" | "completar" | "diverge" | "sem_dado" };
export const CAMPO_CADASTRO_LABEL: Record<CampoCadastro, string> = { nome: "Nome", cpf: "CPF", funcao: "Função", matricula: "Matrícula", admissao: "Admissão" };
const normCampo = (campo: CampoCadastro, v: string | null | undefined) => {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (campo === "cpf") return digitos(s);
  if (campo === "matricula") return s.replace(/^0+/, "");
  if (campo === "admissao") return s.slice(0, 10);
  return normNome(s);
};
/** Confere a ficha com o cadastro, campo a campo. "completar" = cadastro vazio e a ficha traz o dado (nunca sobrescreve). */
export function compararCadastro(f: Pick<FichaLida, CampoCadastro>, c: { nome: string; cpf: string | null; funcao: string | null; matricula: string | null; admissao: string | null }): ComparacaoCampo[] {
  return (["nome", "cpf", "funcao", "matricula", "admissao"] as CampoCadastro[]).map((campo) => {
    const ficha = (f[campo] ?? null) as string | null, cadastro = (c[campo] ?? null) as string | null;
    const a = normCampo(campo, ficha), b = normCampo(campo, cadastro);
    const valida = campo === "cpf" ? a.length === 11 : campo === "admissao" ? /^\d{4}-\d{2}-\d{2}$/.test(a) : !!a;
    const situacao = !a || !valida ? "sem_dado" : !b ? "completar" : a === b ? "igual" : "diverge";
    return { campo, ficha, cadastro, situacao };
  });
}

/** O que aprender de uma ficha salva: cada texto lido → item escolhido (o último vence; texto vazio é ignorado). */
export function apelidosParaGravar(linhas: { lida: { item: string }; item_id: string | null }[]) {
  const m = new Map<string, string>();
  for (const l of linhas) { const n = normNome(l.lida.item); if (n && l.item_id) m.set(n, l.item_id); }
  return [...m].map(([texto_norm, item_id]) => ({ texto_norm, item_id }));
}
