import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl } from "@/lib/panel-filters";
import type { NorautoBmm } from "@/lib/norauto-bmm-pdf";

const num = (v: string) => { const n = Number(v.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const iso = /^\d{4}-\d{2}-\d{2}$/;

/** Mostra os dados lidos do BMM e permite corrigir campos inválidos antes de lançar. O servidor reconfere tudo ao salvar. */
export function PreviaBmmDialog({ bmm, disabled, onSalvar }: { bmm: NorautoBmm; disabled?: boolean; onSalvar: (b: NorautoBmm) => void }) {
  const [aberto, setAberto] = useState(false);
  const [d, setD] = useState<NorautoBmm>(bmm);
  const abrir = () => { setD(bmm); setAberto(true); };
  const soma = d.itens.reduce((s, i) => s + (i.total || 0), 0);
  const erros: string[] = [];
  if (!d.bmNumero.trim()) erros.push("Número do BM vazio.");
  if (!d.periodoInicio || !iso.test(d.periodoInicio)) erros.push("Início do período inválido.");
  if (!d.periodoFim || !iso.test(d.periodoFim)) erros.push("Fim do período inválido.");
  if (d.periodoInicio && d.periodoFim && d.periodoInicio > d.periodoFim) erros.push("Início do período depois do fim.");
  d.itens.forEach((i, k) => {
    if (!(i.quantidade > 0)) erros.push(`Item ${k + 1}: quantidade inválida.`);
    if (!(i.valorUnitario >= 0)) erros.push(`Item ${k + 1}: valor unitário inválido.`);
    if (Math.abs(i.quantidade * i.valorUnitario - i.total) > 0.05) erros.push(`Item ${k + 1}: quantidade × unitário (${brl(i.quantidade * i.valorUnitario)}) difere do total (${brl(i.total)}).`);
  });
  if (d.totalBm != null && Math.abs(d.totalBm - soma) > 0.05) erros.push(`Total do BM (${brl(d.totalBm)}) difere da soma dos itens (${brl(soma)}).`);
  const item = (k: number, campo: "quantidade" | "valorUnitario" | "total", v: string) =>
    setD((x) => ({ ...x, itens: x.itens.map((i, j) => (j === k ? { ...i, [campo]: num(v) } : i)) }));

  return (
    <>
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={abrir} disabled={disabled}><Eye className="mr-1 h-3.5 w-3.5" />Prévia / corrigir</Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Prévia do BMM {bmm.bmNumero}</DialogTitle>
            <DialogDescription>Confira os dados lidos do PDF. Corrija o que estiver errado; o lançamento é conferido de novo ao salvar.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="text-xs">Contrato</Label><Input value={d.numeroContrato} onChange={(e) => setD({ ...d, numeroContrato: e.target.value })} /></div>
            <div><Label className="text-xs">CNPJ</Label><Input value={d.cnpj} onChange={(e) => setD({ ...d, cnpj: e.target.value })} /></div>
            <div><Label className="text-xs">Nº do BM</Label><Input value={d.bmNumero} onChange={(e) => setD({ ...d, bmNumero: e.target.value })} /></div>
            <div><Label className="text-xs">Mês de execução</Label><Input value={d.mesExecucao} onChange={(e) => setD({ ...d, mesExecucao: e.target.value })} /></div>
            <div><Label className="text-xs">Início do período</Label><Input type="date" value={d.periodoInicio ?? ""} onChange={(e) => setD({ ...d, periodoInicio: e.target.value || null })} /></div>
            <div><Label className="text-xs">Fim do período</Label><Input type="date" value={d.periodoFim ?? ""} onChange={(e) => setD({ ...d, periodoFim: e.target.value || null })} /></div>
            <div><Label className="text-xs">Total do BM</Label><Input inputMode="decimal" defaultValue={d.totalBm ?? ""} onBlur={(e) => setD({ ...d, totalBm: e.target.value ? num(e.target.value) : null })} /></div>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Descrição</TableHead><TableHead>Placa</TableHead><TableHead className="w-24">Qtd.</TableHead><TableHead className="w-28">Unitário</TableHead><TableHead className="w-28">Total</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.itens.map((i, k) => (
                  <TableRow key={k}>
                    <TableCell className="text-xs">{i.descricao}</TableCell>
                    <TableCell className="text-xs">{i.placa ?? "—"}</TableCell>
                    <TableCell><Input className="h-8" inputMode="decimal" defaultValue={String(i.quantidade).replace(".", ",")} onBlur={(e) => item(k, "quantidade", e.target.value)} /></TableCell>
                    <TableCell><Input className="h-8" inputMode="decimal" defaultValue={String(i.valorUnitario).replace(".", ",")} onBlur={(e) => item(k, "valorUnitario", e.target.value)} /></TableCell>
                    <TableCell><Input className="h-8" inputMode="decimal" defaultValue={String(i.total).replace(".", ",")} onBlur={(e) => item(k, "total", e.target.value)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="text-sm">Soma dos itens: <strong>{brl(soma)}</strong></div>
          {erros.length > 0 && <ul className="space-y-0.5 text-xs text-destructive">{erros.map((x) => <li key={x}>• {x}</li>)}</ul>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button disabled={erros.length > 0} onClick={() => { onSalvar(d); setAberto(false); }}>Usar estes dados</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
