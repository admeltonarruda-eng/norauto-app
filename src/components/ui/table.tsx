import * as React from "react";

import { cn } from "@/lib/utils";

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
    return (
      <div className="tabela-moldura relative w-full" data-rola-esq={lado.esq || undefined} data-rola-dir={lado.dir || undefined}>
        <div ref={box} className="tabela-rolavel relative w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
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
      "h-10 px-2 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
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
      "p-2 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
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
