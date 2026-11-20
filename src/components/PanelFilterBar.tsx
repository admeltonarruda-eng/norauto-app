import { X } from "lucide-react";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import type { PanelFilters } from "@/lib/panel-filters";

export interface FilterOption { value: string; label: string }

const sel = "h-9 rounded-md border bg-background px-3 text-sm";

/** Barra de filtros comum aos painéis. Os valores ficam no endereço da página. */
export function PanelFilterBar({
  value,
  onChange,
  ufs = [],
  empresas = [],
  responsaveis = [],
  clientes = [],
  competencias,
}: {
  value: PanelFilters;
  onChange: (next: PanelFilters) => void;
  ufs?: FilterOption[];
  empresas?: FilterOption[];
  responsaveis?: FilterOption[];
  clientes?: FilterOption[];
  competencias?: FilterOption[];
}) {
  const set = (k: keyof PanelFilters, v: string) => onChange({ ...value, [k]: v || undefined });
  const ativos = (Object.keys(value) as (keyof PanelFilters)[]).filter((k) => k !== "competencia" && value[k]).length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {competencias && (
        <NativeSelect className={sel} aria-label="Mês" value={value.competencia ?? ""} onChange={(e) => set("competencia", e.target.value)}>
          {competencias.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect>
      )}
      {ufs.length > 0 && (
        <NativeSelect className={sel} aria-label="Estado" value={value.uf ?? ""} onChange={(e) => set("uf", e.target.value)}>
          <option value="">Todos os estados</option>
          {ufs.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect>
      )}
      {empresas.length > 0 && (
        <NativeSelect className={sel} aria-label="Empresa Norauto" value={value.empresa ?? ""} onChange={(e) => set("empresa", e.target.value)}>
          <option value="">Todas as empresas</option>
          {empresas.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect>
      )}
      {responsaveis.length > 0 && (
        <NativeSelect className={sel} aria-label="Responsável" value={value.responsavel ?? ""} onChange={(e) => set("responsavel", e.target.value)}>
          <option value="">Todos os responsáveis</option>
          {responsaveis.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect>
      )}
      {clientes.length > 0 && (
        <NativeSelect className={`${sel} max-w-[220px]`} aria-label="Cliente" value={value.cliente ?? ""} onChange={(e) => set("cliente", e.target.value)}>
          <option value="">Todos os clientes</option>
          {clientes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect>
      )}
      {ativos > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onChange({ competencia: value.competencia })}>
          <X className="mr-1 h-3.5 w-3.5" />Limpar filtros
        </Button>
      )}
    </div>
  );
}
