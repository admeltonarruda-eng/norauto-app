// Vistoria de entrega/retorno: fotos obrigatórias, comparação e avarias novas. Browser-safe.
export const POSICOES = [
  { id: "frente", rotulo: "Frente" }, { id: "traseira", rotulo: "Traseira" },
  { id: "lateral_esq", rotulo: "Lateral esquerda" }, { id: "lateral_dir", rotulo: "Lateral direita" },
  { id: "painel", rotulo: "Painel / hodômetro" }, { id: "interior", rotulo: "Interior" },
] as const;
export type Posicao = (typeof POSICOES)[number]["id"];
export type Avaria = { local: string; descricao: string };

export const fotosFaltando = (fotos: Partial<Record<string, string>>) => POSICOES.filter((p) => !fotos[p.id]).map((p) => p.rotulo);

/** O que impede gravar: fotos obrigatórias, km e nome de quem aceita. */
export function pendenciasVistoria(v: { fotos: Partial<Record<string, string>>; km: number | null; aceiteNome: string; aceito: boolean }) {
  const out = fotosFaltando(v.fotos).map((r) => `Foto: ${r}`);
  if (v.km == null || !(v.km > 0)) out.push("Km");
  if (!v.aceiteNome.trim()) out.push("Nome do cliente/responsável");
  if (!v.aceito) out.push("Aceite do cliente");
  return out;
}

const chave = (a: Avaria) => `${a.local.trim().toLowerCase()}|${a.descricao.trim().toLowerCase().replace(/\s+/g, " ")}`;
/** Avarias no retorno que não estavam na entrega (mesmo local + descrição = já existia). */
export function avariasNovas(entrega: Avaria[], retorno: Avaria[]): Avaria[] {
  const ja = new Set(entrega.map(chave));
  return retorno.filter((a) => !ja.has(chave(a)));
}

/** Retorno é comparado com a última entrega anterior do mesmo veículo. */
export function entregaDoRetorno<T extends { tipo: string; realizada_em: string }>(lista: T[], retorno: T): T | null {
  return lista.filter((v) => v.tipo === "entrega" && v.realizada_em < retorno.realizada_em).sort((a, b) => (a.realizada_em < b.realizada_em ? 1 : -1))[0] ?? null;
}

export type LinhaHistoricoAvaria = { vistoriaId: string; tipo: string; realizada_em: string; km: number | null; contract_id: string | null; avaria: Avaria; posicao: string | null; foto: string | null; primeiraVez: boolean; primeiraEm: string };
/** Histórico do veículo: cada avaria de cada vistoria (mais nova primeiro), com a foto da posição e a data em que apareceu pela primeira vez. */
export function historicoAvarias<T extends { id: string; tipo: string; realizada_em: string; km: number | null; contract_id: string | null; fotos: Record<string, string>; avarias: Avaria[] }>(vistorias: T[]): LinhaHistoricoAvaria[] {
  const ordem = [...vistorias].sort((a, b) => (a.realizada_em < b.realizada_em ? -1 : 1));
  const primeira = new Map<string, string>();
  const out: LinhaHistoricoAvaria[] = [];
  for (const v of ordem) for (const a of v.avarias ?? []) {
    const k = chave(a);
    const ja = primeira.get(k);
    if (!ja) primeira.set(k, v.realizada_em);
    const pos = POSICOES.find((p) => p.rotulo.toLowerCase() === a.local.trim().toLowerCase())?.id ?? null;
    out.push({ vistoriaId: v.id, tipo: v.tipo, realizada_em: v.realizada_em, km: v.km, contract_id: v.contract_id, avaria: a, posicao: pos, foto: pos ? v.fotos[pos] ?? null : null, primeiraVez: !ja, primeiraEm: ja ?? v.realizada_em });
  }
  return out.reverse();
}

/** Entrega × retorno: novas (só no retorno), já existiam (nas duas) e não constam no retorno (só na entrega). */
export function compararAvarias(entrega: Avaria[], retorno: Avaria[]) {
  const e = new Set(entrega.map(chave)), r = new Set(retorno.map(chave));
  return {
    novas: retorno.filter((a) => !e.has(chave(a))),
    existentes: retorno.filter((a) => e.has(chave(a))),
    naoConstam: entrega.filter((a) => !r.has(chave(a))),
  };
}
