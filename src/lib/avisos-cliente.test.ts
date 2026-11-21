import { describe, it, expect } from "vitest";
import { avisosCliente } from "./avisos-cliente";
const agora = Date.parse("2026-11-21T12:00:00Z"), dias = (n: number) => new Date(agora - n * 86_400_000).toISOString();
const os = { numero: 12, manut_veiculos: { placa: "ABC1D23" } };
describe("avisosCliente", () => {
  it("cópia aparece até ser atendida, sem limite de dias", () => {
    const r = avisosCliente({ copias: [{ id: "1", created_at: dias(20), atendido_em: null, email: "a@b.com", manut_os: os }, { id: "2", created_at: dias(1), atendido_em: dias(0), email: null, manut_os: os }], avaliacoes: [], autorizacoes: [] }, agora);
    expect(r.map((x) => x.id)).toEqual(["copia-1"]);
  });
  it("avaliações e decisões dos últimos 7 dias", () => {
    const r = avisosCliente({ copias: [], avaliacoes: [{ id: "a", created_at: dias(7), nota: 4, comentario: null, manut_os: os }, { id: "b", created_at: dias(8), nota: 1, comentario: null, manut_os: os }],
      autorizacoes: [{ id: "x", created_at: dias(2), decisao: "recusada", motivo: "caro", email: "t@c.com", manut_os: os }] }, agora);
    expect(r.map((x) => x.id)).toEqual(["aut-x", "aval-a"]);
    expect(r[0]?.sub).toBe("Recusada pelo cliente (t@c.com): caro");
    expect(r[0]?.title).toBe("O.S. 12 · ABC1D23");
  });
});
