import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Carregando } from "@/components/EstadosLista";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Paginacao, usePaginacao } from "@/components/Paginacao";

const JANELA_MS = 24 * 3600e3;
const dataHora = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "nunca");

/** Rodízio do robô avaliador: verificações conferidas nas últimas 24 h × as que aguardam a próxima rodada. */
export function ProgressoAvaliador() {
  const q = useQuery({
    queryKey: ["robo-avaliador-progresso"],
    queryFn: async () => {
      const { data, error } = await supabase.from("robo_integrity_rules").select("id,nome,tabela,ultima_execucao,ultimo_erro")
        .eq("ativa", true).order("ultima_execucao", { ascending: true, nullsFirst: true });
      if (error) throw error;
      return data ?? [];
    },
  });
  const agora = Date.now();
  const regras = q.data ?? [];
  const aguardando = regras.filter((r) => !r.ultima_execucao || agora - Date.parse(r.ultima_execucao) > JANELA_MS);
  const feitas = regras.length - aguardando.length;
  const comErro = regras.filter((r) => r.ultimo_erro).length;
  const pag = usePaginacao(aguardando);
  if (q.error) return null; // só administradores veem as verificações
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="font-semibold">Progresso das verificações do robô avaliador</h3>
        <p className="text-sm text-muted-foreground">Cada rodada confere as mais antigas primeiro; as que não couberem ficam para a próxima (a cada 2 horas).</p>
      </div>
      {q.isLoading ? <Carregando /> : (
        <>
          <div className="space-y-1">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span><strong>{feitas}</strong> de {regras.length} concluídas nas últimas 24 h</span>
              <span className="text-muted-foreground">{aguardando.length} aguardando · {comErro} com erro na última conferência</span>
            </div>
            <Progress value={regras.length ? (feitas / regras.length) * 100 : 0} aria-label="Verificações concluídas" />
          </div>
          {aguardando.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Aguardando a próxima rodada</TableHead><TableHead>Tabela</TableHead><TableHead>Última conferência</TableHead></TableRow></TableHeader>
                <TableBody>
                  {pag.itens.map((r) => (
                    <TableRow key={r.id}><TableCell>{r.nome}</TableCell><TableCell className="text-xs text-muted-foreground">{r.tabela}</TableCell><TableCell>{dataHora(r.ultima_execucao)}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
              <Paginacao {...pag} />
            </div>
          )}
        </>
      )}
    </Card>
  );
}
