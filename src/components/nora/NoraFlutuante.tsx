import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { Maximize2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Carregando } from "@/components/EstadosLista";
import { usePermissoes } from "@/hooks/use-permissoes";
import { useAuth } from "@/hooks/use-auth";
import { NoraAvatar } from "./NoraAvatar";
import { NoraChat } from "./NoraChat";
import noraMascote from "@/assets/nora_rosto.png.asset.json";

/** Botão flutuante no canto da tela que abre a Nora (última conversa ou uma nova). Mesmo chat e regras do /assistente. */
export function NoraFlutuante() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { pode, ready } = usePermissoes();
  const { roles } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [conversaId, setConversaId] = useState<string | null>(null);

  const somenteMotorista = roles.length > 0 && roles.every((r) => r === "motorista");
  if (!ready || !pode("assistente", "ver") || somenteMotorista || pathname.startsWith("/assistente")) return null;

  return (
    <>
      {aberto && <PainelNora conversaId={conversaId} setConversaId={setConversaId} fechar={() => setAberto(false)} />}
      {!aberto && (
        <button
          type="button"
          onClick={() => setAberto(true)}
          aria-label="Fale com a Nora"
          title="Fale com a Nora"
          className="group fixed bottom-3 right-3 z-40 flex h-12 w-12 items-center justify-center rounded-full border-2 border-primary bg-card opacity-90 shadow-lg transition-transform hover:scale-105 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:bottom-6 sm:right-6 sm:h-16 sm:w-16 sm:opacity-100"
        >
          <img src={noraMascote.url} alt="" className="h-full w-full rounded-full object-cover" />
          <span role="tooltip" className="pointer-events-none absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            Fale com a Nora
          </span>
        </button>
      )}
    </>
  );
}

function PainelNora({ conversaId, setConversaId, fechar }: { conversaId: string | null; setConversaId: (id: string) => void; fechar: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["nora_flutuante", conversaId],
    queryFn: async () => {
      const { data: s } = await supabase.auth.getSession();
      let id = conversaId;
      if (!id) {
        const { data: ult, error } = await supabase.from("nora_conversas").select("id").order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw error;
        if (ult) id = ult.id;
        else {
          const { data: nova, error: e2 } = await supabase.from("nora_conversas").insert({}).select("id").single();
          if (e2) throw e2;
          id = nova.id;
          qc.invalidateQueries({ queryKey: ["nora_conversas"] });
        }
        setConversaId(id!);
      }
      const { data: msgs, error: e3 } = await supabase.from("nora_mensagens").select("msg_id,role,parts").eq("conversa_id", id!).order("created_at");
      if (e3) throw e3;
      return {
        id: id!,
        token: s.session?.access_token ?? "",
        mensagens: (msgs ?? []).map((m) => ({ id: m.msg_id, role: m.role, parts: m.parts })) as unknown as UIMessage[],
      };
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const nova = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("nora_conversas").insert({}).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["nora_conversas"] }); setConversaId(id); },
    onError: () => toast.error("Não foi possível criar a conversa."),
  });

  return (
    <section
      role="dialog"
      aria-label="Conversa com a Nora"
      className="fixed inset-x-2 bottom-2 top-16 z-40 flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:h-[min(640px,calc(100dvh-6rem))] sm:w-[400px]"
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <NoraAvatar className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Nora</p>
          <p className="truncate text-xs text-muted-foreground">Ações só valem depois do seu Confirmar</p>
        </div>
        <Button size="icon" variant="ghost" aria-label="Nova conversa" title="Nova conversa" onClick={() => nova.mutate()} disabled={nova.isPending}><Plus className="h-4 w-4" /></Button>
        {q.data && (
          <Button asChild size="icon" variant="ghost" aria-label="Abrir em tela cheia" title="Abrir em tela cheia">
            <Link to="/assistente/$conversaId" params={{ conversaId: q.data.id }} onClick={fechar}><Maximize2 className="h-4 w-4" /></Link>
          </Button>
        )}
        <Button size="icon" variant="ghost" aria-label="Fechar a Nora" onClick={fechar}><X className="h-4 w-4" /></Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        {q.isLoading || !q.data ? (q.isError ? <p className="p-4 text-sm text-muted-foreground">Não foi possível abrir a Nora agora.</p> : <Carregando />) : (
          <NoraChat key={q.data.id} conversaId={q.data.id} iniciais={q.data.mensagens} token={q.data.token} />
        )}
      </div>
    </section>
  );
}
