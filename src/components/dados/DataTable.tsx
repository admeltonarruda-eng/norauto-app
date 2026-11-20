import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { ExportMenu } from "@/components/ExportMenu";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EstadoDados } from "./Estados";
import { BotaoAcao, useAcoesPermitidas, type AcaoModulo } from "./Acoes";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { dividirColunas } from "@/lib/tabelas-padrao";
import { VisoesSalvas, type Estado } from "./VisoesSalvas";

export type Coluna<T> = {
  id: string; titulo: string;
  /** Conteúdo da célula (igual ao que a tela já mostra). */
  celula: (l: T) => ReactNode;
  /** Valor para ordenar e exportar; sem ele a coluna não ordena. */
  valor?: (l: T) => string | number | null | undefined;
  numero?: boolean; className?: string;
  /** Mostra só no painel de detalhe (colunas densas). Acima de 7 colunas o excedente também vai para o detalhe. */
  detalhe?: boolean;
};

/** Tabela padrão: alinhamento (texto à esquerda, número à direita), ordenação por clique, paginação de 50,
 *  contagem total, exportação do recorte visível (linhas filtradas na ordem atual) e estados padrão.
 *  Não busca nem filtra dados: recebe a lista pronta da tela. */
export function DataTable<T>({ linhas, colunas, chave, ordemInicial, porPagina = 50, exportar, carregando, error, onRetry, semPermissao, textoVazio, dicaVazio, rodape, className, acoesLinha, acoesLote, visoes, tituloDetalhe }: {
  linhas: readonly T[]; colunas: Coluna<T>[]; chave: (l: T) => string;
  /** Sem `ordemInicial` a ordem recebida da tela é mantida. */
  ordemInicial?: { coluna: string; direcao: "asc" | "desc" };
  porPagina?: number; exportar?: { arquivo: string; titulo: string };
  carregando?: boolean; error?: unknown; onRetry?: () => void; semPermissao?: boolean;
  textoVazio?: string; dicaVazio?: string; rodape?: ReactNode; className?: string;
  /** Ações por linha (aparecem só as que o perfil permite). */
  acoesLinha?: (l: T) => AcaoModulo[];
  /** Ações em lote sobre as linhas marcadas; a seleção só aparece se o perfil puder executar alguma. */
  acoesLote?: (selecionadas: T[]) => AcaoModulo[];
  /** Visões salvas: `id` único da tabela, estado atual dos filtros da tela e como reaplicá-lo. A ordem da tabela entra junto. */
  visoes?: { id: string; estado: Estado; aplicar: (e: Estado) => void };
  tituloDetalhe?: (l: T) => string;
}) {
  const { visiveis, detalhe } = dividirColunas(colunas);
  const [aberta, setAberta] = useState<T | null>(null);
  const { permitido, modo } = useAcoesPermitidas();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const loteVisivel = !!acoesLote && acoesLote([]).some((a) => permitido(a) || modo(a) === "bloquear");
  const selecionadas = loteVisivel ? linhas.filter((l) => sel.has(chave(l))) : [];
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
    columns: colunas.filter((c) => c.valor).map((c) => ({ header: c.titulo, key: c.id, align: c.numero ? "right" as const : "left" as const, ...(c.numero ? { tipo: "numero" as const } : {}) })),
    rows: ordenadas.map((l) => Object.fromEntries(colunas.filter((c) => c.valor).map((c) => [c.id, c.valor!(l) ?? null]))),
  };
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span aria-live="polite">{carregando || error ? "" : `${linhas.length.toLocaleString("pt-BR")} registro${linhas.length === 1 ? "" : "s"}`}</span>
        {selecionadas.length > 0 && acoesLote && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{selecionadas.length} selecionada{selecionadas.length > 1 ? "s" : ""}</span>
            {acoesLote(selecionadas).map((a) => <BotaoAcao key={a.id} acao={{ ...a, onClick: async () => { await a.onClick(); setSel(new Set()); } }} />)}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
        {visoes && <VisoesSalvas tabela={visoes.id} estado={{ ...visoes.estado, __ordem: ordem }} aplicar={(e) => { const { __ordem, ...resto } = e; setOrdem((__ordem as typeof ordem) ?? ordemInicial ?? null); visoes.aplicar(resto); }} />}
        {exp && <ExportMenu filename={exportar.arquivo} title={exportar.titulo} columns={exp.columns} rows={exp.rows} />}
        </div>
      </div>
      <EstadoDados semPermissao={semPermissao} error={error} carregando={carregando} vazio={!linhas.length} onRetry={onRetry} textoVazio={textoVazio} dicaVazio={dicaVazio}>
        <Table>
          <TableHeader><TableRow>{loteVisivel && <TableHead className="w-8"><Checkbox aria-label="Selecionar página" checked={pag.itens.length > 0 && pag.itens.every((l) => sel.has(chave(l)))} onCheckedChange={(v) => setSel((s) => { const n = new Set(s); pag.itens.forEach((l) => (v ? n.add(chave(l)) : n.delete(chave(l)))); return n; })} /></TableHead>}{visiveis.map((c) => {
            const ativa = ordem?.coluna === c.id; const Icone = !ativa ? ArrowUpDown : ordem.direcao === "asc" ? ArrowUp : ArrowDown;
            return (
              <TableHead key={c.id} className={cn(c.numero && "text-right", c.className)} aria-sort={ativa ? (ordem.direcao === "asc" ? "ascending" : "descending") : undefined}>
                {c.valor ? <button type="button" onClick={() => alternar(c.id)} className={cn("inline-flex items-center gap-1 hover:text-foreground", c.numero && "flex-row-reverse")}>{c.titulo}<Icone className={cn("h-3 w-3", !ativa && "opacity-40")} aria-hidden /></button> : c.titulo}
              </TableHead>
            );
          })}{(acoesLinha || detalhe.length > 0) && <TableHead className="text-right">Ações</TableHead>}</TableRow></TableHeader>
          <TableBody>{pag.itens.map((l) => (
            <TableRow key={chave(l)} data-state={sel.has(chave(l)) ? "selected" : undefined}>
              {loteVisivel && <TableCell><Checkbox aria-label="Selecionar linha" checked={sel.has(chave(l))} onCheckedChange={(v) => setSel((s) => { const n = new Set(s); if (v) n.add(chave(l)); else n.delete(chave(l)); return n; })} /></TableCell>}
              {visiveis.map((c) => <TableCell key={c.id} className={cn(c.numero && "text-right font-mono tabular-nums", c.className)}>{c.celula(l)}</TableCell>)}
              {(acoesLinha || detalhe.length > 0) && <TableCell className="text-right"><div className="flex justify-end gap-1">{acoesLinha?.(l).map((a) => <BotaoAcao key={a.id} acao={a} />)}{detalhe.length > 0 && <Button size="sm" variant="ghost" onClick={() => setAberta(l)}>Detalhes</Button>}</div></TableCell>}
            </TableRow>
          ))}</TableBody>
        </Table>
        <Paginacao {...pag} />
      </EstadoDados>
      {rodape}
      <Sheet open={!!aberta} onOpenChange={(v) => !v && setAberta(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader><SheetTitle>{aberta && tituloDetalhe ? tituloDetalhe(aberta) : "Detalhes"}</SheetTitle></SheetHeader>
          {aberta && <dl className="mt-4 space-y-3 text-sm">{[...visiveis, ...detalhe].map((c) => (
            <div key={c.id} className="grid grid-cols-[8rem_1fr] gap-2 border-b pb-2"><dt className="text-muted-foreground">{c.titulo}</dt><dd className={cn(c.numero && "text-right font-mono tabular-nums")}>{c.celula(aberta)}</dd></div>
          ))}</dl>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
