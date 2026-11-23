import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { sugerirCadastro, type Cadastro } from "@/lib/folha-vinculo-cadastro";
import type { Funcionario } from "@/components/folha/dados";

/** Sugere o colaborador do cadastro para cada pessoa da folha sem vínculo; só grava quando a pessoa confirma. */
export function LigarCadastro({ semVinculo, empresaDe, onFeito }: { semVinculo: Funcionario[]; empresaDe: (cid: string) => string | undefined; onFeito: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState<Record<string, string>>({});
  const cad = useQuery({
    queryKey: ["sgg-colaboradores-vinculo"], enabled: aberto,
    queryFn: async () => {
      const out: Cadastro[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("sgg_colaboradores").select("id,nome,matricula,empresa,ativo").range(de, de + 999);
        if (error) throw error; out.push(...(data ?? [])); if ((data ?? []).length < 1000) break;
      }
      return out;
    },
  });
  async function ligar(f: Funcionario, c: Cadastro) {
    const { error } = await supabase.from("folha_funcionarios").update({ colaborador_id: c.id }).eq("id", f.id);
    if (error) return toast.error(error.message);
    toast.success(`${f.nome} ligado a ${c.nome}.`); onFeito();
  }
  if (!semVinculo.length) return null;
  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger asChild><Button size="sm" variant="outline"><Link2 className="mr-1 h-4 w-4" />Ligar ao cadastro ({semVinculo.length})</Button></SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Ligar ao cadastro de colaboradores</SheetTitle>
          <SheetDescription>{semVinculo.length} pessoa(s) da folha sem ligação. Confira a sugestão e confirme; nada é ligado sozinho.</SheetDescription>
        </SheetHeader>
        {cad.isLoading && <p className="mt-4 text-sm text-muted-foreground">Carregando cadastro…</p>}
        {cad.error && <p className="mt-4 text-sm text-destructive">Não foi possível ler o cadastro.</p>}
        <div className="mt-4 space-y-3">
          {cad.data && semVinculo.map((f) => {
            const q = busca[f.id] ?? "";
            const sug = q.trim().length >= 3
              ? cad.data.filter((c) => c.nome.toLowerCase().includes(q.toLowerCase())).slice(0, 5).map((c) => ({ c, motivo: "busca", forte: false }))
              : sugerirCadastro({ nome: f.nome, matricula: f.matricula, empresa: empresaDe(f.competencia_id) ?? "" }, cad.data);
            return (
              <div key={f.id} className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">{f.nome} <span className="text-xs text-muted-foreground">· mat. {f.matricula} · {empresaDe(f.competencia_id)} · {f.cargo ?? "—"}</span></p>
                {sug.length ? sug.map((s) => (
                  <div key={s.c.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0"><span className="block truncate">{s.c.nome}</span><span className="block text-2xs text-muted-foreground">mat. {s.c.matricula ?? "—"} · {s.c.empresa ?? "—"}{s.motivo ? ` · ${s.motivo}` : ""}</span></span>
                    <span className="flex shrink-0 items-center gap-2">{s.forte && <Badge variant="outline" className="text-success">provável</Badge>}<Button size="sm" onClick={() => ligar(f, s.c)}>Confirmar</Button></span>
                  </div>
                )) : <p className="text-xs text-muted-foreground">Sem sugestão no cadastro — busque pelo nome ou cadastre a pessoa no SGG.</p>}
                <Input className="h-8" placeholder="Buscar outro nome no cadastro" value={q} onChange={(e) => setBusca((b) => ({ ...b, [f.id]: e.target.value }))} />
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
