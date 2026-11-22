// Pré-processamento da foto do cupom no servidor: abre o JPEG, procura o QR code (com recortes) e prepara partes nítidas para a IA.
import jpeg from "jpeg-js";
import { acharQr, paraCinza, partesParaLeitura, type Gray } from "./qr-cupom";

const paraJpeg = (g: Gray) => {
  const rgba = Buffer.alloc(g.w * g.h * 4);
  for (let i = 0, j = 0; i < g.px.length; i++, j += 4) { rgba[j] = rgba[j + 1] = rgba[j + 2] = g.px[i]!; rgba[j + 3] = 255; }
  return `data:image/jpeg;base64,${Buffer.from(jpeg.encode({ data: rgba, width: g.w, height: g.h }, 85).data).toString("base64")}`;
};

/** Devolve o texto do QR (quando achado) e as imagens tratadas para a IA; null se não for JPEG legível. */
export function prepararFoto(buf: Buffer): { qr: string | null; tentativa: string | null; imagens: string[] } | null {
  let im;
  try { im = jpeg.decode(buf, { maxMemoryUsageInMB: 512, formatAsRGBA: true }); } catch { return null; }
  const g = paraCinza(im.data, im.width, im.height);
  const r = acharQr(g, 2500);
  return { qr: r?.texto ?? null, tentativa: r?.tentativa ?? null, imagens: partesParaLeitura(g).map(paraJpeg) };
}
