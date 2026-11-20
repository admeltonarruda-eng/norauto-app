import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Download, FileSpreadsheet, FileText, FileType } from "lucide-react";
import type { ExportColumn, ClienteRef } from "@/lib/export-report";
import { exportarDados, type FormatoExport } from "@/lib/exportar-dados";

type Props = {
  filename: string;
  title: string;
  columns: ExportColumn[];
  rows: any[];
  disabled?: boolean;
  /** Cliente do relatório — logo à direita (Norauto sempre à esquerda). */
  cliente?: ClienteRef | null;
};

/** Menu único de exportação: recorte da tela (linhas e ordem recebidas, colunas visíveis), Excel/PDF/CSV. */
export function ExportMenu({ filename, title, columns, rows, disabled, cliente }: Props) {
  const [ocultas, setOcultas] = useState(false);
  const temOcultas = columns.some((c) => c.oculta);
  const ir = (formato: FormatoExport) => exportarDados({
    assunto: filename, titulo: title, formato, cliente, linhas: rows, incluirOcultas: ocultas,
    colunas: columns.map((c) => ({ titulo: c.header, chave: c.key, tipo: c.tipo, oculta: c.oculta, alinhamento: c.align })),
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled || rows.length === 0}>
          <Download className="mr-1 h-4 w-4" /> Exportar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => ir("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" /> Excel (.xlsx)</DropdownMenuItem>
        <DropdownMenuItem onClick={() => ir("pdf")}><FileText className="mr-2 h-4 w-4" /> PDF (.pdf)</DropdownMenuItem>
        <DropdownMenuItem onClick={() => ir("csv")}><FileType className="mr-2 h-4 w-4" /> CSV (.csv)</DropdownMenuItem>
        {temOcultas && (<><DropdownMenuSeparator /><DropdownMenuCheckboxItem checked={ocultas} onCheckedChange={(v) => setOcultas(!!v)} onSelect={(e) => e.preventDefault()}>Incluir colunas ocultas</DropdownMenuCheckboxItem></>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
