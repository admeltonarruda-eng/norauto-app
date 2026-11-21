import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { chooseRateioSheet, getWorkbookSheets } from "@/components/MedicaoCompletaImportDialog";
import type { Divergencia } from "@/lib/bm-lote-historico";

/** Conferência rápida da planilha na própria linha: abas QQP e rateio do mês. A conferência completa é a do diálogo. */
export function ConferenciaPlanilhaLote({ file, competencia, onConferido }: { file: File; competencia: string | null; onConferido: (d: Divergencia[], abas: string) => void }) {
  const [res, setRes] = useState<{ abas: string; ds: Divergencia[] } | null>(null);
  const [lendo, setLendo] = useState(false);
  const conferir = async () => {
    setLendo(true);
    try {
      const sheets = await getWorkbookSheets(await file.arrayBuffer());
      const ds: Divergencia[] = [];
      const qqp = sheets.filter((s) => /qqp|quadro|pre[cç]o/i.test(s.name));
      const rateio = chooseRateioSheet(sheets, competencia);
      if (!sheets.length) ds.push({ severidade: "critica", mensagem: "Não consegui abrir as abas da planilha." });
      if (!qqp.length) ds.push({ severidade: "alerta", mensagem: "Nenhuma aba de QQP encontrada; os itens serão conferidos pelo catálogo do contrato." });
      if (!rateio) ds.push({ severidade: "alerta", mensagem: "Nenhuma aba de rateio encontrada." });
      else if (competencia && !sheets.find((s) => s.name === rateio)?.visible) ds.push({ severidade: "alerta", mensagem: `A aba de rateio usada (“${rateio}”) está oculta.` });
      const abas = [qqp.length ? `QQP: ${qqp.map((s) => s.name).join(", ")}` : null, rateio ? `Rateio: ${rateio}` : null].filter(Boolean).join(" · ");
      setRes({ abas, ds }); onConferido(ds, abas);
    } catch { setRes({ abas: "", ds: [{ severidade: "critica", mensagem: "Arquivo Excel inválido." }] }); }
    finally { setLendo(false); }
  };
  return (
    <div className="space-y-1">
      <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={lendo} onClick={conferir}>{lendo && <Loader2 className="h-3 w-3 animate-spin" />}{res ? "Conferir de novo" : "Conferir abas aqui"}</Button>
      {res?.abas && <div className="text-2xs text-muted-foreground">{res.abas}</div>}
      {res?.ds.map((d, i) => <div key={i} className={d.severidade === "critica" ? "text-destructive" : "text-muted-foreground"}>• {d.mensagem}</div>)}
      {res && !res.ds.length && <div className="text-success">Abas QQP e rateio encontradas.</div>}
    </div>
  );
}
