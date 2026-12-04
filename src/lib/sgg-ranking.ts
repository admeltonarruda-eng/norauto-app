/** Ranking recebido do cliente: não calcula nota ou posição. */
export type ItemRanking = { id: string; categoria: string; descricao: string; referencia: string; resultado: string; nota: string; observacao: string };
export type DadosRanking = { titulo: string; periodo: string; data: string; nota: string; escala: string; posicao: string; participantes: string; classificacao: string; observacoes: string; fonte: string; itens: ItemRanking[]; modelo_origem?: string };
export const novoItemRanking = (): ItemRanking => ({ id: crypto.randomUUID(), categoria: "Geral", descricao: "", referencia: "", resultado: "", nota: "", observacao: "" });
export const novoRanking = (): DadosRanking => ({ titulo: "", periodo: "", data: "", nota: "", escala: "", posicao: "", participantes: "", classificacao: "", observacoes: "", fonte: "", itens: [] });
export function validarRanking(d: DadosRanking, finalizar = false): string[] {
  const erros: string[] = [];
  if (!d.titulo.trim()) erros.push("Informe o título.");
  if (d.itens.length > 500) erros.push("Use no máximo 500 itens por avaliação.");
  if (d.itens.some(i => !i.descricao.trim())) erros.push("Preencha a descrição de todos os itens.");
  if (new Set(d.itens.map(i => i.id)).size !== d.itens.length) erros.push("Itens com identificadores repetidos.");
  for (const [nome, v] of [["Posição", d.posicao], ["Participantes", d.participantes]]) if (v && (!/^\d+$/.test(v) || Number(v) < 1 || !Number.isSafeInteger(Number(v)) || Number(v) > 999999999)) erros.push(`${nome}: informe inteiro positivo ou deixe vazio.`);
  if (d.posicao && d.participantes && Number(d.posicao) > Number(d.participantes)) erros.push("A posição não pode superar o total de participantes.");
  if (d.nota.trim() && !d.escala.trim()) erros.push("Informe a escala/unidade da nota recebida.");
  if (d.data) {
    const data = new Date(`${d.data}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data) || !Number.isFinite(data.getTime()) || data.toISOString().slice(0, 10) !== d.data) erros.push("Informe uma data válida.");
  }
  if (finalizar && (!d.periodo.trim() || !d.data || !d.fonte.trim())) erros.push("Para finalizar, informe período, data e fonte da avaliação.");
  return erros;
}
/** Copia configuração; nunca transfere resultados/evidências de outro cliente. */
export function itensDeModelo(itens: ItemRanking[]): ItemRanking[] {
  return itens.map(i => ({ ...i, id: crypto.randomUUID(), resultado: "", nota: "", observacao: "" }));
}
export function resumoExecucoes(status: string[]) {
  return { totalVisivel: status.length, concluidasVisiveis: status.filter(s => s === "concluida").length, rotulo: "Execuções no escopo visível" };
}
