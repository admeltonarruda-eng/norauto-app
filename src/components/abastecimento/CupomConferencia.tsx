import { useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { readBmFile } from "@/lib/bm-file-reader";
import { conferirCupomAbastecimento, type ConferenciaCupom } from "@/lib/abastecimento-auditoria.functions";

const dataHoraBR = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Envio do cupom do posto (foto ou PDF) + comparação + explicação da IA sobre o que diverge e o que conferir.
 *  Com alertaId a conferência fica salva no alerta; só com abastecimentoId é uma consulta. */
export function CupomConferencia({ alertaId, abastecimentoId, conf, onResultado }: {
  alertaId?: string; abastecimentoId?: string; conf: ConferenciaCupom | null; onResultado: (c: ConferenciaCupom) => void;
}) {
  const conferir = useServerFn(conferirCupomAbastecimento);
  const [busy, setBusy] = useState(false);
  const enviar = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const c = await readBmFile(file);
      const r = await conferir({ data: { alertaId, abastecimentoId, fileName: file.name, text: c.text, images: c.images } });
      toast[r.divergencias ? "warning" : "success"](r.divergencias ? `${r.divergencias} divergência(s) entre cupom e lançamento` : "Cupom confere com o lançamento");
      onResultado(r);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao ler o cupom."); }
    finally { setBusy(false); }
  };
  const itens = conf?.analise?.itens ?? [];
  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold">Cupom do posto</div>
        <label className="inline-flex cursor-pointer items-center">
          <input type="file" accept="image/*,application/pdf" className="hidden" disabled={busy} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ""; }} />
          <span className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">{busy ? "Lendo e analisando o cupom…" : conf ? "Enviar outro cupom" : "Enviar cupom (foto ou PDF)"}</span>
        </label>
      </div>
      {!conf ? (
        <p className="text-xs text-muted-foreground">A IA lê o cupom, compara placa, data, litros, valor, preço por litro, km e combustível com o lançamento, explica cada divergência e indica o que conferir. O lançamento não é alterado.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Arquivo {conf.arquivo} · conferido em {dataHoraBR(conf.conferido_em)} · {conf.divergencias ? <span className="font-semibold text-destructive">{conf.divergencias} divergência(s)</span> : "sem divergências"}
            {conf.salvo === false && " · consulta não salva (para guardar no histórico, envie o cupom dentro de um alerta)"}
          </p>
          {!conf.legivel && <p className="text-xs font-semibold text-destructive">A IA indicou que o documento está ilegível ou não parece um cupom de abastecimento.</p>}

          {conf.analise && (
            <div className="space-y-2 rounded-md border bg-muted/40 p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Explicação das divergências (IA)</div>
              {conf.analiseErro && <p className="text-xs text-destructive">{conf.analiseErro}</p>}
              {conf.analise.resumo && <p className="text-sm">{conf.analise.resumo}</p>}
              {itens.length > 0 && (
                <>
                  <div className="text-xs font-semibold">Dados que precisam de conferência</div>
                  <ul className="space-y-2">
                    {itens.map((it) => (
                      <li key={it.campo} className="rounded-md border bg-background p-2 text-xs">
                        <div className="mb-1 flex items-center gap-2">
                          <Badge variant={it.prioridade === "alta" ? "destructive" : "secondary"}>{it.prioridade === "alta" ? "Conferir primeiro" : "Conferir"}</Badge>
                          <span className="font-semibold">{it.campo}</span>
                        </div>
                        <p>{it.explicacao}</p>
                        {it.causas.length > 0 && <p className="mt-1 text-muted-foreground">Causas prováveis: {it.causas.join("; ")}</p>}
                        {it.como_conferir && <p className="mt-1"><span className="font-semibold">Como conferir:</span> {it.como_conferir}</p>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          <Table>
            <TableHeader><TableRow><TableHead>Campo</TableHead><TableHead>Cupom</TableHead><TableHead>Lançamento</TableHead><TableHead>Resultado</TableHead></TableRow></TableHeader>
            <TableBody>{conf.comparacao.map((c) => (
              <TableRow key={c.campo} className={c.status === "divergente" ? "bg-destructive/10" : ""}>
                <TableCell className="text-xs font-medium">{c.campo}</TableCell>
                <TableCell className="text-xs">{c.cupom}</TableCell>
                <TableCell className="text-xs">{c.lancamento}</TableCell>
                <TableCell className="text-xs">{c.status === "divergente" ? <span className="font-semibold text-destructive">Diverge{c.detalhe ? ` — ${c.detalhe}` : ""}</span> : c.status === "ok" ? "Confere" : c.detalhe ?? "Sem dado"}</TableCell>
              </TableRow>))}</TableBody>
          </Table>
          {conf.observacoes.length > 0 && <ul className="list-disc pl-5 text-xs">{conf.observacoes.map((o, i) => <li key={i}>{o}</li>)}</ul>}
          <p className="text-xs text-muted-foreground">Tolerâncias: litros 0,05 L; valor R$ 0,10; preço R$ 0,01/L; km exato. A IA só explica; nenhum lançamento é alterado.</p>
        </>
      )}
    </Card>
  );
}

/** Conferência avulsa de cupom a partir de um lançamento (sem alerta). */
export function CupomDialog({ lancamento, onClose }: { lancamento: { id: string; placa: string | null; data: string } | null; onClose: () => void }) {
  const [conf, setConf] = useState<ConferenciaCupom | null>(null);
  return (
    <Dialog open={!!lancamento} onOpenChange={(o) => { if (!o) { setConf(null); onClose(); } }}>
      <PainelLateralContent className="max-h-dialog max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Conferir cupom {lancamento ? `— ${lancamento.placa ?? "sem placa"} em ${new Date(lancamento.data + "T12:00").toLocaleDateString("pt-BR")}` : ""}</DialogTitle></DialogHeader>
        {lancamento && <CupomConferencia abastecimentoId={lancamento.id} conf={conf} onResultado={setConf} />}
      </PainelLateralContent>
    </Dialog>
  );
}
