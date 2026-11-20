import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { ExportMenu } from "@/components/ExportMenu";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { EstadoDados } from "./Estados";

export type Coluna<T> = {
  id: string; titulo: string;
  /** Conteúdo da célula (igual ao que a tela já mostra). */
  celula: (l: T) => ReactNode;
  /** Valor para ordenar e exportar; sem ele a coluna não ordena. */
  valor?: (l: T) => string | number | null | undefined;
  numero?: boolean; className?: string;
};

/** Tabela padrão: alinhamento (texto à esquerda, número à direita), ordenação por clique, paginação de 50,
 *  contagem total, exportação do recorte visível (linhas filtradas na ordem atual) e estados padrão.
 *  Não busca nem filtra dados: recebe a lista pronta da tela. */
export function DataTable<T>({ linhas, colunas, chave, ordemInicial, porPagina = 50, exportar, carregando, error, onRetry, semPermissao, textoVazio, dicaVazio, rodape, className }: {
  linhas: readonly T[]; colunas: Coluna<T>[]; chave: (l: T) => string;
  /** Sem `ordemInicial` a ordem recebida da tela é mantida. */
  ordemInicial?: { coluna: string; direcao: "asc" | "desc" };
  porPagina?: number; exportar?: { arquivo: string; titulo: string };
  carregando?: boolean; error?: unknown; onRetry?: () => void; semPermissao?: boolean;
  textoVazio?: string; dicaVazio?: string; rodape?: ReactNode; className?: string;
}) {
  const [ordem, setOrdem] = useState(ordemInicial ?? null);
  const ordenadas = useMemo(() => {
    const col = ordem && colunas.find((c) => c.id === ordem.coluna);
    if (!ordem || !col?.valor) return linhas;
    const f = col.valor, s = ordem.direcao === "asc" ? 1 : -1;
    return [...linhas].sort((a, b) => {
      const x = f(a), y = f(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true })) * s;
    });
  }, [linhas, colunas, ordem]);
  const pag = usePaginacao(ordenadas, porPagina);
  const alternar = (id: string) => setOrdem((o) => (o?.coluna === id ? (o.direcao === "asc" ? { coluna: id, direcao: "desc" } : null) : { coluna: id, direcao: "asc" }));
  const exp = exportar && {
    columns: colunas.filter((c) => c.valor).map((c) => ({ header: c.titulo, key: c.id, align: c.numero ? "right" as const : "left" as const })),
    rows: ordenadas.map((l) => Object.fromEntries(colunas.filter((c) => c.valor).map((c) => [c.id, c.valor!(l) ?? "—"]))),
  };
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span aria-live="polite">{carregando || error ? "" : `${linhas.length.toLocaleString("pt-BR")} registro${linhas.length === 1 ? "" : "s"}`}</span>
        {exp && <ExportMenu filename={exportar.arquivo} title={exportar.titulo} columns={exp.columns} rows={exp.rows} />}
      </div>
      <EstadoDados semPermissao={semPermissao} error={error} carregando={carregando} vazio={!linhas.length} onRetry={onRetry} textoVazio={textoVazio} dicaVazio={dicaVazio}>
        <Table>
          <TableHeader><TableRow>{colunas.map((c) => {
            const ativa = ordem?.coluna === c.id; const Icone = !ativa ? ArrowUpDown : ordem.direcao === "asc" ? ArrowUp : ArrowDown;
            return (
              <TableHead key={c.id} className={cn(c.numero && "text-right", c.className)} aria-sort={ativa ? (ordem.direcao === "asc" ? "ascending" : "descending") : undefined}>
                {c.valor ? <button type="button" onClick={() => alternar(c.id)} className={cn("inline-flex items-center gap-1 hover:text-foreground", c.numero && "flex-row-reverse")}>{c.titulo}<Icone className={cn("h-3 w-3", !ativa && "opacity-40")} aria-hidden /></button> : c.titulo}
              </TableHead>
            );
          })}</TableRow></TableHeader>
          <TableBody>{pag.itens.map((l) => (
            <TableRow key={chave(l)}>{colunas.map((c) => <TableCell key={c.id} className={cn(c.numero && "text-right font-mono tabular-nums", c.className)}>{c.celula(l)}</TableCell>)}</TableRow>
          ))}</TableBody>
        </Table>
        <Paginacao {...pag} />
      </EstadoDados>
      {rodape}
    </div>
  );
}
