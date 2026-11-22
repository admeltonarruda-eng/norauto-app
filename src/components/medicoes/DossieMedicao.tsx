import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { confirmar } from "@/components/Confirmar";
import { brlValor } from "@/lib/format";
import { AtalhosMedicao } from "./AtalhosMedicao";

export const TIPO_DOC: Record<string, string> = { bm: "Boletim (BM)", release: "Release / OC parcelada", fatura: "Fatura de locação", nf: "Nota fiscal", declaracao: "Declaração", outro: "Outro" };
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** Dossiê da medição: BM, release, fatura/NF e declarações arquivados em pasta privada do contrato. */
export function DossieMedicao({ measurementId, contractId, competencia }: { measurementId: string; contractId: string; competencia: string }) {
  const qc = useQueryClient();
  const docs = useQuery({ queryKey: ["dossie", measurementId], queryFn: async () => {
    const { data, error } = await supabase.from("medicao_documentos").select("*").eq("measurement_id", measurementId).order("tipo").order("data_documento");
    if (error) throw error; return data;
  } });
  const decl = useQuery({ queryKey: ["dossie-nada-consta", measurementId], queryFn: async () => {
    const { data, error } = await supabase.from("nada_consta_declaracoes").select("id,created_at,origem,competencia,versao,texto,sha256,dados").eq("measurement_id", measurementId).order("versao", { ascending: false });
    if (error) throw error; return data ?? [];
  } });
  const frentes = useQuery({ queryKey: ["dossie-frentes", contractId], queryFn: async () => (await supabase.from("billing_fronts").select("id,nome").eq("contract_id", contractId)).data ?? [] });
  const [f, setF] = useState<{ file: File | null; tipo: string; numero: string; data: string; valor: string; front: string }>({ file: null, tipo: "bm", numero: "", data: "", valor: "", front: "" });
  const [salvando, setSalvando] = useState(false);
  const nomeFrente = new Map((frentes.data ?? []).map((x) => [x.id, x.nome]));

  const abrir = async (path: string) => {
    const { data } = await supabase.storage.from("medicao-dossie").createSignedUrl(path, 600);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener"); else toast.error("Sem acesso ao arquivo.");
  };
  const anexar = async () => {
    if (!f.file) return toast.error("Escolha o arquivo.");
    setSalvando(true);
    try {
      const sha = hex(await crypto.subtle.digest("SHA-256", await f.file.arrayBuffer()));
      const mes = /^\d{4}-\d{2}/.test(competencia) ? competencia.slice(0, 7) : competencia.replace("/", "-");
      const path = `${contractId}/${mes}/${crypto.randomUUID()}-${f.file.name.replace(/[^\w.-]+/g, "_")}`;
      const up = await supabase.storage.from("medicao-dossie").upload(path, f.file, { contentType: f.file.type || "application/pdf" });
      if (up.error) throw up.error;
      const valor = f.valor ? Number(f.valor.replace(/\./g, "").replace(",", ".")) : null;
      const ins = await supabase.from("medicao_documentos").insert({ measurement_id: measurementId, contract_id: contractId, front_id: f.front || null, tipo: f.tipo, numero: f.numero || null, data_documento: f.data || null, valor: valor != null && Number.isFinite(valor) ? valor : null, arquivo_nome: f.file.name, storage_path: path, sha256: sha });
      if (ins.error) { await supabase.storage.from("medicao-dossie").remove([path]); if (ins.error.code === "23505") return toast.info("Este arquivo já está no dossiê."); throw ins.error; }
      toast.success("Documento anexado."); setF({ file: null, tipo: "bm", numero: "", data: "", valor: "", front: "" });
      qc.invalidateQueries({ queryKey: ["dossie", measurementId] });
    } catch (e) { console.error(e); toast.error("Não foi possível anexar. Verifique sua permissão no contrato."); }
    finally { setSalvando(false); }
  };

  return (
    <div className="space-y-4">
      <AtalhosMedicao medicao={measurementId} />
      <Card className="p-4">
        <h3 className="mb-3 font-semibold">Documentos da medição</h3>
        {docs.error ? <QueryErrorCard error={docs.error} onRetry={() => docs.refetch()} /> : docs.isLoading ? <Carregando linhas={3} /> : !docs.data?.length ? <EstadoVazio texto="Nenhum documento no dossiê desta medição." dica="Anexe o BM, a release, a fatura ou NF e as declarações abaixo." /> : (
          <ul className="divide-y">{docs.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <span className="min-w-0">
                <b>{TIPO_DOC[d.tipo] ?? d.tipo}</b>{d.numero ? ` · ${d.numero}` : ""}{d.front_id ? ` · ${nomeFrente.get(d.front_id) ?? ""}` : ""}
                <span className="block text-xs text-muted-foreground">{[d.data_documento ? d.data_documento.split("-").reverse().join("/") : null, d.valor != null ? brlValor(Number(d.valor)) : null, d.arquivo_nome].filter(Boolean).join(" · ")}</span>
                {d.observacao && <span className={`block text-xs ${/^ERRO/i.test(d.observacao) ? "text-destructive" : "text-muted-foreground"}`}>{d.observacao}</span>}
              </span>
              <span className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => abrir(d.storage_path)}><FileText className="h-4 w-4" />Abrir</Button>
                <Button size="sm" variant="ghost" aria-label="Excluir" onClick={async () => { if (!(await confirmar("Excluir este documento do dossiê?"))) return; const r = await supabase.from("medicao_documentos").delete().eq("id", d.id).select("id"); if (r.error || !r.data?.length) return toast.error("Sem permissão para excluir."); await supabase.storage.from("medicao-dossie").remove([d.storage_path]); qc.invalidateQueries({ queryKey: ["dossie", measurementId] }); }}><Trash2 className="h-4 w-4" /></Button>
              </span>
            </li>))}</ul>)}
        {!!decl.data?.length && (
          <ul className="mt-2 divide-y border-t">{decl.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <span className="min-w-0"><b>Declaração de nada consta</b> · versão {d.versao}
                <span className="block text-xs text-muted-foreground">{new Date(d.created_at).toLocaleString("pt-BR")} · {d.origem === "automatico" ? "gerada ao enviar o BM" : "emitida manualmente"}</span>
              </span>
              <Button size="sm" variant="outline" onClick={() => import("@/lib/nada-consta-pdf").then((m) => m.baixarNadaConstaPdf(d as never))}><FileText className="h-4 w-4" />PDF</Button>
            </li>))}</ul>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Anexar documento</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label>Tipo</Label><NativeSelect value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(TIPO_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
          <div><Label>Frente</Label><NativeSelect value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })}><option value="">— geral —</option>{(frentes.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</NativeSelect></div>
          <div><Label>Número</Label><Input value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} placeholder="ex.: BM10/2026 A, 2151316-39, NF 110" /></div>
          <div><Label>Data do documento</Label><Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></div>
          <div><Label>Valor (R$)</Label><Input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="662.463,19" /></div>
          <div><Label>Arquivo</Label><Input type="file" onChange={(e) => setF({ ...f, file: e.target.files?.[0] ?? null })} /></div>
        </div>
        <Button onClick={anexar} disabled={salvando}>{salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Anexar ao dossiê</Button>
      </Card>
    </div>
  );
}
