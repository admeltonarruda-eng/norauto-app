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
import { lerTextoDanfe, lerXmlNfe, nfVazia, type NfLida } from "@/lib/nf-posto";
import { lerNotaFiscalPosto } from "@/lib/nf-posto.functions";
import { readBmFile } from "@/lib/bm-file-reader";
import { useServerFn } from "@tanstack/react-start";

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

  const [dados, setDados] = useState<NfLida | null>(null);
  const [lendo, setLendo] = useState(false);
  const lerIa = useServerFn(lerNotaFiscalPosto);
  const aplicar = (l: NfLida, fonte: string) => {
    setDados(l);
    if (l.numero) setNumero(l.numero);
    if (l.cnpj) setCnpj(mascaraCnpj(l.cnpj));
    if (l.valor != null) setValor(String(l.valor));
    toast.success(`Dados lidos ${fonte}. Confira antes de salvar.`);
  };
  const escolher = async (file: File | null) => {
    setArquivo(file); setDados(null);
    if (!file) return;
    if (/xml/i.test(file.type + file.name)) return aplicar(lerXmlNfe(await file.text()), "do XML da nota");
    setLendo(true);
    try {
      const c = await readBmFile(file, { maxImagePages: 2 });
      const l = c.text ? lerTextoDanfe(c.text) : null;
      if (l && !nfVazia(l) && l.valor != null && l.numero) return aplicar(l, "do PDF da nota");
      aplicar(await lerIa({ data: { fileName: file.name, text: c.text, images: c.images.slice(0, 2) } }), "da nota");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível ler a nota."); }
    finally { setLendo(false); }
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
          {lendo && <p className="text-xs text-muted-foreground">Lendo os dados da nota…</p>}
          {dados && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border p-2 text-xs">
              {([["Número / série", [dados.numero, dados.serie].filter(Boolean).join(" / ")], ["Emissão", dados.emissao ? dados.emissao.split("-").reverse().join("/") : null],
                ["Emitente", [dados.emitente_nome, dados.cnpj ? mascaraCnpj(dados.cnpj) : null].filter(Boolean).join(" · ")],
                ["Destinatário", [dados.destinatario_nome, dados.destinatario_cnpj ? mascaraCnpj(dados.destinatario_cnpj) : null].filter(Boolean).join(" · ")],
                ["Natureza da operação", dados.natureza], ["Valor total", dados.valor != null ? brl(dados.valor) : null]] as [string, string | null][]).map(([k, v]) => (
                <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v || "—"}</dd></div>
              ))}
              <div className="col-span-2"><dt className="text-muted-foreground">Chave de acesso</dt><dd className="break-all font-mono">{dados.chave?.replace(/(\d{4})(?=\d)/g, "$1 ") || "—"}</dd></div>
            </dl>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Número da NF</Label><Input value={numero} maxLength={40} onChange={(e) => setNumero(e.target.value)} /></div>
            <div><Label>Valor total da NF (R$)</Label><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
            <div className="col-span-2"><Label>CNPJ do emitente</Label><Input value={cnpj} onChange={(e) => setCnpj(mascaraCnpj(e.target.value))} /></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={salvando || lendo}>{salvando ? "Conferindo…" : "Salvar e conferir"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
