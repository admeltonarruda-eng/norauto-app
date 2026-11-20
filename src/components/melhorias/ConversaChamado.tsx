import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Prints do solicitante (fora das alterações) + conversa entre solicitante e TI. */
export function AnexosChamado({ ticketId }: { ticketId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["ticket-anexos", ticketId],
    queryFn: async () => {
      const { data, error } = await supabase.from("ticket_attachments").select("id,storage_path,legenda,created_at").eq("ticket_id", ticketId).is("change_id", null).order("created_at");
      if (error) throw error;
      return Promise.all((data ?? []).map(async (a) => ({ ...a, url: (await supabase.storage.from("ticket-anexos").createSignedUrl(a.storage_path, 3600)).data?.signedUrl ?? null })));
    },
  });
  async function enviar(files: FileList | null) {
    for (const file of [...(files ?? [])].filter((x) => x.type.startsWith("image/"))) {
      const path = `${user!.id}/${ticketId}/${crypto.randomUUID()}.${file.type.includes("png") ? "png" : "jpg"}`;
      const up = await supabase.storage.from("ticket-anexos").upload(path, file, { contentType: file.type });
      if (up.error) { toast.error(up.error.message); continue; }
      await supabase.from("ticket_attachments").insert({ ticket_id: ticketId, storage_path: path, mime: file.type, legenda: "Print adicional" } as never);
    }
    void qc.invalidateQueries({ queryKey: ["ticket-anexos", ticketId] });
  }
  return (
    <div>
      <div className="mb-1 flex items-center justify-between"><span className="text-sm font-semibold">Prints do chamado</span>
        <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-primary"><ImagePlus className="h-3 w-3" />Adicionar<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => enviar(e.target.files)} /></label></div>
      {!q.data?.length ? <p className="text-xs text-muted-foreground">Nenhum print anexado.</p> : (
        <div className="flex flex-wrap gap-2">{q.data.map((a) => a.url && <a key={a.id} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.legenda ?? "Print"} className="h-24 w-40 rounded border object-cover" /></a>)}</div>
      )}
    </div>
  );
}

export function ConversaChamado({ ticketId }: { ticketId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const q = useQuery({
    queryKey: ["ticket-conversa", ticketId],
    queryFn: async () => {
      const { data, error } = await supabase.from("ticket_conversations").select("id,autor_id,conteudo,created_at").eq("ticket_id", ticketId).order("created_at");
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((m) => m.autor_id))];
      const { data: ps } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
      const nome = new Map((ps ?? []).map((p) => [p.id, p.full_name]));
      return (data ?? []).map((m) => ({ ...m, nome: nome.get(m.autor_id) ?? "Usuário" }));
    },
  });
  async function enviar() {
    if (!texto.trim()) return;
    const { error } = await supabase.from("ticket_conversations").insert({ ticket_id: ticketId, papel: "user", conteudo: texto.trim() } as never);
    if (error) return toast.error(error.message);
    setTexto(""); void qc.invalidateQueries({ queryKey: ["ticket-conversa", ticketId] });
  }
  return (
    <div>
      <div className="mb-1 text-sm font-semibold">Conversa com a TI</div>
      <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border p-2">
        {!q.data?.length ? <p className="text-xs text-muted-foreground">Sem mensagens. Use para tirar dúvidas ou complementar o pedido.</p> : q.data.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-md px-3 py-2 text-sm ${m.autor_id === user?.id ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
            <div className="text-2xs opacity-80">{m.nome} · {new Date(m.created_at).toLocaleString("pt-BR")}</div>
            <div className="whitespace-pre-wrap">{m.conteudo}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2"><Textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma mensagem…" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void enviar(); }} />
        <Button onClick={enviar} aria-label="Enviar mensagem"><Send className="h-4 w-4" /></Button></div>
    </div>
  );
}
