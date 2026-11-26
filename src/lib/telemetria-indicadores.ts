export type OcorrenciaIndicador = { id: string; status: string; placa: string; motorista: string; filial_id: string; alerta_id: string; origem: string; ocorrido_em: string; created_at: string; reincidencia: number | null; prazo_em: string | null };
export function indicadoresTelemetria(rows: OcorrenciaIndicador[], tratativas: { ocorrencia_id: string; status_apos: string; created_at: string }[], desde: number, ate = Date.now()) {
  const periodo = rows.filter((o) => Date.parse(o.ocorrido_em) >= desde && Date.parse(o.ocorrido_em) <= ate);
  const validas = periodo.filter((o) => o.status !== "improcedente");
  const pendentes = periodo.filter((o) => ["aberta", "em_tratativa"].includes(o.status));
  const concluidas = validas.filter((o) => o.status === "concluida");
  const horas = concluidas.flatMap((o) => {
    const fim = tratativas.filter((t) => t.ocorrencia_id === o.id && t.status_apos === "concluida").map((t) => Date.parse(t.created_at)).sort((a,b) => a-b)[0];
    return fim === undefined ? [] : [Math.max(0, (fim - Date.parse(o.created_at)) / 36e5)];
  });
  return { periodo, validas, pendentes: pendentes.length, vencidas: pendentes.filter((o) => o.prazo_em && Date.parse(o.prazo_em) < ate).length,
    concluidas: concluidas.length, improcedentes: periodo.length-validas.length,
    taxaResolucao: validas.length ? 100 * concluidas.length / validas.length : null,
    tempoMedioHoras: horas.length ? horas.reduce((a,b) => a+b,0)/horas.length : null,
    reincidentes: new Set(validas.filter((o) => (o.reincidencia ?? 0)>1).map((o) => o.motorista)).size,
    veiculos: new Set(validas.map((o)=>o.placa)).size, api: periodo.filter((o)=>o.origem === "api").length };
}