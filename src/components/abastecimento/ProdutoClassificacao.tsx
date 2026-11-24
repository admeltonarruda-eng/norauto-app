import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmar } from "@/components/Confirmar";
import { useAuth } from "@/hooks/use-auth";
import { chaveNomeProduto, classificarProduto, PADROES_CLASSIFICAVEIS } from "@/lib/produto-padrao";

export const classificacoesQuery = { queryKey: ["produto-classificacoes"], queryFn: async () => {
  const { data, error } = await supabase.from("produto_classificacoes").select("nome_norm,padrao");
  if (error) throw error;
  return new Map((data ?? []).map((r) => [r.nome_norm, r.padrao]));
} };

/** Nome do fornecedor → nome padrão; nome não reconhecido mostra aviso e permite classificar uma vez para todos os fornecedores. */
export function ProdutoCelula({ produto, editavel }: { produto: string | null; editavel: boolean }) {
  const q = useQuery(classificacoesQuery);
  const qc = useQueryClient();
  const { user } = useAuth();
  const [escolha, setEscolha] = useState("");
  const c = classificarProduto(produto, q.data ?? new Map());
  const salvar = async () => {
    if (!produto || !escolha || !user) return;
    if (!(await confirmar(`"${produto}" passa a ser ${escolha} em todas as faturas, de qualquer fornecedor. Litros e valores não mudam.`))) return;
    const { data: p } = await supabase.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle();
    const { error } = await supabase.from("produto_classificacoes").upsert({ nome_norm: chaveNomeProduto(produto), nome_original: produto, padrao: escolha, classificado_por: user.id, classificado_por_nome: p?.full_name || p?.email || null });
    if (error) return toast.error(error.message);
    toast.success("Classificação salva para as próximas faturas.");
    qc.invalidateQueries({ queryKey: ["produto-classificacoes"] });
  };
  return (
    <div>
      <div className="text-muted-foreground">{produto ?? "—"}</div>
      {c.origem === "nao_reconhecido" ? (
        <div className="space-y-1">
          <Badge variant="destructive">Produto não reconhecido</Badge>
          {editavel && <div className="flex items-center gap-1">
            <Select value={escolha} onValueChange={setEscolha}><SelectTrigger className="h-7 w-36 text-xs"><SelectValue placeholder="Classificar como…" /></SelectTrigger>
              <SelectContent>{PADROES_CLASSIFICAVEIS.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select>
            <Button size="sm" className="h-7" disabled={!escolha} onClick={salvar}>Salvar</Button>
          </div>}
        </div>
      ) : <div className="font-semibold">→ {c.padrao ?? "—"}{c.origem === "aprendido" && <span className="ml-1 text-xs font-normal text-muted-foreground">(classificado)</span>}</div>}
    </div>
  );
}
