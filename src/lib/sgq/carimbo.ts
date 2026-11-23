/** Revisões carimbadas: a versão 001 é a base; as seguintes são cópias dela com cabeçalho atualizado. Regras puras, sem leitura/escrita de PDF. */
export type ItemTexto = { str: string; x: number; y: number; w: number; h: number };
export type Campo = { tipo: 'revisao' | 'data'; item: ItemTexto; texto: string };

/** Próxima revisão (3 dígitos) a partir das revisões já recebidas. */
export function proximaRevisao(revisoes: string[]): string {
  const n = Math.max(0, ...revisoes.map((r) => Number(r.match(/\d+/)?.[0] ?? 0)));
  return String(n + 1).padStart(3, '0');
}

/** Campos do cabeçalho (topo da página) a carimbar: "Rev. Atual: NN" e o valor após "Última Revisão:". */
export function camposCabecalho(itens: ItemTexto[], alturaPagina: number, revisao: string, data: string): Campo[] {
  const topo = itens.filter((i) => i.y > alturaPagina * 0.82 && i.str.trim());
  const out: Campo[] = [];
  for (let k = 0; k < topo.length; k++) {
    const i = topo[k]!;
    const rev = i.str.match(/^(\s*Rev\.?\s*Atual\s*:?\s*)\S*\s*$/i);
    if (rev) out.push({ tipo: 'revisao', item: i, texto: `${rev[1]!.trimEnd()} ${revisao}` });
    if (/^\s*[ÚU]ltima\s+Revis[ãa]o\s*:?\s*$/i.test(i.str)) {
      const v = topo.slice(k + 1, k + 4).find((x) => /dd\/mm\/aaaa|\d{2}\/\d{2}\/\d{4}/i.test(x.str));
      if (v) out.push({ tipo: 'data', item: v, texto: data });
    }
  }
  return out;
}

/** Selo usado nas páginas sem cabeçalho de controle. */
export const seloRevisao = (revisao: string, data: string) => `Rev. ${revisao} - Última revisão: ${data}`;
