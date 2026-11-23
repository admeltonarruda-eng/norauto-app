import { useEffect, useMemo, useState } from "react";
import { ChevronsUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

let cache: Promise<[string, string][]> | null = null;
const carregar = () => (cache ??= fetch("/cid10.json").then((r) => r.json() as Promise<[string, string][]>));
const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista suspensa da CID-10 completa (DATASUS, 14 mil códigos) com busca por código ou nome. */
export function CidSelect({ value, onChange }: { value: { codigo: string; descricao: string } | null; onChange: (v: { codigo: string; descricao: string } | null) => void }) {
  const [aberto, setAberto] = useState(false), [busca, setBusca] = useState(""), [lista, setLista] = useState<[string, string][]>([]);
  useEffect(() => { if (aberto && !lista.length) void carregar().then(setLista); }, [aberto, lista.length]);
  const achados = useMemo(() => {
    const q = sem(busca.trim()).replace(/\./g, ""); if (!q) return lista.slice(0, 50);
    return lista.filter(([c, d]) => c.replace(".", "").toLowerCase().startsWith(q) || sem(d).includes(q)).slice(0, 50);
  }, [busca, lista]);
  return (
    <div className="flex gap-1">
      <Popover open={aberto} onOpenChange={setAberto}>
        <PopoverTrigger asChild><Button variant="outline" role="combobox" className="w-full justify-between font-normal"><span className="truncate">{value ? `${value.codigo} · ${value.descricao}` : "Buscar CID por código ou nome…"}</span><ChevronsUpDown className="h-4 w-4 opacity-50" /></Button></PopoverTrigger>
        <PopoverContent className="w-[min(92vw,28rem)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Ex.: J11 ou gripe" value={busca} onValueChange={setBusca} />
            <CommandList>
              <CommandEmpty>{lista.length ? "Nenhum CID encontrado." : "Carregando a lista…"}</CommandEmpty>
              {achados.map(([c, d]) => <CommandItem key={c} value={c} onSelect={() => { onChange({ codigo: c, descricao: d }); setAberto(false); }}><span className="w-14 shrink-0 font-mono">{c}</span>{d}</CommandItem>)}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && <Button size="icon" variant="ghost" aria-label="Tirar CID" onClick={() => onChange(null)}><X className="h-4 w-4" /></Button>}
    </div>
  );
}
