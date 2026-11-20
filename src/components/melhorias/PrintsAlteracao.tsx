import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { capturarPrintChamado } from "@/lib/ticket-prints.functions";

/** Prints de antes/depois de uma alteração, guardados na pasta privada do chamado. */
export function PrintsAlteracao({ ticketId, changeId, podeEnviar }: { ticketId: string; changeId: string; podeEnviar: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const capturar = useServerFn(capturarPrintChamado);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [url, setUrl] = useState("https://norauto-app.lovable.app/");
  const q = useQuery({
    queryKey: ["ticket-prints", changeId],
    queryFn: async () => {
      const { data, error } = await supabase.from("ticket_attachments").select("id,momento,storage_path,url_origem,created_at").eq("change_id", changeId).order("created_at");
      if (error) throw error;
      return Promise.all((data ?? []).map(async (a) => ({ ...a, url: (await supabase.storage.from("ticket-anexos").createSignedUrl(a.storage_path, 3600)).data?.signedUrl ?? null })));
    },
  });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["ticket-prints", changeId] });
  async function enviar(momento: "antes" | "depois", file: File) {
    setEnviando(momento);
    try {
      const path = `${user!.id}/${ticketId}/${changeId}-${momento}-${Date.now()}.${file.name.split(".").pop() ?? "png"}`;
      const up = await supabase.storage.from("ticket-anexos").upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const { error } = await supabase.from("ticket_attachments").insert({ ticket_id: ticketId, change_id: changeId, momento, storage_path: path, mime: file.type, legenda: `Print ${momento}` } as never);
      if (error) throw error;
      await supabase.from("ticket_events").insert({ ticket_id: ticketId, ator_tipo: "user", acao: `print_${momento}`, detalhe: { change: changeId } } as never);
      recarregar(); toast.success(`Print de ${momento} vinculado ao chamado.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao enviar o print."); }
    finally { setEnviando(null); }
  }
  async function auto(momento: "antes" | "depois") {
    setEnviando(momento);
    try { await capturar({ data: { ticketId, changeId, momento, url } }); recarregar(); toast.success(`Print de ${momento} capturado.`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao capturar."); }
    finally { setEnviando(null); }
  }
  return (
    <div className="w-full space-y-2">
      {podeEnviar && <Input aria-label="Endereço da página para o print" value={url} onChange={(e) => setUrl(e.target.value)} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {(["antes", "depois"] as const).map((m) => {
          const itens = (q.data ?? []).filter((a) => a.momento === m);
          return (
            <div key={m} className="space-y-2">
              <div className="text-xs font-semibold uppercase text-muted-foreground">{m === "antes" ? "Antes" : "Depois"}</div>
              {itens.length ? itens.map((a) => a.url && (
                <a key={a.id} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={`Print ${m} da alteração`} className="w-full rounded-md border" /></a>
              )) : <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Sem print</div>}
              {podeEnviar && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={!!enviando} onClick={() => auto(m)}><Camera className="mr-1 h-4 w-4" />{enviando === m ? "Capturando…" : `Capturar ${m}`}</Button>
                  <label className="inline-flex">
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviar(m, f); e.target.value = ""; }} />
                    <Button asChild size="sm" variant="outline" disabled={!!enviando}><span><ImagePlus className="mr-1 h-4 w-4" />Enviar arquivo</span></Button>
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
