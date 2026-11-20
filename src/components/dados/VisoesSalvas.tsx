import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export type Estado = Record<string, unknown>;
/** Visões salvas por usuário (nome + compartilhamento opcional). Guarda só estado de tela (filtros/ordem). */
export function VisoesSalvas({ tabela, estado, aplicar }: { tabela: string; estado: Estado; aplicar: (e: Estado) => void }) {
  const { user } = useAuth(); const qc = useQueryClient();
  const [nome, setNome] = useState(""); const [comp, setComp] = useState(false);
  const chave = ["tabela_visoes", tabela];
  const q = useQuery({ queryKey: chave, enabled: !!user, queryFn: async () => {
    const { data, error } = await supabase.from("tabela_visoes").select("id,nome,estado,compartilhada,user_id,autor_nome").eq("tabela", tabela).order("nome");
    if (error) throw error; return data;
  } });
  const salvar = async () => {
    if (!nome.trim() || !user) return;
    const { error } = await supabase.from("tabela_visoes").upsert({ user_id: user.id, tabela, nome: nome.trim(), estado: estado as never, compartilhada: comp, autor_nome: user.email ?? null }, { onConflict: "user_id,tabela,nome" });
    if (error) return toast.error("Não foi possível salvar a visão.");
    toast.success("Visão salva."); setNome(""); qc.invalidateQueries({ queryKey: chave });
  };
  const apagar = async (id: string) => { await supabase.from("tabela_visoes").delete().eq("id", id); qc.invalidateQueries({ queryKey: chave }); };
  return (
    <Popover>
      <PopoverTrigger asChild><Button size="sm" variant="outline"><Bookmark className="mr-1 h-3.5 w-3.5" />Visões{q.data?.length ? ` (${q.data.length})` : ""}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <ul className="max-h-56 space-y-1 overflow-auto text-sm">
          {!q.data?.length && <li className="text-xs text-muted-foreground">Nenhuma visão salva. Ajuste os filtros e salve abaixo.</li>}
          {q.data?.map((v) => (
            <li key={v.id} className="flex items-center gap-1">
              <button type="button" className="flex-1 truncate rounded px-2 py-1 text-left hover:bg-muted" onClick={() => aplicar(v.estado as Estado)}>
                {v.nome}{v.compartilhada && <span className="ml-1 text-xs text-muted-foreground">· compartilhada{v.user_id !== user?.id && v.autor_nome ? ` por ${v.autor_nome}` : ""}</span>}
              </button>
              {v.user_id === user?.id && <Button size="icon" variant="ghost" aria-label={`Apagar visão ${v.nome}`} onClick={() => apagar(v.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>}
            </li>
          ))}
        </ul>
        <div className="space-y-2 border-t pt-2">
          <Input placeholder="Nome da visão atual" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
          <label className="flex items-center gap-2 text-xs"><Checkbox checked={comp} onCheckedChange={(v) => setComp(!!v)} />Compartilhar com todos</label>
          <Button size="sm" className="w-full" disabled={!nome.trim()} onClick={salvar}>Salvar visão</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
