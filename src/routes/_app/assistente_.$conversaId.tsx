import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { supabase } from "@/integrations/supabase/client";
import { NoraLayout } from "@/components/nora/NoraLayout";
import { NoraChat } from "@/components/nora/NoraChat";
import { Carregando } from "@/components/EstadosLista";

export const Route = createFileRoute("/_app/assistente_/$conversaId")({
  head: () => ({ meta: [{ title: "Conversa com a Nora" }, { name: "description", content: "Conversa com a Nora, atendente de IA da manutenção." }] }),
  component: NoraConversa,
});

function NoraConversa() {
  const { conversaId } = Route.useParams();
  const q = useQuery({
    queryKey: ["nora_conversa", conversaId],
    queryFn: async () => {
      const [{ data: s }, conv, msgs] = await Promise.all([
        supabase.auth.getSession(),
        supabase.from("nora_conversas").select("id").eq("id", conversaId).maybeSingle(),
        supabase.from("nora_mensagens").select("msg_id,role,parts").eq("conversa_id", conversaId).order("created_at"),
      ]);
      if (conv.error || msgs.error) throw conv.error ?? msgs.error;
      return {
        existe: !!conv.data,
        token: s.session?.access_token ?? "",
        mensagens: (msgs.data ?? []).map((m) => ({ id: m.msg_id, role: m.role, parts: m.parts })) as unknown as UIMessage[],
      };
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  return (
    <NoraLayout ativa={conversaId}>
      {q.isLoading ? <Carregando /> : !q.data?.existe ? (
        <div className="p-8 text-sm text-muted-foreground">Conversa não encontrada. <Link to="/assistente" className="text-primary underline">Voltar</Link></div>
      ) : (
        <NoraChat key={conversaId} conversaId={conversaId} iniciais={q.data.mensagens} token={q.data.token} />
      )}
    </NoraLayout>
  );
}
