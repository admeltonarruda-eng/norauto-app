import { z } from 'zod';
export const ATALHOS_EVIDENCIA = ['/conferir', '/comparar', '/rastrear'] as const;
const extracaoSchema=z.object({valor_total:z.number().nullable().optional(),totalBm:z.number().nullable().optional(),contrato_numero:z.string().nullable().optional(),numeroContrato:z.string().nullable().optional(),competencia:z.string().nullable().optional(),mesExecucao:z.string().nullable().optional(),periodo_inicio:z.string().nullable().optional(),periodoInicio:z.string().nullable().optional(),periodo_fim:z.string().nullable().optional(),periodoFim:z.string().nullable().optional()});
/** Read both existing reader formats; no source field or stored extraction is renamed. */
export function lerExtracaoBm(valor:unknown) {
 const p=extracaoSchema.safeParse(valor);if(!p.success)return null;const x=p.data;
 return {valor:x.valor_total??x.totalBm??null,contrato:x.contrato_numero??x.numeroContrato??null,competencia:x.competencia??x.mesExecucao??null,inicio:x.periodo_inicio??x.periodoInicio??null,fim:x.periodo_fim??x.periodoFim??null};
}
export type AtalhoEvidencia = typeof ATALHOS_EVIDENCIA[number];
export type Evidencia = { id: string; criterio: string; base: string; encontrado: string; diferenca: string; fonte: string };
export function reconhecerAtalho(texto: string): AtalhoEvidencia | null {
  return ATALHOS_EVIDENCIA.find(a => a === texto.trim().toLowerCase()) ?? null;
}
export function diferencasTexto(a: { id: string; nome: string; texto: string }, b: { id: string; nome: string; texto: string }): Evidencia[] {
  if (!a.texto.trim() || !b.texto.trim()) return [{ id: 'sem-texto', criterio: 'Conteúdo indisponível', base: a.nome, encontrado: b.nome, diferenca: 'Envie arquivo pesquisável; ausência de texto não significa ausência de alterações.', fonte: `${a.nome} (${a.id}) × ${b.nome} (${b.id})` }];
  const linhas = (s: string) => s.split(/\r?\n/).map((texto, i) => ({ texto, numero: i + 1, chave: texto.trim().replace(/\s+/g, ' ') })).filter(x => x.chave);
  const la = linhas(a.texto), lb = linhas(b.texto);
  const ca = new Map<string, number>(), cb = new Map<string, number>();
  for (const l of la) ca.set(l.chave, (ca.get(l.chave) ?? 0) + 1);
  for (const l of lb) cb.set(l.chave, (cb.get(l.chave) ?? 0) + 1);
  const out: Evidencia[] = [];
  for (const [lista, restantes, origem, tipo] of [[la, new Map(cb), a, 'Removido'], [lb, new Map(ca), b, 'Adicionado']] as const) {
    for (const l of lista) {
      const n = restantes.get(l.chave) ?? 0;
      if (n > 0) { restantes.set(l.chave, n - 1); continue; }
      out.push({ id: `${tipo}-${l.numero}`, criterio: tipo, base: tipo === 'Removido' ? l.texto : '—', encontrado: tipo === 'Adicionado' ? l.texto : '—', diferenca: tipo, fonte: `${origem.nome} · linha de texto extraído ${l.numero} · versão ${origem.id}` });
    }
  }
  return out.length ? out : [{ id: 'igual', criterio: 'Conteúdo textual', base: a.nome, encontrado: b.nome, diferenca: 'Sem diferenças textuais; ordem, imagens e diagramação não são comparadas.', fonte: `${a.nome} (${a.id}) × ${b.nome} (${b.id})` }];
}
export function compararNumero(id: string, criterio: string, base: number | null, encontrado: number | null, fonte: string, moeda = false): Evidencia {
  const fmt = (v: number | null) => v == null ? '—' : moeda ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 3 }) : v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return { id, criterio, base: fmt(base), encontrado: fmt(encontrado), diferenca: base == null || encontrado == null ? 'Sem base para comparar' : fmt(encontrado - base), fonte };
}