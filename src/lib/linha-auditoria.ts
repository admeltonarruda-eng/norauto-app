/** Junta, só para leitura, os históricos que cada módulo já grava. Não cria nem altera registros. */
export type OrigemAuditoria = 'contratos' | 'permissoes' | 'chamados' | 'manutencao' | 'sgq';
export const ORIGENS: Record<OrigemAuditoria, string> = { contratos: 'Contratos', permissoes: 'Permissões', chamados: 'Chamados', manutencao: 'Solicitações de manutenção', sgq: 'SGQ (documentos)' };
export type EventoAuditoria = { id: string; origem: OrigemAuditoria; quando: string; acao: string; detalhe: string; autor: string };

type Bruto = Record<string, unknown>;
const t = (v: unknown) => (v == null ? '' : String(v));

export function normalizarEventos(fontes: Partial<Record<OrigemAuditoria, Bruto[]>>, nomeUsuario: (id: string | null) => string): EventoAuditoria[] {
  const out: EventoAuditoria[] = [];
  for (const r of fontes.contratos ?? []) out.push({ id: `c-${t(r.id)}`, origem: 'contratos', quando: t(r.created_at), acao: t(r.acao), detalhe: `${t(r.tabela)}${r.registro_id ? ` · ${t(r.registro_id).slice(0, 8)}` : ''}`, autor: t(r.user_nome) || t(r.user_email) || nomeUsuario((r.user_id as string) ?? null) });
  for (const r of fontes.permissoes ?? []) out.push({ id: `p-${t(r.id)}`, origem: 'permissoes', quando: t(r.created_at), acao: 'Permissão alterada', detalhe: `${t(r.modulo)} · ${t(r.alvo)}`, autor: nomeUsuario((r.alterado_por as string) ?? null) });
  for (const r of fontes.chamados ?? []) out.push({ id: `h-${t(r.id)}`, origem: 'chamados', quando: t(r.created_at), acao: `${t(r.de) || 'início'} → ${t(r.para)}`, detalhe: t(r.motivo) || '—', autor: nomeUsuario((r.usuario_id as string) ?? null) });
  for (const r of fontes.manutencao ?? []) out.push({ id: `m-${t(r.id)}`, origem: 'manutencao', quando: t(r.created_at), acao: t(r.acao), detalhe: [r.de_etapa && r.para_etapa ? `${t(r.de_etapa)} → ${t(r.para_etapa)}` : '', t(r.nota)].filter(Boolean).join(' · ') || '—', autor: t(r.autor) || 'Sistema' });
  for (const r of fontes.sgq ?? []) out.push({ id: `s-${t(r.id)}`, origem: 'sgq', quando: t(r.ocorrido_em), acao: t(r.evento), detalhe: r.documento_id ? `Documento ${t(r.documento_id).slice(0, 8)}` : '—', autor: nomeUsuario((r.usuario_id as string) ?? null) });
  return out.filter((e) => e.quando).sort((a, b) => b.quando.localeCompare(a.quando));
}

export function filtrarEventos(ev: EventoAuditoria[], f: { origem: string; busca: string; de: string; ate: string }) {
  const b = f.busca.trim().toLowerCase();
  return ev.filter((e) => (f.origem === 'todas' || e.origem === f.origem) && (!f.de || e.quando.slice(0, 10) >= f.de) && (!f.ate || e.quando.slice(0, 10) <= f.ate) && (!b || `${e.acao} ${e.detalhe} ${e.autor}`.toLowerCase().includes(b)));
}
