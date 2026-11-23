import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { mascaraCnpj } from "@/lib/mascaras";
import { lerXmlNfe } from "@/lib/nf-posto";

type Fatura = {
  id: string; emitente_cnpj: string | null; total_valor: number | null; soma_linhas: number | null; nota_fiscal: string | null;
  nf_arquivo: string | null; nf_numero_doc: string | null; nf_cnpj: string | null; nf_valor: number | null; nf_situacao: string | null; nf_motivos: string[] | null;
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });

export function NotaFiscalBadge({ f, onClick }: { f: Fatura; onClick: () => void }) {
  const s = f.nf_situacao;
  return (
    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onClick}>
      <Badge variant={s === "confere" ? "secondary" : s === "divergente" ? "destructive" : "outline"}>
        NF {s === "confere" ? "conferida" : s === "divergente" ? "divergente" : "anexar"}
      </Badge>
    </Button>
  );
}

export function NotaFiscalDialog({ f, onClose }: { f: Fatura; onClose: () => void }) {
  const qc = useQueryClient();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [numero, setNumero] = useState(f.nf_numero_doc ?? f.nota_fiscal ?? "");
  const [cnpj, setCnpj] = useState(mascaraCnpj(f.nf_cnpj ?? f.emitente_cnpj ?? ""));
  const [valor, setValor] = useState(f.nf_valor != null ? String(f.nf_valor) : "");
  const [salvando, setSalvando] = useState(false);
  const total = f.total_valor ?? f.soma_linhas;

  const escolher = async (file: File | null) => {
    setArquivo(file);
    if (file && /xml/i.test(file.type + file.name)) {
      const l = lerXmlNfe(await file.text());
      if (l.numero) setNumero(l.numero);
      if (l.cnpj) setCnpj(mascaraCnpj(l.cnpj));
      if (l.valor != null) setValor(String(l.valor));
      toast.success("Dados lidos do XML da nota. Confira antes de salvar.");
    }
  };
  const abrir = async () => {
    if (!f.nf_arquivo) return;
    const { data, error } = await supabase.storage.from("frota-notas-posto").createSignedUrl(f.nf_arquivo, 600);
    if (error) return toast.error(error.message);
    window.open(data.signedUrl, "_blank", "noopener");
  };
  const salvar = async () => {
    if (!arquivo && !f.nf_arquivo) return toast.error("Anexe o PDF, XML ou foto da nota fiscal.");
    const v = Number(valor.replace(/\./g, "").replace(",", ".")) || Number(valor);
    if (!(v > 0)) return toast.error("Informe o valor total da nota.");
    setSalvando(true);
    try {
      let path = f.nf_arquivo;
      if (arquivo) {
        path = `${f.id}/${Date.now()}-${arquivo.name.replace(/[^\w.-]+/g, "_")}`;
        const up = await supabase.storage.from("frota-notas-posto").upload(path, arquivo, { contentType: arquivo.type || undefined });
        if (up.error) throw up.error;
      }
      const { data, error } = await supabase.rpc("registrar_nf_fatura_posto", { _fatura: f.id, _numero: numero, _cnpj: cnpj, _valor: v, _arquivo: path! });
      if (error) throw error;
      window.__lovableEvents?.track?.("project.fatura_posto_nf_anexada", { situacao: data === "confere" ? "confere" : "divergente", formato: arquivo ? (arquivo.name.toLowerCase().endsWith(".xml") ? "xml" : arquivo.type.startsWith("image/") ? "imagem" : "pdf") : "existente" });
      if (data === "confere") toast.success("Nota fiscal conferida. A aprovação do pagamento está liberada.");
      else toast.warning("Nota registrada com divergência. A aprovação continua bloqueada.");
      qc.invalidateQueries({ queryKey: ["faturas-posto"] });
      qc.invalidateQueries({ queryKey: ["aprovacao-posto"] });
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registrar a nota."); }
    finally { setSalvando(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Nota fiscal da fatura</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Total da fatura: <b>{total != null ? brl(Number(total)) : "—"}</b> · CNPJ do posto: {f.emitente_cnpj ? mascaraCnpj(f.emitente_cnpj) : "—"}. A nota precisa ter o mesmo CNPJ e o mesmo total para liberar a aprovação do pagamento.</p>
          {f.nf_situacao && (
            <div className={`rounded-md border p-2 text-sm ${f.nf_situacao === "confere" ? "" : "border-destructive text-destructive"}`}>
              {f.nf_situacao === "confere" ? "Nota conferida." : <>Divergências: <ul className="list-disc pl-5">{(f.nf_motivos ?? []).map((m) => <li key={m}>{m}</li>)}</ul></>}
              {f.nf_arquivo && <Button size="sm" variant="link" className="h-auto p-0" onClick={abrir}>Abrir arquivo anexado</Button>}
            </div>
          )}
          <div><Label>Arquivo da nota (PDF, XML ou foto)</Label><Input type="file" accept=".pdf,.xml,image/*" onChange={(e) => escolher(e.target.files?.[0] ?? null)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Número da NF</Label><Input value={numero} maxLength={40} onChange={(e) => setNumero(e.target.value)} /></div>
            <div><Label>Valor total da NF (R$)</Label><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
            <div className="col-span-2"><Label>CNPJ do emitente</Label><Input value={cnpj} onChange={(e) => setCnpj(mascaraCnpj(e.target.value))} /></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>{salvando ? "Conferindo…" : "Salvar e conferir"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
