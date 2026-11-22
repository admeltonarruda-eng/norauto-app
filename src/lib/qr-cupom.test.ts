import { describe, it, expect } from "vitest";
import { nitidez, NITIDEZ_MINIMA, avisosFotoCupom, type Gray } from "./qr-cupom";
const img = (f: (x: number, y: number) => number, w = 400, h = 400): Gray => { const px = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = f(x, y); return { w, h, px }; };
describe("checagem da foto do cupom", () => {
  it("texto nítido (bordas fortes) passa da nitidez mínima", () => {
    expect(nitidez(img((x, y) => ((x >> 2) + (y >> 3)) % 2 ? 255 : 0))).toBeGreaterThan(NITIDEZ_MINIMA);
  });
  it("foto lisa/borrada fica abaixo e avisa desfocada e sem QR", () => {
    const r = avisosFotoCupom(img((x) => 100 + x / 8), 200);
    expect(r.avisos).toEqual(["desfocada", "sem_qr"]);
  });
});
