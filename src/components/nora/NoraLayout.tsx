import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CabecalhoModulo } from "@/components/dados";
import { Plus, Trash2, MessageSquare, GraduationCap } from "lucide-react";
import { confirmar } from "@/components/Confirmar";
import { toast } from "sonner";
import { NoraAvatar } from "./NoraAvatar";

export function useNovaConversa() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("nora_conversas").insert({}).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["nora_conversas"] });
      navigate({ to: "/assistente/$conversaId", params: { conversaId: id } });
    },
    onError: () => toast.error("Não foi possível criar a conversa."),
  });
}

export function NoraLayout({ ativa, children }: { ativa?: string; children: ReactNode }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const nova = useNovaConversa();
  const lista = useQuery({
    queryKey: ["nora_conversas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("nora_conversas").select("id,titulo,updated_at").order("updated_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });
  const excluir = async (id: string) => {
    if (!(await confirmar("Excluir conversa?\n\nAs mensagens somem; as ações já registradas continuam na auditoria."))) return;
    const { error } = await supabase.from("nora_conversas").delete().eq("id", id);
    if (error) return toast.error("Não foi possível excluir.");
    qc.invalidateQueries({ queryKey: ["nora_conversas"] });
    if (id === ativa) navigate({ to: "/assistente" });
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col gap-4 p-4 sm:p-6">
      <header className="flex items-center gap-3">
        <NoraAvatar className="h-10 w-10" />
        <CabecalhoModulo titulo="Nora" descricao={<>Atendente de IA da manutenção. Consulta conforme suas permissões; ações só valem depois do seu clique em Confirmar.</>} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
        <Card className="flex max-h-48 flex-col md:max-h-none md:w-64 md:shrink-0">
          <div className="border-b p-2">
            <Button className="w-full" onClick={() => nova.mutate()} disabled={nova.isPending}><Plus className="mr-1 h-4 w-4" /> Nova conversa</Button>
            <Button asChild variant="ghost" size="sm" className="mt-1 w-full"><Link to="/assistente/aprendizado"><GraduationCap className="mr-1 h-4 w-4" /> Aprendizado</Link></Button>
          </div>
          <nav aria-label="Conversas" className="flex-1 overflow-y-auto p-1">
            {lista.data?.length === 0 && <p className="p-3 text-xs text-muted-foreground">Nenhuma conversa ainda.</p>}
            {lista.data?.map((c) => (
              <div key={c.id} className={`group flex items-center gap-1 rounded-md ${c.id === ativa ? "bg-muted" : "hover:bg-muted/60"}`}>
                <Link to="/assistente/$conversaId" params={{ conversaId: c.id }} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2 text-sm" aria-current={c.id === ativa ? "page" : undefined}>
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{c.titulo}</span>
                </Link>
                <button type="button" onClick={() => excluir(c.id)} className="flex h-11 w-9 items-center justify-center text-destructive opacity-70 hover:opacity-100" aria-label={`Excluir conversa ${c.titulo}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </nav>
        </Card>
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</Card>
      </div>
    </div>
  );
}
