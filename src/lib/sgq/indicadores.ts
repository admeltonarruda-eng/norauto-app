// Indicadores do SGQ (browser-safe): situação da lista mestre, fluxo de aprovação e autonomia do envio.
import type { Decisao, Documento, Versao } from './modelo';

const dias = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
export const AUTOMATICO = /lançado direto sem pendências/i;

export function indicadoresSgq(documentos: readonly Documento[], versoes: readonly Versao[], decisoes: readonly Decisao[], aprendizados = 0, hoje = new Date().toISOString()) {
  const decPorVersao = new Map<string, Decisao[]>();
  for (const d of decisoes) decPorVersao.set(d.versao_id, [...(decPorVersao.get(d.versao_id) ?? []), d]);
  const ultimaVersao = new Map<string, Versao>();
  for (const v of versoes) { const u = ultimaVersao.get(v.documento_id); if (!u || v.numero > u.numero) ultimaVersao.set(v.documento_id, v); }
  const aprovadoAlguma = new Set(versoes.filter((v) => decPorVersao.get(v.id)?.some((d) => d.decisao === 'aprovado')).map((v) => v.documento_id));
  const semDecisao = versoes.filter((v) => !decPorVersao.get(v.id)?.length);
  const tempos = versoes.flatMap((v) => { const d = (decPorVersao.get(v.id) ?? []).sort((a, b) => a.decidido_em.localeCompare(b.decidido_em))[0]; return d ? [dias(v.enviado_em, d.decidido_em)] : []; });
  const automaticas = versoes.filter((v) => AUTOMATICO.test(v.observacao ?? '')).length;
  const porMes = new Map<string, { recebidas: number; automaticas: number }>();
  for (const v of versoes) { const m = v.enviado_em.slice(0, 7), x = porMes.get(m) ?? { recebidas: 0, automaticas: 0 }; x.recebidas++; if (AUTOMATICO.test(v.observacao ?? '')) x.automaticas++; porMes.set(m, x); }
  return {
    documentos: documentos.length,
    semArquivo: documentos.filter((d) => !ultimaVersao.has(d.id)).length,
    comAprovacao: documentos.filter((d) => aprovadoAlguma.has(d.id)).length,
    pctVigentes: documentos.length ? aprovadoAlguma.size / documentos.length : null,
    aguardandoDecisao: semDecisao.length,
    aguardandoMais7Dias: semDecisao.filter((v) => dias(v.enviado_em, hoje) > 7).length,
    diasMedioAteDecisao: tempos.length ? tempos.reduce((s, x) => s + x, 0) / tempos.length : null,
    pctAutomatico: versoes.length ? automaticas / versoes.length : null,
    aprendizados,
    meses: [...porMes].sort((a, b) => a[0].localeCompare(b[0])).slice(-12).map(([mes, x]) => ({ mes, ...x })),
  };
}
