// Regras de abastecimento (browser-safe): conciliação diária do posto interno, médias km/l e medição de postos externos.

export const TOLERANCIA_TANQUE = 0.005; // 0,5% do volume movimentado (evaporação/temperatura)
export const TOLERANCIA_MEDICAO = 0.01; // 1% de diferença aceitável na medição do fornecedor

export type Turno = {
  estoque_abertura: number; entradas_litros: number; estoque_fechamento: number | null;
  encerrante_abertura: number | null; encerrante_fechamento: number | null;
};

/** Conciliação do turno: estoque teórico = abertura + entradas − saídas lançadas. */
export function conciliarTurno(t: Turno, litrosLancados: number) {
  const teorico = t.estoque_abertura + t.entradas_litros - litrosLancados;
  const encerrante = t.encerrante_abertura != null && t.encerrante_fechamento != null ? t.encerrante_fechamento - t.encerrante_abertura : null;
  const diferenca = t.estoque_fechamento == null ? null : t.estoque_fechamento - teorico;
  const base = Math.max(litrosLancados, t.entradas_litros, 1);
  const difEncerrante = encerrante == null ? null : encerrante - litrosLancados;
  const ok = diferenca == null ? null : Math.abs(diferenca) <= base * TOLERANCIA_TANQUE && (difEncerrante == null || Math.abs(difEncerrante) <= base * TOLERANCIA_TANQUE);
  return { teorico, diferenca, encerrante, difEncerrante, ok };
}

export type Abast = { veiculo_id: string | null; placa: string; data: string; litros: number; valor_total: number; km: number | null };

/** Média km/l por veículo: km entre o primeiro e o último abastecimento / litros após o primeiro. */
export function mediasPorVeiculo(lista: Abast[]) {
  const por = new Map<string, Abast[]>();
  for (const a of lista) por.set(a.placa, [...(por.get(a.placa) ?? []), a]);
  const out: { placa: string; veiculo_id: string | null; litros: number; valor: number; km: number | null; kml: number | null; precoMedio: number; custoKm: number | null }[] = [];
  for (const [placa, arr] of por) {
    const ord = [...arr].sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
    const litros = ord.reduce((s, a) => s + Number(a.litros), 0);
    const valor = ord.reduce((s, a) => s + Number(a.valor_total), 0);
    const comKm = ord.filter((a) => a.km != null);
    let km: number | null = null, kml: number | null = null;
    if (comKm.length >= 2) {
      km = (comKm[comKm.length - 1].km as number) - (comKm[0].km as number);
      const litrosDepois = comKm.slice(1).reduce((s, a) => s + Number(a.litros), 0);
      kml = km > 0 && litrosDepois > 0 ? km / litrosDepois : null;
    }
    out.push({ placa, veiculo_id: ord[0].veiculo_id, litros, valor, km, kml, precoMedio: litros ? valor / litros : 0, custoKm: km && km > 0 ? valor / km : null });
  }
  return out.sort((a, b) => b.valor - a.valor);
}

/** Veículos com consumo pior que a média do mesmo modelo menos a tolerância (ex.: 15%). */
export function consumoForaDaMedia(medias: { placa: string; kml: number | null; modelo: string }[], tolerancia = 0.15) {
  const porModelo = new Map<string, number[]>();
  for (const m of medias) if (m.kml) porModelo.set(m.modelo, [...(porModelo.get(m.modelo) ?? []), m.kml]);
  return medias.filter((m) => {
    const l = porModelo.get(m.modelo) ?? [];
    if (!m.kml || l.length < 2) return false;
    const media = l.reduce((s, x) => s + x, 0) / l.length;
    return m.kml < media * (1 - tolerancia);
  });
}

/** Situação da medição mensal do posto externo comparando sistema × fornecedor. */
export function compararMedicao(sistema: { litros: number; valor: number }, fornecedor: { litros: number | null; valor: number | null }) {
  if (fornecedor.valor == null) return { status: "pendente" as const, difValor: null, difLitros: null };
  const difValor = fornecedor.valor - sistema.valor;
  const difLitros = fornecedor.litros == null ? null : fornecedor.litros - sistema.litros;
  const ok = Math.abs(difValor) <= Math.max(sistema.valor, 1) * TOLERANCIA_MEDICAO;
  return { status: ok ? ("confere" as const) : ("divergente" as const), difValor, difLitros };
}

export type LinhaFatura = { data: string | null; placa: string | null; litros: number | null; valor: number | null; km: number | null; motorista: string | null };
export const normPlaca = (p: string | null | undefined) => (p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Classifica cada linha da fatura do posto: pronta para lançar, placa fora da frota, já lançada (mesma placa+data+litros) ou incompleta. */
export function prepararImportacaoFatura(
  linhas: LinhaFatura[],
  veiculos: { id: string; placa: string }[],
  existentes: { placa: string; data: string; litros: number }[],
) {
  const porPlaca = new Map(veiculos.map((v) => [normPlaca(v.placa), v]));
  const chave = (p: string, d: string, l: number) => `${normPlaca(p)}|${d}|${Number(l).toFixed(2)}`;
  const ja = new Set(existentes.map((e) => chave(e.placa, e.data, e.litros)));
  return linhas.map((l) => {
    const v = porPlaca.get(normPlaca(l.placa));
    let situacao: "ok" | "incompleta" | "sem_veiculo" | "duplicada" = "ok";
    if (!l.data || !/^\d{4}-\d{2}-\d{2}$/.test(l.data) || !(Number(l.litros) > 0)) situacao = "incompleta";
    else if (!v) situacao = "sem_veiculo";
    else if (ja.has(chave(l.placa!, l.data, l.litros!))) situacao = "duplicada";
    else ja.add(chave(l.placa!, l.data, l.litros!));
    return { ...l, veiculo_id: v?.id ?? null, placaFrota: v?.placa ?? null, situacao };
  });
}
