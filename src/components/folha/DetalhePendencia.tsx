import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import type { Pendencia } from "@/lib/folha-tomador";
import { fmtBRL } from "@/components/folha/dados";
import type { ReactNode } from "react";

type Func = { id: string; nome: string; matricula?: string | null; liquido: number; tomador_id: string | null };
type Comp = { id: string; favorecido: string; valor: number; pago_em: string | null; funcionario_id: string | null; funcionarios_extra?: string[] | null; status: string; autenticacao?: string | null; pagina?: number };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Só leitura: reúne as linhas da folha e os comprovantes ligados à pendência (pelo id na chave ou pelo nome no detalhe). */
export function relacionados(p: Pendencia, funcionarios: Func[], comprovantes: Comp[]) {
  const desc = norm(p.descricao);
  const fs = funcionarios.filter((f) => p.chave.includes(f.id) || (f.nome && desc.includes(norm(f.nome))));
  const nomes = new Set(fs.map((f) => norm(f.nome)));
  const ids = new Set(fs.map((f) => f.id));
  const doFunc = funcionarios.filter((f) => nomes.has(norm(f.nome)));
  const cs = comprovantes.filter((c) => p.chave.includes(c.id) || (c.funcionario_id && ids.has(c.funcionario_id)) || (c.funcionarios_extra ?? []).some((x) => ids.has(x)) || nomes.has(norm(c.favorecido)) || desc.includes(norm(c.favorecido)));
  return { funcionarios: doFunc, comprovantes: cs };
}

export function DetalhePendencia({ pend, onClose, funcionarios, comprovantes, tomadorNome, tratativa }: {
  pend: Pendencia | null; onClose: () => void; funcionarios: Func[]; comprovantes: Comp[]; tomadorNome: (id: string | null) => string; tratativa: ReactNode;
}) {
  const r = pend ? relacionados(pend, funcionarios, comprovantes) : { funcionarios: [], comprovantes: [] };
  const somaF = r.funcionarios.reduce((s, f) => s + (f.liquido || 0), 0);
  const somaC = r.comprovantes.reduce((s, c) => s + (c.valor || 0), 0);
  return (
    <Sheet open={!!pend} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {pend && <>
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2"><Badge variant={pend.gravidade === "critica" ? "destructive" : "outline"}>{pend.gravidade === "critica" ? "Crítica" : "Aviso"}</Badge>{pend.tipo}</SheetTitle>
            <SheetDescription>{pend.descricao}{pend.esperado != null ? ` · esperado ${fmtBRL(pend.esperado)}` : ""}{pend.apurado != null ? ` · apurado ${fmtBRL(pend.apurado)}` : ""}</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4 text-sm">
            <section>
              <p className="mb-1 font-semibold">Linhas da folha ({r.funcionarios.length}){r.funcionarios.length ? ` · líquido ${fmtBRL(somaF)}` : ""}</p>
              {r.funcionarios.length ? <ul className="divide-y rounded-md border">{r.funcionarios.map((f) => (
                <li key={f.id} className="flex justify-between gap-2 p-2"><span>{f.nome}{f.matricula ? ` · mat. ${f.matricula}` : ""}<br /><span className="text-xs text-muted-foreground">{tomadorNome(f.tomador_id)}</span></span><span className="font-medium">{fmtBRL(f.liquido)}</span></li>
              ))}</ul> : <p className="text-muted-foreground">Nenhuma linha da folha ligada.</p>}
            </section>
            <section>
              <p className="mb-1 font-semibold">Comprovantes ({r.comprovantes.length}){r.comprovantes.length ? ` · total ${fmtBRL(somaC)}` : ""}</p>
              {r.comprovantes.length ? <ul className="divide-y rounded-md border">{r.comprovantes.map((c) => (
                <li key={c.id} className="flex justify-between gap-2 p-2"><span>{c.favorecido}<br /><span className="text-xs text-muted-foreground">{c.pago_em ? new Date(c.pago_em).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "sem data"} · {c.status}{c.pagina ? ` · pág. ${c.pagina}` : ""}</span></span><span className="font-medium">{fmtBRL(c.valor)}</span></li>
              ))}</ul> : <p className="text-muted-foreground">Nenhum comprovante encontrado para esta pendência.</p>}
            </section>
            <section className="rounded-md border p-3"><p className="mb-2 font-semibold">Tratativa</p>{tratativa}</section>
          </div>
        </>}
      </SheetContent>
    </Sheet>
  );
}
