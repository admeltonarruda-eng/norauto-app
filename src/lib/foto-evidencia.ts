import { supabase } from "@/integrations/supabase/client";

export const BUCKET_EVIDENCIAS = "frota-evidencias";

/** Reduz a foto do celular (máx. 1600 px, JPEG) antes de enviar. */
export async function prepararFoto(file: Blob, maxSide = 1600): Promise<{ blob: Blob; dataUrl: string }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  const blob = await (await fetch(dataUrl)).blob();
  return { blob, dataUrl };
}

/** Envia a foto para a pasta do próprio usuário no armazenamento privado e devolve o caminho. */
export async function enviarFoto(userId: string, tipo: string, blob: Blob): Promise<string> {
  const path = `${userId}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${tipo}.jpg`;
  const { error } = await supabase.storage.from(BUCKET_EVIDENCIAS).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(`Não foi possível enviar a foto: ${error.message}`);
  return path;
}

/** Link temporário (1 h) para ver uma foto de evidência. */
export async function linkFoto(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from(BUCKET_EVIDENCIAS).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
