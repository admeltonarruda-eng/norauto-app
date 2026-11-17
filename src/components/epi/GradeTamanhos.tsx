import { Card } from "@/components/ui/card";
import { gradeTamanhos, TAMANHO_TIPO_LABEL } from "@/lib/epi";
import { useColabsEpi, useTamanhosEpi } from "./dados";

/** Quantos colaboradores ativos usam cada tamanho (base para a compra de uniformes). */
export function GradeTamanhos() {
  const colabs = useColabsEpi();
  const tam = useTamanhosEpi();
  if (!colabs.data || !tam.data) return null;
  const tipos = ["camisa", "calca", "calcado", "luva"] as const;
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-semibold">Grade de tamanhos da equipe ativa</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tipos.map((t) => {
          const { grade, sem } = gradeTamanhos(colabs.data, tam.data, t);
          return (
            <div key={t} className="rounded-md border p-2">
              <p className="text-xs font-medium text-muted-foreground">{TAMANHO_TIPO_LABEL[t]}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {grade.map(([k, n]) => <span key={k} className="rounded bg-muted px-1.5 py-0.5 text-xs"><b>{k}</b> × {n}</span>)}
                {!grade.length && <span className="text-xs text-muted-foreground">Nenhum tamanho informado.</span>}
              </div>
              {sem > 0 && <p className="mt-1 text-xs text-warning-foreground">{sem} sem tamanho</p>}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
