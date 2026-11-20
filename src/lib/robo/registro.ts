/** Monta o registro de funcionalidades a partir das telas do roteador (só adiciona as novas). */
export type TipoFeature = "crud" | "fluxo" | "relatorio" | "integracao" | "dashboard";
export type FeatureNova = { chave: string; nome: string; modulo: string; rota: string; tipo: TipoFeature; criticidade: number; ativo: boolean };

export function inferirTipo(rota: string): TipoFeature {
  const r = rota.toLowerCase();
  if (/relatorio|extrato|export|bm-entregues|auditoria/.test(r)) return "relatorio";
  if (/dashboard|painel|executivo|receita|por-filial|kpi|^\/$/.test(r)) return "dashboard";
  if (/importar|import|sharepoint|automacoes|integra|sincron/.test(r)) return "integracao";
  if (/qr|aprova|fluxo|conferencia|assinar|fechamento|kanban|motorista|definir-senha/.test(r)) return "fluxo";
  return "crud";
}
const humano = (s: string) => s.replace(/[-_]/g, " ").replace(/\$/g, "").replace(/^./, (c) => c.toUpperCase());

/** `rotas` = fullPath das telas; `nomes` = rótulos do menu por rota. */
export function featuresDasRotas(rotas: string[], nomes: Record<string, string> = {}): FeatureNova[] {
  const vistos = new Set<string>();
  const out: FeatureNova[] = [];
  for (const bruta of rotas) {
    const rota = bruta.length > 1 ? bruta.replace(/\/$/, "") : bruta;
    if (!rota || rota.startsWith("/api") || vistos.has(rota)) continue;
    vistos.add(rota);
    const partes = rota.split("/").filter(Boolean);
    const modulo = partes[0] ?? "inicio";
    out.push({ chave: rota, rota, modulo, nome: nomes[rota] ?? (partes.length ? partes.map(humano).join(" · ") : "Início"), tipo: inferirTipo(rota), criticidade: 3, ativo: true });
  }
  return out;
}
