import { Building2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFilial } from "@/hooks/use-filial";

const TODAS = "__todas__";

/** Seletor de filial no topo: a matriz alterna entre todos os CNPJs e um só; filial com 1 acesso vê o nome fixo. */
export function FilialSwitcher() {
  const { carregando, master, permitidas, ativa, trocar } = useFilial();
  if (carregando) return null;
  if (!master && permitidas.length === 0) {
    return <span className="hidden rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground sm:inline">Sem filial liberada</span>;
  }
  if (!master && permitidas.length === 1) {
    return (
      <span className="hidden items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs sm:flex">
        <Building2 className="h-3.5 w-3.5 text-primary" />{permitidas[0].nome}
      </span>
    );
  }
  return (
    <Select value={ativa?.id ?? TODAS} onValueChange={(v) => trocar(v === TODAS ? null : v)}>
      <SelectTrigger className="h-8 w-auto max-w-56 gap-1.5 text-xs" aria-label="Filial">
        <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODAS}>{master ? "Todas as filiais" : "Todas as minhas filiais"}</SelectItem>
        {permitidas.map((f) => (
          <SelectItem key={f.id} value={f.id}>{f.is_matriz ? `Só ${f.nome} (CNPJ da matriz)` : `Só ${f.nome}`}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
