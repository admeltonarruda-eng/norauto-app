// Fluxo para ligar comprovantes sem colaborador direto do roteiro do mês: sugestões por nome/valor, busca manual e confirmação.
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Link2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { funcsDoComprovante, normNomeFolha, sugerirFuncionarios } from "@/lib/folha-tomador";
import { fmtBRL, useInvalidarFolha } from "./dados";
import { useFolhaMes } from "./shared";

export function VincularPagamentos({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const f = useFolhaMes();
  const inv = useInvalidarFolha();
  const [busca, setBusca] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const d = f.dados.data;
  const { semVinculo, livres } = useMemo(() => {
    const comps = d?.comprovantes ?? [];
    const pagos = new Set(comps.flatMap((c) => funcsDoComprovante(c)));
    return {
      semVinculo: comps.filter((c) => !c.funcionario_id),
      livres: (d?.funcionarios ?? []).filter((x) => !pagos.has(x.id)).map((x) => ({ ...x, liquido: Number(x.liquido) })),
    };
  }, [d]);

  const contasConhecidas = useMemo(() => {
    const porId = new Map((d?.funcionarios ?? []).map((x) => [x.id, x.matricula]));
    return (d?.comprovantes ?? []).filter((c) => c.funcionario_id).map((c) => ({ agencia: c.agencia, conta: c.conta, matricula: porId.get(c.funcionario_id!) ?? null }));
  }, [d]);

  async function vincular(compId: string, funcId: string, status: "validado" | "divergente", extras: string[] = []) {
    setOcupado(compId);
    const { error } = await supabase.from("folha_comprovantes").update({ funcionario_id: funcId, status, funcionarios_extra: extras.filter((x) => x !== funcId) }).eq("id", compId);
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success(status === "validado" ? "Pagamento vinculado e validado." : "Pagamento vinculado como divergente (valor diferente do líquido).");
    inv();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Vincular pagamentos sem colaborador</SheetTitle>
          <SheetDescription>{semVinculo.length} pagamento(s) ainda sem colaborador. Escolha uma sugestão ou busque pelo nome. Valor igual ao líquido fica validado; diferente fica divergente para conferência.</SheetDescription>
        </SheetHeader>
        {!f.podeEditar && <p className="mt-3 text-sm text-warning-foreground">Você pode ver, mas não tem permissão para vincular.</p>}
        <div className="mt-4 space-y-3">
          {semVinculo.length === 0 && <p className="text-sm text-success">Todos os pagamentos do mês estão vinculados.</p>}
          {semVinculo.map((c) => {
            const q = normNomeFolha(busca[c.id] ?? "");
            const base = livres.filter((x) => x.competencia_id === c.competencia_id);
            const lista = q.length >= 3
              ? base.filter((x) => normNomeFolha(x.nome).includes(q)).slice(0, 6).map((x) => ({ f: x, linhas: [x.id], soma: x.liquido, motivo: "busca", status: (Math.abs(x.liquido - Number(c.valor)) < 0.01 ? "validado" : "divergente") as "validado" | "divergente" }))
              : sugerirFuncionarios({ favorecido: c.favorecido, valor: Number(c.valor), agencia: c.agencia, conta: c.conta }, base, 5, contasConhecidas);
            return (
              <div key={c.id} className="space-y-2 rounded-md border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">{c.favorecido}</p>
                  <p className="font-semibold tabular-nums">{fmtBRL(Number(c.valor))}</p>
                </div>
                <p className="text-2xs text-muted-foreground">Página {c.pagina}{c.pago_em ? ` · pago em ${new Date(c.pago_em).toLocaleDateString("pt-BR")}` : ""}{c.empresa_pagadora ? ` · ${c.empresa_pagadora}` : ""}</p>
                <Input placeholder="Buscar colaborador pelo nome…" className="h-8" value={busca[c.id] ?? ""} onChange={(e) => setBusca((b) => ({ ...b, [c.id]: e.target.value }))} />
                {lista.length ? (
                  <ul className="space-y-1">{lista.map((s) => (
                    <li key={s.f.id} className="flex items-center justify-between gap-2 rounded bg-muted/40 px-2 py-1.5 text-sm">
                      <span className="min-w-0"><span className="block truncate">{s.f.nome}</span><span className="block text-2xs text-muted-foreground">líquido {fmtBRL(s.soma)}{s.motivo ? ` · ${s.motivo}` : ""}</span></span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge variant="outline" className={s.status === "validado" ? "text-success" : "text-warning-foreground"}>{s.status === "validado" ? "valor confere" : "valor diferente"}</Badge>
                        <Button size="sm" disabled={!f.podeEditar || ocupado === c.id} onClick={() => vincular(c.id, s.f.id, s.status, s.linhas)}>
                          {ocupado === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}<span className="ml-1">Vincular</span>
                        </Button>
                      </span>
                    </li>
                  ))}</ul>
                ) : <p className="text-xs text-muted-foreground">Nenhum colaborador sem pagamento parecido. Busque pelo nome.</p>}
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
