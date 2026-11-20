import { Search, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

type Opcao = { value: string; label: string };
/** Garante a opção "Todos" (valor vazio) quando a tela não trouxe uma — vazio = sem filtro. */
const comTodos = (o: Opcao[], rotulo: string) => (o.some((x) => x.value === "" || /^tod/i.test(x.label)) ? o : [{ value: "", label: `Todos (${rotulo.toLowerCase()})` }, ...o]);
/** Barra de filtros padrão: busca, período, status e responsável (cada um opcional) + filtros extras.
 *  Só controla estado de tela — a filtragem continua na própria tela. "Limpar" fica sempre visível. */
export function FilterBar({ busca, periodo, status, responsavel, extras, ativos, onLimpar }: {
  busca?: { value: string; onChange: (v: string) => void; placeholder?: string };
  periodo?: { de: string; ate: string; onChange: (de: string, ate: string) => void };
  status?: { value: string; onChange: (v: string) => void; opcoes: Opcao[]; rotulo?: string };
  responsavel?: { value: string; onChange: (v: string) => void; opcoes: Opcao[]; rotulo?: string };
  extras?: ReactNode; ativos: number; onLimpar: () => void;
}) {
  return (
    <div role="search" className="flex flex-wrap items-end gap-2">
      {busca && (
        <label className="relative w-full sm:w-64">
          <span className="sr-only">Buscar</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input className="pl-8" placeholder={busca.placeholder ?? "Buscar"} value={busca.value} onChange={(e) => busca.onChange(e.target.value)} />
        </label>
      )}
      {periodo && (
        <div className="flex items-center gap-1">
          <Input type="date" aria-label="Data inicial" className="w-40" value={periodo.de} onChange={(e) => periodo.onChange(e.target.value, periodo.ate)} />
          <span className="text-xs text-muted-foreground">até</span>
          <Input type="date" aria-label="Data final" className="w-40" value={periodo.ate} onChange={(e) => periodo.onChange(periodo.de, e.target.value)} />
        </div>
      )}
      {status && <NativeSelect aria-label={status.rotulo ?? "Status"} className="w-44" value={status.value} onChange={(e) => status.onChange(e.target.value)}>{comTodos(status.opcoes, status.rotulo ?? "Status").map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect>}
      {responsavel && <NativeSelect aria-label={responsavel.rotulo ?? "Responsável"} className="w-44" value={responsavel.value} onChange={(e) => responsavel.onChange(e.target.value)}>{comTodos(responsavel.opcoes, responsavel.rotulo ?? "Responsável").map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect>}
      {extras}
      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-muted-foreground" aria-live="polite">{ativos ? `${ativos} filtro${ativos > 1 ? "s" : ""} ativo${ativos > 1 ? "s" : ""}` : "Sem filtros"}</span>
        <Button size="sm" variant="ghost" onClick={onLimpar} disabled={!ativos}><X className="mr-1 h-3.5 w-3.5" />Limpar</Button>
      </div>
    </div>
  );
}
