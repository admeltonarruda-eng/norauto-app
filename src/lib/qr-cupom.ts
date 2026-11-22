// Recorte e pré-processamento da foto do cupom para achar o QR code da NFC-e (JS puro: roda no servidor e no navegador).
// Tenta: imagem inteira em vários tamanhos → contraste automático → recortes sobrepostos (o QR costuma ficar no rodapé) → binarização.
import jsQR from "jsqr";

export type Gray = { w: number; h: number; px: Uint8Array };

export function paraCinza(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Gray {
  const px = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < px.length; i++, j += 4) px[i] = (rgba[j]! * 77 + rgba[j + 1]! * 150 + rgba[j + 2]! * 29) >> 8;
  return { w, h, px };
}

export function reduzir(g: Gray, lado: number): Gray {
  const s = Math.min(1, lado / Math.max(g.w, g.h));
  if (s === 1) return g;
  const w = Math.max(1, Math.round(g.w * s)), h = Math.max(1, Math.round(g.h * s)), px = new Uint8Array(w * h), f = 1 / s;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // média da caixa (suaviza ruído ao reduzir)
    const x0 = Math.floor(x * f), y0 = Math.floor(y * f), x1 = Math.min(g.w, Math.floor((x + 1) * f)), y1 = Math.min(g.h, Math.floor((y + 1) * f));
    let soma = 0, n = 0;
    for (let yy = y0; yy < y1; yy += 2) for (let xx = x0; xx < x1; xx += 2) { soma += g.px[yy * g.w + xx]!; n++; }
    px[y * w + x] = n ? soma / n : g.px[y0 * g.w + x0]!;
  }
  return { w, h, px };
}

export function recortar(g: Gray, x: number, y: number, w: number, h: number): Gray {
  const px = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) px.set(g.px.subarray((y + r) * g.w + x, (y + r) * g.w + x + w), r * w);
  return { w, h, px };
}

export function contraste(g: Gray): Gray {
  const hist = new Uint32Array(256); for (const v of g.px) hist[v]!++;
  const corte = g.px.length * 0.02; let lo = 0, hi = 255, a = 0;
  while (lo < 255 && (a += hist[lo]!) < corte) lo++;
  a = 0; while (hi > 0 && (a += hist[hi]!) < corte) hi--;
  if (hi <= lo) return g;
  const px = new Uint8Array(g.px.length), k = 255 / (hi - lo);
  for (let i = 0; i < px.length; i++) px[i] = Math.max(0, Math.min(255, (g.px[i]! - lo) * k));
  return { ...g, px };
}

function ler(g: Gray): string | null {
  const rgba = new Uint8ClampedArray(g.w * g.h * 4);
  for (let i = 0, j = 0; i < g.px.length; i++, j += 4) { rgba[j] = rgba[j + 1] = rgba[j + 2] = g.px[i]!; rgba[j + 3] = 255; }
  return jsQR(rgba, g.w, g.h, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/** Procura o QR code na foto, do mais barato para o mais caro. Devolve o texto e qual tentativa achou. */
export function acharQr(g: Gray, limiteMs = 6000): { texto: string; tentativa: string } | null {
  const fim = Date.now() + limiteMs;
  for (const lado of [1000, 800, 600]) {
    const b = reduzir(g, lado);
    for (const [nome, v] of [["inteira", b], ["contraste", contraste(b)]] as const) { const t = ler(v); if (t) return { texto: t, tentativa: `${nome} ${lado}px` }; }
  }
  // recortes sobrepostos em grade sobre a foto original (sem perder nitidez), começando pelo rodapé; cada recorte vai a ~300–400 px,
  // tamanho em que o leitor acha o QR com mais facilidade
  for (const fw of [0.5, 0.35, 0.25]) {
    const tw = Math.round(Math.min(g.w, g.h) * fw), passo = Math.round(tw / 4);
    for (let y = g.h - tw; y > -passo; y -= passo) for (let x = 0; x < g.w; x += passo) {
      if (Date.now() > fim) return null;
      const xx = Math.min(x, g.w - tw), yy = Math.max(0, y), c = reduzir(recortar(g, xx, yy, tw, tw), 400);
      const t = ler(c) ?? ler(contraste(c)) ?? ler(reduzir(c, 300));
      if (t) return { texto: t, tentativa: `recorte ${Math.round(fw * 100)}% em ${xx},${yy}` };
    }
  }
  return null;
}

/** Partes da foto para a IA ler com mais nitidez: foto inteira + metade de cima + metade de baixo (com sobreposição), em cinza com contraste. */
export function partesParaLeitura(g: Gray, lado = 1600): Gray[] {
  const h2 = Math.round(g.h * 0.6), w2 = Math.round(g.w * 0.6);
  const vertical = g.h >= g.w;
  const a = vertical ? recortar(g, 0, 0, g.w, h2) : recortar(g, 0, 0, w2, g.h);
  const b = vertical ? recortar(g, 0, g.h - h2, g.w, h2) : recortar(g, g.w - w2, 0, w2, g.h);
  return [reduzir(g, lado), reduzir(a, lado), reduzir(b, lado)].map(contraste);
}

/** Nitidez = variância do laplaciano na imagem reduzida (foto tremida/desfocada dá valor baixo). */
export function nitidez(g: Gray): number {
  const b = reduzir(g, 1000); let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
    const i = y * b.w + x, l = 4 * b.px[i]! - b.px[i - 1]! - b.px[i + 1]! - b.px[i - b.w]! - b.px[i + b.w]!;
    s += l; s2 += l * l; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

export const NITIDEZ_MINIMA = 80;
export type AvisoFoto = "desfocada" | "sem_qr";
/** Avisos para o motorista na hora do envio: desfocada (nitidez baixa) ou QR code não encontrado/ilegível (cortado, longe ou borrado). */
export function avisosFotoCupom(g: Gray, limiteMs = 3000): { avisos: AvisoFoto[]; nitidez: number; qr: string | null } {
  const n = nitidez(g), r = acharQr(g, limiteMs), avisos: AvisoFoto[] = [];
  if (n < NITIDEZ_MINIMA) avisos.push("desfocada");
  if (!r) avisos.push("sem_qr");
  return { avisos, nitidez: Math.round(n), qr: r?.texto ?? null };
}
