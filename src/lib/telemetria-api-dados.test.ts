import { expect, it } from "vitest";
import { lerJsonPowerFleet, chaveEventoPowerFleet, podeImportarEvento, vinculoVeiculo } from "./telemetria-api-dados";
import { indicadoresTelemetria } from "./telemetria-indicadores";
it("preserva IDs int64 exatos sem criar identidades arredondadas", () => {
  expect(lerJsonPowerFleet('{"EventId":3093246911444942849}')).toEqual({ EventId: "3093246911444942849" });
});
it("não importa de novo evento existente, inclusive concluído", () => {
  const key = chaveEventoPowerFleet("3093246911444942849");
  expect(podeImportarEvento(key,new Set([key]))).toBe(false);
  expect(podeImportarEvento(key,new Set())).toBe(true);
});
it("não escolhe vínculo ambíguo ou sem filial", () => {
  const v={id:"1",placa:"ABC1D23",filial_id:"filial"};
  expect(vinculoVeiculo("ABC-1D23",[v])?.id).toBe("1");
  expect(vinculoVeiculo("ABC1D23",[v,{...v,id:"2"}])).toBeNull();
});
it("sem dados não inventa taxa de resolução nem tempo médio",()=> {
  const r=indicadoresTelemetria([],[],0);
  expect(r.taxaResolucao).toBeNull(); expect(r.tempoMedioHoras).toBeNull();
});
it("concluídas saem da fila e improcedentes não contam na taxa",()=> {
  const base={id:"1",placa:"ABC1D23",motorista:"Motorista",filial_id:"f",alerta_id:"a",origem:"api",ocorrido_em:"2026-11-01T00:00:00Z",created_at:"2026-11-01T00:00:00Z",reincidencia:1,prazo_em:null};
  const r=indicadoresTelemetria([{...base,status:"concluida"},{...base,id:"2",status:"improcedente"}], [{ocorrencia_id:"1",status_apos:"concluida",created_at:"2026-11-01T02:00:00Z"}],0,Date.parse("2026-11-02"));
  expect(r.taxaResolucao).toBe(100);expect(r.tempoMedioHoras).toBe(2);expect(r.pendentes).toBe(0);
});