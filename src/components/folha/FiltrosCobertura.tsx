import { NativeSelect } from "@/components/ui/native-select";
import { useMesFolha, fmtMes, type Competencia } from "./dados";
import type { useFilial } from "@/hooks/use-filial";

export function FiltrosCobertura({ competencias, empresas, filial }: {
  competencias: Competencia[]; empresas: string[]; filial: ReturnType<typeof useFilial>;
}) {
  const { mes, setMes } = useMesFolha();
  const meses = [...new Set(competencias.filter(c => empresas.includes(c.empresa)).map(c => c.competencia.slice(0, 7)))].sort().reverse();
  return <section aria-label="Filtros da cobertura" className="flex min-w-0 flex-wrap items-end gap-3 border-b pb-4">
    <label className="min-w-0 space-y-1 text-sm">Competência disponível
      <NativeSelect aria-label="Competência da cobertura" className="block w-full" value={mes} onChange={e => setMes(e.target.value)}>
        {!meses.includes(mes) && <option value={mes}>{fmtMes(mes)} · sem folha neste recorte</option>}
        {meses.map(m => <option key={m} value={m}>{fmtMes(m)}</option>)}
      </NativeSelect>
    </label>
    <label className="min-w-0 max-w-full space-y-1 text-sm">Filial
      <NativeSelect aria-label="Filial da cobertura" className="block w-full max-w-full" value={filial.ativa?.id ?? ""} disabled={filial.carregando} onChange={e => void filial.trocar(e.target.value || null)}>
        <option value="">Todas as filiais autorizadas</option>
        {filial.permitidas.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
      </NativeSelect>
    </label>
    <p className="text-xs text-muted-foreground">Competência e filial acompanham os seletores do sistema.</p>
  </section>;
}