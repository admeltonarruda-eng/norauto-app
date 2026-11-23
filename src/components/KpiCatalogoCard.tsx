import { Card } from '@/components/ui/card';
import { KPI_CATALOGO } from '@/lib/kpi-catalogo';

/** Ficha de cada indicador: como é calculado, de onde vem, meta, frequência e dono. */
export function KpiCatalogoCard() {
  return (
    <Card className="p-4">
      <details>
        <summary className="cursor-pointer text-base font-semibold">Como cada indicador é calculado (fórmula, fonte, meta e responsável)</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-2">Indicador</th><th className="pr-2">Fórmula</th><th className="pr-2">Fonte</th><th className="pr-2">Meta</th><th className="pr-2">Frequência</th><th>Responsável</th></tr></thead>
            <tbody>{KPI_CATALOGO.map((k) => (
              <tr key={k.kpi} className="border-t align-top"><td className="py-1 pr-2 font-medium">{k.kpi}</td><td className="pr-2">{k.formula}</td><td className="pr-2">{k.fonte}</td><td className="pr-2">{k.meta}</td><td className="pr-2">{k.frequencia}</td><td>{k.responsavel}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}
