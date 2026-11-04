import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { exportToExcel, exportToPDF, type ExportColumn, type ClienteRef } from "@/lib/export-report";

type Props = {
  filename: string;
  title: string;
  columns: ExportColumn[];
  rows: any[];
  disabled?: boolean;
  /** Cliente do relatório — logo à direita (Norauto sempre à esquerda). */
  cliente?: ClienteRef | null;
};

export function ExportMenu({ filename, title, columns, rows, disabled, cliente }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled || rows.length === 0}>
          <Download className="mr-1 h-4 w-4" /> Exportar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => exportToExcel(filename, columns, rows)}>
          <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => exportToPDF(filename, title, columns, rows, { cliente })}>
          <FileText className="mr-2 h-4 w-4" /> PDF (.pdf)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
