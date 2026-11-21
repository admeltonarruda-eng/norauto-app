import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prepararFoto } from "@/lib/foto-evidencia";
import { BUCKET_OS } from "@/components/manutencao/OsCompra";
import { POSICOES_LAVAGEM, pendenciasLavagem, type PosicaoLavagem } from "@/lib/lavagem";

type Foto = { id: string; momento: string; posicao: string | null; arquivo_path: string };

/** Evidência da lavagem completa: antes e depois em 7 posições; sem as 14 fotos a O.S. não conclui. */
export function OsLavagemFotos({ os, fotos, fechada }: { os: { id: string }; fotos: Foto[]; fechada: boolean }) {
  const qc = useQueryClient();
  const [enviando, setEnviando] = useState<string | null>(null);
  const paths = useMemo(() => fotos.filter((f) => f.posicao).map((f) => f.arquivo_path), [fotos]);
  const urls = useQuery({
    queryKey: ["manut-os-fotos-urls", paths], enabled: paths.length > 0,
    queryFn: async () => { const { data } = await supabase.storage.from(BUCKET_OS).createSignedUrls(paths, 3600); return new Map((data ?? []).map((d) => [d.path ?? "", d.signedUrl])); },
  });
  const falta = pendenciasLavagem(fotos);
  async function enviar(momento: "antes" | "depois", posicao: PosicaoLavagem, file: File | undefined) {
    if (!file) return;
    const chave = `${momento}-${posicao}`; setEnviando(chave);
    try {
      const { blob } = await prepararFoto(file, 1600);
      const path = `${os.id}/fotos/lavagem-${posicao}-${momento}-${crypto.randomUUID()}.jpg`;
      const up = await supabase.storage.from(BUCKET_OS).upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw new Error(up.error.message);
      const rotulo = POSICOES_LAVAGEM.find((p) => p.id === posicao)?.rotulo ?? posicao;
      const { error } = await supabase.from("manut_os_fotos").insert({ os_id: os.id, compra_item_id: null, momento, posicao, arquivo_path: path, legenda: `Lavagem — ${rotulo}` });
      if (error) { await supabase.storage.from(BUCKET_OS).remove([path]); throw new Error(error.message); }
      toast.success(`Foto de ${momento} — ${rotulo} incluída.`);
      qc.invalidateQueries({ queryKey: ["manut-os-fotos"] }); qc.invalidateQueries({ queryKey: ["manut-os-anexos"] });
    } catch (e) { toast.error(e instanceof Error ? `Não foi possível enviar a foto: ${e.message}` : "Falha ao enviar."); }
    finally { setEnviando(null); }
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Evidências da lavagem completa</h3>
        {falta.length ? <Badge variant="outline">{14 - falta.length}/14 fotos</Badge> : <Badge><CheckCircle2 className="mr-1 h-3.5 w-3.5" />14/14 fotos</Badge>}
      </div>
      <p className="text-xs text-muted-foreground">Uma foto de antes e uma de depois em cada posição. A O.S. só conclui com todas.</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {POSICOES_LAVAGEM.map((p) => (
          <div key={p.id} className="rounded-md border p-2">
            <b className="text-sm">{p.rotulo}</b>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {(["antes", "depois"] as const).map((m) => {
                const f = [...fotos].reverse().find((x) => x.momento === m && x.posicao === p.id);
                const url = f ? urls.data?.get(f.arquivo_path) : null;
                return (
                  <label key={m} className={`flex min-h-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed p-1 text-center text-xs ${fechada ? "" : "cursor-pointer hover:bg-muted/50"}`}>
                    {url ? <img src={url} alt={`${p.rotulo} — ${m}`} className="h-20 w-full rounded object-cover" /> : enviando === `${m}-${p.id}` ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5 text-muted-foreground" />}
                    <span className="capitalize">{m}{f ? " ✓" : ""}</span>
                    {!fechada && <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label={`Foto ${m} — ${p.rotulo}`} disabled={!!enviando} onChange={(e) => { void enviar(m, p.id, e.target.files?.[0]); e.target.value = ""; }} />}
                  </label>);
              })}
            </div>
          </div>))}
      </div>
    </Card>
  );
}
