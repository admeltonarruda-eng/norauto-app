// Checagem da foto do cupom no celular, antes do envio: desfocada ou QR code ilegível/cortado (usa a mesma regra do robô, qr-cupom).
import { avisosFotoCupom, paraCinza, type AvisoFoto } from "@/lib/qr-cupom";

export const TEXTO_AVISO: Record<AvisoFoto, string> = {
  desfocada: "A foto parece desfocada ou tremida. Segure firme, encoste o celular em algo e toque na tela para focar.",
  sem_qr: "Não conseguimos ler o QR code. Ele pode estar cortado, longe ou borrado: enquadre o cupom inteiro, com o QR code e a chave de acesso visíveis.",
};

export async function checarFotoCupom(file: File): Promise<AvisoFoto[]> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true }); if (!ctx) return [];
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close();
    await new Promise((r) => setTimeout(r, 0));
    return avisosFotoCupom(paraCinza(ctx.getImageData(0, 0, w, h).data, w, h), 4000).avisos;
  } catch { return []; } // se o celular não conseguir abrir a foto, não bloqueia o envio
}
