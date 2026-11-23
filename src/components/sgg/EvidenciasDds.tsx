import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, FileText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { confirmar } from "@/components/Confirmar";

/** Fotos e arquivos de evidência do DDS (bucket privado sst-dds/<dds>/…), visíveis depois na reunião. */
export function EvidenciasDds({ ddsId, encerrado }: { ddsId: string; encerrado: boolean }) {
  const qc = useQueryClient(), input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["sst-dds-evid", ddsId], queryFn: async () => {
    const { data, error } = await supabase.from("sst_dds_evidencias").select("id,arquivo_path,nome,tipo,created_at,enviado_por").eq("dds_id", ddsId).order("created_at");
    if (error) throw error;
    const paths = (data ?? []).map((e) => e.arquivo_path);
    const { data: urls } = paths.length ? await supabase.storage.from("sst-dds").createSignedUrls(paths, 3600) : { data: [] };
    return (data ?? []).map((e, i) => ({ ...e, url: urls?.[i]?.signedUrl ?? "" }));
  } });
  async function enviar(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    let ok = 0;
    for (const f of Array.from(files)) {
      if (f.size > 15 * 1024 * 1024) { toast.error(`${f.name}: máximo 15 MB.`); continue; }
      const ext = (f.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      const path = `${ddsId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from("sst-dds").upload(path, f, { contentType: f.type || undefined });
      if (up.error) { toast.error(up.error.message); continue; }
      const { error } = await supabase.from("sst_dds_evidencias").insert({ dds_id: ddsId, arquivo_path: path, nome: f.name.slice(0, 200), tipo: f.type });
      if (error) toast.error(error.message); else ok++;
    }
    setBusy(false); if (input.current) input.current.value = "";
    if (ok) toast.success(`${ok} evidência(s) anexada(s).`);
    await qc.invalidateQueries({ queryKey: ["sst-dds-evid", ddsId] });
  }
  async function excluir(id: string, path: string) {
    if (!(await confirmar("Remover esta evidência?"))) return;
    const { error } = await supabase.from("sst_dds_evidencias").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await supabase.storage.from("sst-dds").remove([path]);
    await qc.invalidateQueries({ queryKey: ["sst-dds-evid", ddsId] });
  }
  const lista = q.data ?? [];
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">Fotos e evidências ({lista.length})</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}><Camera className="h-4 w-4" />{busy ? "Enviando…" : "Anexar foto/arquivo"}</Button>
        <input ref={input} type="file" multiple accept="image/*,application/pdf" capture="environment" className="hidden" onChange={(e) => void enviar(e.target.files)} />
      </div>
      {!lista.length ? <p className="text-sm text-muted-foreground">Nenhuma evidência ainda. Tire foto da turma, do quadro ou anexe a lista em papel.</p> :
        <div className="grid grid-cols-3 gap-2">{lista.map((e) => (
          <div key={e.id} className="group relative overflow-hidden rounded border">
            <a href={e.url} target="_blank" rel="noreferrer" title={e.nome}>
              {e.tipo.startsWith("image/") ? <img src={e.url} alt={e.nome} className="h-24 w-full object-cover" loading="lazy" />
                : <div className="flex h-24 flex-col items-center justify-center gap-1 p-1 text-xs"><FileText className="h-6 w-6" /><span className="line-clamp-2 text-center">{e.nome}</span></div>}
            </a>
            {!encerrado && <Button size="icon" variant="secondary" aria-label="Remover evidência" className="absolute right-1 top-1 h-6 w-6" onClick={() => void excluir(e.id, e.arquivo_path)}><Trash2 className="h-3 w-3" /></Button>}
          </div>))}</div>}
    </div>
  );
}

/** Assinaturas feitas no celular (presença por QR). */
export function useAssinaturasDds(ddsId: string) {
  return useQuery({ queryKey: ["sst-dds-assin", ddsId], queryFn: async () => {
    const { data, error } = await supabase.from("sst_dds_presencas").select("colaborador_id,assinatura_png,registrado_em").eq("dds_id", ddsId).not("assinatura_png", "is", null);
    if (error) throw error; return new Map((data ?? []).map((p) => [p.colaborador_id, p]));
  } });
}
