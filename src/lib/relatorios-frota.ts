// Regras dos relatórios executivos da frota (browser-safe).
// A situação comercial vem da base de frota importada (campo "Situação:" nas observações).
// Veículo LOCADO (ou com contrato) está alocado no cliente, mesmo que o contrato ainda não esteja vinculado.

export type VeiculoRel = {
  id: string; placa: string; modelo: string | null; tipo: string | null;
  contract_id: string | null; filial_id: string | null; km_atual: number; ativo: boolean; observacoes: string | null;
  km_atualizado_em?: string | null;
};

export function campoObs(obs: string | null, campo: string): string | null {
  if (!obs) return null;
  const m = obs.match(new RegExp(`${campo}: ([^;]+)`));
  return m ? m[1].trim() : null;
}

export const situacaoDe = (v: VeiculoRel) => campoObs(v.observacoes, "Situação") ?? (v.contract_id ? "LOCADO" : "SEM SITUAÇÃO");
export const clienteDe = (v: VeiculoRel) => campoObs(v.observacoes, "Cliente");

export type Classe = "alocado" | "ocioso" | "uso_interno" | "venda" | "outros" | "baixado";
export const CLASSE_LABEL: Record<Classe, string> = {
  alocado: "Alocado em cliente", ocioso: "Reserva / disponível", uso_interno: "Uso interno",
  venda: "Para venda", outros: "Outras situações", baixado: "Vendido / baixado",
};

export function classeDe(v: VeiculoRel): Classe {
  if (!v.ativo) return "baixado";
  if (v.contract_id) return "alocado";
  const s = situacaoDe(v).toUpperCase();
  if (s === "LOCADO") return "alocado";
  if (s === "RESERVA" || s === "DISPONÍVEL") return "ocioso";
  if (s === "USO INTERNO") return "uso_interno";
  if (s.includes("VENDA")) return "venda";
  return "outros";
}

export const ehReservaDisponivel = (v: VeiculoRel) => classeDe(v) === "ocioso";
/** Alocado no cliente (locado) mas ainda sem contrato vinculado no sistema. */
export const ehAlocadoSemVinculo = (v: VeiculoRel) => v.ativo && !v.contract_id && classeDe(v) === "alocado";
/** @deprecated use ehAlocadoSemVinculo; mantido para telas antigas. */
export const ehSemContrato = ehAlocadoSemVinculo;

export const KM_RENOVACAO = 150_000;
export const DIAS_HODOMETRO = 60;

export type Sugestao = { id: string; nivel: "alta" | "media" | "baixa"; titulo: string; detalhe: string; qtd: number };

/** Análise automática da frota: pendências e oportunidades de redução de custo. */
export function sugestoesFrota(
  veiculos: VeiculoRel[], hoje: string,
  demanda: { contract_id: string; nome: string; quantidade: number }[] = [],
): Sugestao[] {
  const ativos = veiculos.filter((v) => v.ativo);
  const out: Sugestao[] = [];
  const semVinculo = ativos.filter(ehAlocadoSemVinculo);
  if (semVinculo.length) out.push({ id: "vincular", nivel: "alta", qtd: semVinculo.length,
    titulo: "Veículos locados sem contrato vinculado",
    detalhe: "Estão no cliente, mas não entram na medição, no faturamento nem no custo do contrato. Vincule-os na aba \"Contrato a vincular\"." });

  const ociosos = ativos.filter(ehReservaDisponivel);
  const faltas = demanda.map((d) => ({ ...d, alocados: ativos.filter((v) => v.contract_id === d.contract_id).length }))
    .filter((d) => d.quantidade > d.alocados);
  const falta = faltas.reduce((s, d) => s + d.quantidade - d.alocados, 0);
  if (ociosos.length) out.push({ id: "ociosos", nivel: falta ? "alta" : "media", qtd: ociosos.length,
    titulo: "Veículos parados (reserva / disponível)",
    detalhe: falta
      ? `Contratos com frota abaixo do previsto (${faltas.map((d) => `${d.nome}: faltam ${d.quantidade - d.alocados}`).join("; ")}). Realoque os parados antes de comprar ou alugar.`
      : "Veículo parado gera custo de depreciação, seguro e IPVA sem receita. Avalie realocar entre filiais ou ofertar a novos clientes." });

  const venda = ativos.filter((v) => classeDe(v) === "venda");
  if (venda.length) out.push({ id: "venda", nivel: "media", qtd: venda.length,
    titulo: "Veículos aguardando venda",
    detalhe: "Cada mês parado reduz o valor de revenda e mantém custos fixos. Priorize a desmobilização." });

  const kmAlto = ativos.filter((v) => v.km_atual >= KM_RENOVACAO);
  if (kmAlto.length) out.push({ id: "km", nivel: "media", qtd: kmAlto.length,
    titulo: `Veículos acima de ${KM_RENOVACAO.toLocaleString("pt-BR")} km`,
    detalhe: "Manutenção corretiva tende a subir. Avalie renovação ou troca por veículos parados de menor km." });

  const limite = new Date(new Date(hoje + "T12:00").getTime() - DIAS_HODOMETRO * 864e5).toISOString().slice(0, 10);
  const hodo = ativos.filter((v) => classeDe(v) === "alocado" && (!v.km_atualizado_em || v.km_atualizado_em < limite));
  if (hodo.length) out.push({ id: "hodometro", nivel: "baixa", qtd: hodo.length,
    titulo: `Hodômetro sem atualização há mais de ${DIAS_HODOMETRO} dias`,
    detalhe: "Os alertas de manutenção por km ficam imprecisos. Atualize o km para evitar quebra e manutenção corretiva." });

  const ordem = { alta: 0, media: 1, baixa: 2 };
  return out.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || b.qtd - a.qtd);
}

export function agrupar<T>(itens: T[], chave: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const i of itens) {
    const k = chave(i);
    m.set(k, [...(m.get(k) ?? []), i]);
  }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

export function paraCsv(linhas: (string | number | null)[][]): string {
  // Texto que começa com = + - @ (ou tab/CR) ganha um apóstrofo para não virar fórmula; números ficam como estão
  const cel = (c: string | number | null) => {
    const t = String(c ?? "");
    return typeof c === "string" && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  };
  return linhas.map((l) => l.map((c) => `"${cel(c).replace(/"/g, '""')}"`).join(";")).join("\n");
}
