import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Eye, History, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { basePrecoNaData, decisaoAtual, STATUS_DOC, type Decisao } from "@/lib/contrato-documentos";

const TIPOS: Record<string, string> = { minuta: "Minuta", contrato: "Contrato assinado", aditivo: "Aditivo", qqp: "Planilha QQP", outro: "Outro" };
type Doc = { id: string; tipo: string; aditivo_numero: number | null; versao: number; titulo: string; data_documento: string | null; observacao: string | null; arquivo_path: string; arquivo_nome: string; created_at: string; enviado_por: string | null };

async function sha256(f: File) {
  const b = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

/** Documentos do contrato (minuta, aditivos, QQP): só acrescenta versões, nunca apaga. */
export function DocumentosContrato({ contractId }: { contractId: string }) {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState("minuta"); const [adit, setAdit] = useState(""); const [titulo, setTitulo] = useState("");
  const [data, setData] = useState(""); const [obs, setObs] = useState(""); const [arq, setArq] = useState<File | null>(null);
  const q = useQuery({ queryKey: ["contrato-documentos", contractId], queryFn: async () => {
    const { data, error } = await supabase.from("contrato_documentos").select("*").eq("contract_id", contractId).order("created_at", { ascending: false });
    if (error) throw error; return data as Doc[];
  } });
  const enviar = useMutation({
    mutationFn: async () => {
      if (!arq) throw new Error("Escolha o arquivo.");
      if (tipo === "aditivo" && !Number(adit)) throw new Error("Informe o nº do aditivo.");
      const { data: u } = await supabase.auth.getUser();
      const mesmo = (q.data ?? []).filter((d) => d.tipo === tipo && (tipo !== "aditivo" || d.aditivo_numero === Number(adit)));
      const versao = mesmo.reduce((m, d) => Math.max(m, d.versao), 0) + 1;
      const path = `${contractId}/${tipo}/${Date.now()}_${arq.name.replace(/[^\w.-]+/g, "_")}`;
      const up = await supabase.storage.from("contrato-documentos").upload(path, arq);
      if (up.error) throw up.error;
      const { error } = await supabase.from("contrato_documentos").insert({ contract_id: contractId, tipo, aditivo_numero: tipo === "aditivo" ? Number(adit) : null, versao,
        titulo: titulo.trim() || `${TIPOS[tipo]}${tipo === "aditivo" ? ` nº ${adit}` : ""}`, data_documento: data || null, observacao: obs.trim() || null,
        arquivo_path: path, arquivo_nome: arq.name, arquivo_sha256: await sha256(arq), enviado_por: u.user?.id ?? null });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Documento guardado."); setArq(null); setTitulo(""); setObs(""); qc.invalidateQueries({ queryKey: ["contrato-documentos", contractId] }); },
    onError: (e: Error) => toast.error(e.message.includes("row-level") ? "Sem permissão para enviar documentos deste contrato." : e.message),
  });
  const [aberto, setAberto] = useState<string | null>(null);
  const acessos = useQuery({ queryKey: ["contrato-doc-acessos", contractId], queryFn: async () => {
    const { data, error } = await supabase.from("contrato_documento_acessos").select("documento_id,acao,usuario_id,created_at").eq("contract_id", contractId).order("created_at", { ascending: false }).limit(2000);
    if (error) throw error;
    const ids = [...new Set((data ?? []).map((a) => a.usuario_id))];
    const { data: ps } = ids.length ? await supabase.from("profiles").select("id,full_name,email").in("id", ids) : { data: [] };
    const nome = new Map((ps ?? []).map((p) => [p.id, p.full_name || p.email || "Usuário"]));
    return (data ?? []).map((a) => ({ ...a, nome: nome.get(a.usuario_id) ?? "Usuário" }));
  } });
  const decs = useQuery({ queryKey: ["contrato-doc-decisoes", contractId], queryFn: async () => {
    const { data, error } = await supabase.from("contrato_documento_decisoes").select("documento_id,status,vigencia_inicio,decidido_em,observacao,responsavel_id").eq("contract_id", contractId).order("decidido_em", { ascending: false });
    if (error) throw error;
    const ids = [...new Set((data ?? []).map((a) => a.responsavel_id))];
    const { data: ps } = ids.length ? await supabase.from("profiles").select("id,full_name,email").in("id", ids) : { data: [] };
    const nome = new Map((ps ?? []).map((p) => [p.id, p.full_name || p.email || "Usuário"]));
    return (data ?? []).map((d) => ({ ...d, nome: nome.get(d.responsavel_id) ?? "Usuário" })) as (Decisao & { nome: string })[];
  } });
  const [dStatus, setDStatus] = useState("em_revisao"); const [dObs, setDObs] = useState(""); const [dVig, setDVig] = useState("");
  const decidir = useMutation({
    mutationFn: async (d: Doc) => {
      if (dStatus === "aprovado" && !dVig) throw new Error("Informe a data a partir da qual esta versão vale.");
      if (dStatus === "reprovado" && !dObs.trim()) throw new Error("Informe o motivo da reprovação.");
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("contrato_documento_decisoes").insert({ documento_id: d.id, contract_id: contractId, status: dStatus,
        observacao: dObs.trim() || null, vigencia_inicio: dStatus === "aprovado" ? dVig : null, responsavel_id: u.user?.id ?? "" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Decisão registrada."); setDObs(""); qc.invalidateQueries({ queryKey: ["contrato-doc-decisoes", contractId] }); },
    onError: (e: Error) => toast.error(e.message.includes("row-level") ? "Sem permissão para aprovar documentos deste contrato." : e.message),
  });
  const hoje = new Date().toISOString().slice(0, 10);
  const base = basePrecoNaData(q.data ?? [], decs.data ?? [], hoje);
  /** Registra o acesso antes de abrir: sem registro, o arquivo não abre. */
  const abrir = async (d: Doc, acao: "visualizou" | "baixou") => {
    const janela = window.open("", "_blank");
    const { data: u } = await supabase.auth.getUser();
    const log = await supabase.from("contrato_documento_acessos").insert({ documento_id: d.id, contract_id: contractId, acao, usuario_id: u.user?.id ?? "" });
    if (log.error) { janela?.close(); return toast.error("Não foi possível registrar o acesso; o arquivo não foi aberto."); }
    const { data, error } = await supabase.storage.from("contrato-documentos").createSignedUrl(d.arquivo_path, 600, acao === "baixou" ? { download: d.arquivo_nome } : undefined);
    qc.invalidateQueries({ queryKey: ["contrato-doc-acessos", contractId] });
    if (error || !data) { janela?.close(); return toast.error("Não foi possível abrir o arquivo."); }
    if (janela) janela.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  };
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div><Label>Tipo</Label><NativeSelect value={tipo} onChange={(e) => setTipo(e.target.value)}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
        {tipo === "aditivo" && <div><Label>Nº do aditivo</Label><Input type="number" min={1} value={adit} onChange={(e) => setAdit(e.target.value)} /></div>}
        <div><Label>Título</Label><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Opcional" /></div>
        <div><Label>Data do documento</Label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
        <div className="sm:col-span-2"><Label>Observação</Label><Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: versão autorizada pelo cliente" /></div>
        <div><Label>Arquivo</Label><Input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv" onChange={(e) => setArq(e.target.files?.[0] ?? null)} /></div>
        <div className="flex items-end"><Button onClick={() => enviar.mutate()} disabled={enviar.isPending || !arq}><Upload className="mr-1 h-4 w-4" />Guardar</Button></div>
      </Card>
      <Card className="p-4 text-sm">
        <strong>Base de preço vigente hoje:</strong>{" "}
        {base ? <>{base.titulo} (v{base.versao}) — aprovada, vale a partir de {new Date(base.vigencia_inicio + "T12:00").toLocaleDateString("pt-BR")}</>
          : <span className="text-muted-foreground">nenhuma planilha QQP, contrato ou aditivo aprovado com vigência até hoje.</span>}
      </Card>
      {q.isError ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Carregando /> : !q.data?.length
        ? <EstadoVazio texto="Nenhum documento guardado" dica="Envie a minuta, os aditivos e a planilha de QQP deste contrato." /> : (
        <Card className="overflow-x-auto"><Table><TableHeader><TableRow>
          <TableHead>Tipo</TableHead><TableHead>Título</TableHead><TableHead>Versão</TableHead><TableHead>Data</TableHead><TableHead>Enviado em</TableHead><TableHead>Observação</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{q.data.flatMap((d) => ([
            <TableRow key={d.id}>
              <TableCell>{TIPOS[d.tipo] ?? d.tipo}{d.aditivo_numero ? ` nº ${d.aditivo_numero}` : ""}</TableCell>
              <TableCell>{d.titulo}<div className="text-xs text-muted-foreground">{d.arquivo_nome}</div></TableCell>
              <TableCell>v{d.versao}</TableCell>
              <TableCell>{d.data_documento ? new Date(d.data_documento + "T12:00").toLocaleDateString("pt-BR") : "—"}</TableCell>
              <TableCell>{new Date(d.created_at).toLocaleString("pt-BR")}</TableCell>
              <TableCell className="max-w-xs">{d.observacao ?? "—"}</TableCell>
              <TableCell>{(() => { const a = decisaoAtual(decs.data ?? [], d.id); return (
                <span className={a?.status === "aprovado" ? "font-medium text-primary" : a?.status === "reprovado" ? "font-medium text-destructive" : "text-muted-foreground"}>
                  {STATUS_DOC[a?.status ?? "pendente"]}{a?.status === "aprovado" && a.vigencia_inicio ? ` · desde ${new Date(a.vigencia_inicio + "T12:00").toLocaleDateString("pt-BR")}` : ""}</span>); })()}</TableCell>
              <TableCell className="whitespace-nowrap">
                <Button size="sm" variant="ghost" onClick={() => abrir(d, "visualizou")} aria-label={`Visualizar ${d.titulo}`}><Eye className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => abrir(d, "baixou")} aria-label={`Baixar ${d.titulo}`}><Download className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setAberto(aberto === d.id ? null : d.id)} aria-label={`Histórico de acessos de ${d.titulo}`} aria-expanded={aberto === d.id}>
                  <History className="h-4 w-4" /><span className="ml-1 text-xs">{(acessos.data ?? []).filter((a) => a.documento_id === d.id).length}</span></Button>
              </TableCell>
            </TableRow>,
            aberto === d.id && (
              <TableRow key={`${d.id}-acessos`}><TableCell colSpan={8} className="space-y-3 bg-muted/40">
                <div className="grid gap-2 sm:grid-cols-4">
                  <div><Label>Decisão</Label><NativeSelect value={dStatus} onChange={(e) => setDStatus(e.target.value)}>
                    <option value="em_revisao">Em revisão</option><option value="aprovado">Aprovar</option><option value="reprovado">Reprovar</option></NativeSelect></div>
                  {dStatus === "aprovado" && <div><Label>Vale a partir de</Label><Input type="date" value={dVig} onChange={(e) => setDVig(e.target.value)} /></div>}
                  <div className="sm:col-span-2"><Label>Observação{dStatus === "reprovado" ? " (obrigatória)" : ""}</Label><Input value={dObs} onChange={(e) => setDObs(e.target.value)} /></div>
                  <div className="flex items-end"><Button size="sm" onClick={() => decidir.mutate(d)} disabled={decidir.isPending}>Registrar decisão</Button></div>
                </div>
                <div className="text-sm"><strong>Decisões</strong>
                  {(() => { const l = (decs.data ?? []).filter((x) => x.documento_id === d.id); return l.length ? (
                    <ul className="mt-1 space-y-1">{l.map((x, k) => <li key={k}>{STATUS_DOC[x.status]} por <strong>{x.nome}</strong> em {new Date(x.decidido_em).toLocaleString("pt-BR")}
                      {x.vigencia_inicio ? ` · vale a partir de ${new Date(x.vigencia_inicio + "T12:00").toLocaleDateString("pt-BR")}` : ""}{x.observacao ? ` — ${x.observacao}` : ""}</li>)}</ul>
                  ) : <span className="ml-2 text-muted-foreground">Nenhuma decisão ainda (pendente de revisão).</span>; })()}</div>
                <strong className="text-sm">Acessos</strong>
                {(() => { const l = (acessos.data ?? []).filter((a) => a.documento_id === d.id); return l.length ? (
                  <ul className="space-y-1 text-sm">{l.map((a, k) => <li key={k}><strong>{a.nome}</strong> {a.acao} em {new Date(a.created_at).toLocaleString("pt-BR")}</li>)}</ul>
                ) : <span className="text-sm text-muted-foreground">Ninguém visualizou ou baixou este documento ainda.</span>; })()}
              </TableCell></TableRow>)]))}</TableBody></Table></Card>)}
    </div>
  );
}
