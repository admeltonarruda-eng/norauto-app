import * as React from "react";

import { Columns3 } from "lucide-react";
import { cn } from "@/lib/utils";

const NUMERO = /^[-−+]?\s*(R\$\s*)?[-−]?[\d.,]+\s*(%|km|L|h|d|un)?$/i;

const Table = React.forwardRef<HTMLTableElement, React.HTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => {
    // Só visual: marca se há conteúdo escondido à esquerda/direita para mostrar a sombra e a dica.
    const box = React.useRef<HTMLDivElement>(null);
    const [lado, setLado] = React.useState({ esq: false, dir: false });
    React.useEffect(() => {
      const el = box.current;
      if (!el) return;
      const medir = () => {
        const esq = el.scrollLeft > 2;
        const dir = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
        setLado((a) => (a.esq === esq && a.dir === dir ? a : { esq, dir }));
      };
      medir();
      el.addEventListener("scroll", medir, { passive: true });
      const ro = new ResizeObserver(medir);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
      return () => { el.removeEventListener("scroll", medir); ro.disconnect(); };
    }, []);

    // Só visual: colunas de números alinhadas à direita e lista de colunas para mostrar/ocultar.
    const id = React.useId().replace(/:/g, "");
    const [cols, setCols] = React.useState<string[]>([]);
    const [ocultas, setOcultas] = React.useState<Set<number> | null>(null);
    const [menu, setMenu] = React.useState(false);
    React.useEffect(() => {
      const tabela = box.current?.querySelector("table");
      if (!tabela) return;
      const marcar = () => {
        const ths = [...tabela.querySelectorAll<HTMLTableCellElement>(":scope > thead > tr:last-child > th")];
        const nomes = ths.map((t, i) => (t.textContent ?? "").trim() || `Coluna ${i + 1}`);
        setCols((a) => (a.join("|") === nomes.join("|") ? a : nomes));
        const linhas = [...tabela.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr")].slice(0, 30);
        ths.forEach((th, i) => {
          let num = 0, total = 0;
          for (const tr of linhas) {
            const td = tr.children[i] as HTMLElement | undefined;
            const t = (td?.textContent ?? "").trim();
            if (!td || !t || t === "—" || t === "-") continue;
            total++;
            if (NUMERO.test(t)) num++;
          }
          const ehNum = total > 0 && num / total >= 0.8;
          th.toggleAttribute("data-num", ehNum);
          for (const tr of tabela.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr, :scope > tfoot > tr")) {
            (tr.children[i] as HTMLElement | undefined)?.toggleAttribute("data-num", ehNum);
          }
        });
      };
      marcar();
      const mo = new MutationObserver(() => requestAnimationFrame(marcar));
      mo.observe(tabela, { childList: true, subtree: true, characterData: true });
      return () => mo.disconnect();
    }, []);
    // No celular, começa só com as 4 primeiras colunas (e a última, se tiver botões).
    React.useEffect(() => {
      if (ocultas || cols.length <= 5) return;
      if (!matchMedia("(max-width: 47.99rem)").matches) { setOcultas(new Set()); return; }
      const ultimaTemBotao = !!box.current?.querySelector(":scope > table > tbody > tr > :last-child button");
      const s = new Set<number>();
      cols.forEach((_, i) => { if (i >= 4 && !(ultimaTemBotao && i === cols.length - 1)) s.add(i); });
      setOcultas(s);
    }, [cols, ocultas]);
    const esconder = ocultas ? [...ocultas] : [];
    const css = esconder.map((i) => `[data-tabela="${id}"] > table > * > tr > :nth-child(${i + 1})`).join(",");
    return (
      <div className="tabela-moldura relative w-full" data-tem-colunas={cols.length > 5 || undefined} data-rola-esq={lado.esq || undefined} data-rola-dir={lado.dir || undefined}>
        {css && <style>{`${css}{display:none}`}</style>}
        {cols.length > 5 && (
          <div className="tabela-colunas relative flex justify-end pb-1">
            <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground">
              <Columns3 className="h-3.5 w-3.5" />Colunas{esconder.length ? ` (${esconder.length} ocultas)` : ""}
            </button>
            {menu && (
              <div className="absolute right-0 top-full z-30 max-h-painel w-56 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
                {cols.map((c, i) => (
                  <label key={i} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-accent">
                    <input type="checkbox" checked={!ocultas?.has(i)}
                      onChange={() => setOcultas((o) => { const n = new Set(o ?? []); n.has(i) ? n.delete(i) : n.add(i); return n; })} />
                    <span className="truncate">{c}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        <div ref={box} data-tabela={id} className="tabela-rolavel relative w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
          <table ref={ref} className={cn("w-full caption-bottom text-sm", className)} {...props} />
        </div>
        {lado.dir && !lado.esq && (
          <span aria-hidden className="tabela-dica pointer-events-none absolute bottom-1 right-2 z-20 rounded-full bg-primary px-2 py-0.5 text-3xs font-semibold text-primary-foreground shadow-sm">
            Arraste para ver mais →
          </span>
        )}
      </div>
    );
  },
);

Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props} />
));
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)}
    {...props}
  />
));
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        "border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted",
        className,
      )}
      {...props}
    />
  ),
);
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-9 px-2 text-left align-middle text-xs font-semibold text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className,
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "px-2 py-1.5 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className,
    )}
    {...props}
  />
));
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption ref={ref} className={cn("mt-4 text-sm text-muted-foreground", className)} {...props} />
));
TableCaption.displayName = "TableCaption";

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
