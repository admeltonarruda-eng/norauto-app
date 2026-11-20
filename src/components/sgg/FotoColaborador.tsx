import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { iniciaisCliente } from "@/lib/client-logo";

/** Reduz a foto (até 600 px) para JPEG leve antes de enviar. */
async function reduzir(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Imagem inválida")); i.src = url; });
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("Falha ao converter"))), "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(url); }
}

/** Foto do colaborador (usada no crachá): mostra miniatura e permite trocar. */
export function FotoColaborador({ colab }: { colab: { id: string; nome: string; foto_path?: string | null } }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = useQuery({
    queryKey: ["sgg-foto", colab.foto_path],
    enabled: !!colab.foto_path,
    staleTime: 4 * 60_000,
    queryFn: async () => (await supabase.storage.from("sgg-documentos").createSignedUrl(colab.foto_path!, 300)).data?.signedUrl ?? null,
  });
  const enviar = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error("Envie uma foto (JPG ou PNG).");
    setBusy(true);
    try {
      const blob = await reduzir(f);
      const path = `fotos/${colab.id}/${crypto.randomUUID()}.jpg`;
      const up = await supabase.storage.from("sgg-documentos").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      const { error } = await supabase.from("sgg_colaboradores").update({ foto_path: path }).eq("id", colab.id);
      if (error) throw error;
      toast.success("Foto atualizada.");
      qc.invalidateQueries({ queryKey: ["sgg-colaboradores"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar a foto."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <div className="flex items-center gap-2">
      {url.data ? <img src={url.data} alt={`Foto de ${colab.nome}`} className="h-14 w-11 rounded-md border border-border object-cover" />
        : <span className="flex h-14 w-11 items-center justify-center rounded-md border border-dashed border-border bg-muted text-xs font-bold text-muted-foreground">{iniciaisCliente(colab.nome)}</span>}
      <input ref={input} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => enviar(e.target.files?.[0])} />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Camera className="mr-1 h-3.5 w-3.5" />}{colab.foto_path ? "Trocar foto" : "Enviar foto"}</Button>
    </div>
  );
}
