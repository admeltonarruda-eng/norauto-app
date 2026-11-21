import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BellRing, History, FileSignature, Loader2, Send, Upload, XCircle, Download, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { confirmar } from "@/components/Confirmar";
import { useMesFolha } from "@/components/folha/dados";
import { buscarTodas } from "@/lib/buscar-todas";
import { acaoIdentificacao, agrupar, identificar, realcarContraste, situacaoLembrete, situacaoDoc, SITUACAO_LABEL, telefoneWhatsapp, TIPO_LABEL, competenciaBr, type ColabRef, type Grupo, type TipoDoc } from "@/lib/rh-assinatura-docs";
import { cancelarDocumentoRh, enviarDocumentoRh, statusWhatsappRh } from "@/lib/rh-assinatura.functions";
import { codigoAssinatura } from "@/lib/os-assinatura";

export const Route = createFileRoute("/_app/folha/assinaturas")({
  component: Assinaturas,
  head: () => ({ meta: [
    { title: "Holerites e ponto para assinatura | Norauto" },
    { name: "description", content: "Separe holerites, folha e espelho de ponto por colaborador e envie cada PDF pelo WhatsApp para assinatura individual." },
    { property: "og:title", content: "Holerites e ponto para assinatura | Norauto" },
    { property: "og:description", content: "Envio individual de holerite, folha e ponto para assinatura eletrônica." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

type Previa = Grupo & { arquivo: string; fileIdx: number; escolhido: string | null };
type Doc = { id: string; colaborador_id: string; tipo: TipoDoc; competencia: string; storage_path: string; paginas: number[]; identificado_por: string; enviado_em: string | null; assinado_em: string | null; assinado_nome: string | null; assinado_documento: string | null; assinatura_png: string | null; conteudo_hash: string | null; revogado_em: string | null; expira_em: string | null; whatsapp_status: string | null; whatsapp_erro: string | null; lembretes_enviados: number; ultimo_lembrete_em: string | null; envio_canal: string | null; ip: string | null; arquivo_origem: string | null; sha256: string };

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** Desenha a página girada e realçada (contraste + preto e branco) para a leitura por imagem. */
function prepararImagem(origem: HTMLCanvasElement, graus: number) {
  const c = document.createElement("canvas");
  const deitado = graus % 180 !== 0;
  c.width = deitado ? origem.height : origem.width; c.height = deitado ? origem.width : origem.height;
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate((graus * Math.PI) / 180); ctx.drawImage(origem, -origem.width / 2, -origem.height / 2);
  const img = ctx.getImageData(0, 0, c.width, c.height); realcarContraste(img.data); ctx.putImageData(img, 0, 0);
  return c;
}

/** Texto de cada página; página digitalizada é lida pela imagem no próprio navegador (sem enviar a terceiros), com realce de contraste
 *  e tentativas em 0°, 180°, 90° e 270° até identificar alguém; sem identificação fica o texto mais completo, para escolha manual. */
async function textosPorPagina(file: File, colabs: ColabRef[], progresso: (t: string) => void) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: { pagina: number; texto: string; ocr?: boolean }[] = [];
  let worker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | null = null;
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const texto = (tc.items as { str?: string }[]).map((i) => i.str ?? "").join(" ");
      if (texto.replace(/\s/g, "").length >= 20) { out.push({ pagina: p, texto }); continue; }
      if (!worker) worker = await (await import("tesseract.js")).createWorker("por");
      const vp = page.getViewport({ scale: 2.5 });
      const canvas = document.createElement("canvas");
      canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp } as never).promise;
      let melhor = { texto: "", conf: -1 };
      for (const graus of [0, 180, 90, 270]) {
        progresso(`${file.name}: lendo imagem da página ${p} de ${doc.numPages}${graus ? ` (girando ${graus}°)` : ""}…`);
        const { data } = await worker.recognize(prepararImagem(canvas, graus));
        const t = data.text ?? "";
        if (identificar(t, colabs)) { melhor = { texto: t, conf: 101 }; break; }
        if ((data.confidence ?? 0) > melhor.conf) melhor = { texto: t, conf: data.confidence ?? 0 };
      }
      out.push({ pagina: p, texto: melhor.texto, ocr: true });
    }
  } finally { await worker?.terminate(); }
  return out;
}

function Assinaturas() {
  const { mes } = useMesFolha();
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<TipoDoc>("holerite");
  const [competencia, setCompetencia] = useState(mes);
  const [files, setFiles] = useState<File[]>([]);
  const [previa, setPrevia] = useState<Previa[] | null>(null);
  const [lendo, setLendo] = useState(false);
  const [etapa, setEtapa] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);
  const enviar = useServerFn(enviarDocumentoRh), cancelar = useServerFn(cancelarDocumentoRh), status = useServerFn(statusWhatsappRh);
  const st = useQuery({ queryKey: ["rh-wa-status"], queryFn: () => status() });

  const colabs = useQuery({ queryKey: ["rh-assin-colabs"], queryFn: () => buscarTodas<ColabRef>((de, ate) => supabase.from("sgg_colaboradores").select("id,nome,cpf,matricula,telefone").eq("ativo", true).order("nome").order("id").range(de, ate)) });
  const docs = useQuery({ queryKey: ["rh-assin-docs", tipo, competencia], queryFn: () => buscarTodas<Doc>((de, ate) => supabase.from("rh_envio_documentos").select("*").eq("tipo", tipo).eq("competencia", competencia).order("created_at").order("id").range(de, ate) as never) });
  const porId = useMemo(() => new Map((colabs.data ?? []).map((c) => [c.id, c])), [colabs.data]);
  const lista = useMemo(() => [...(docs.data ?? [])].sort((a, b) => (porId.get(a.colaborador_id)?.nome ?? "").localeCompare(porId.get(b.colaborador_id)?.nome ?? "")), [docs.data, porId]);
  const [soAviso, setSoAviso] = useState(false);
  const [historicoDe, setHistoricoDe] = useState<string | null>(null);
  const precisam = useMemo(() => lista.filter((d) => situacaoLembrete(d).precisa), [lista]);
  const pag = usePaginacao(soAviso ? precisam : lista);
  const hist = useQuery({ queryKey: ["rh-assin-hist", historicoDe], enabled: !!historicoDe, queryFn: async () => {
    const { data, error } = await supabase.from("rh_envio_identificacoes").select("*").eq("documento_id", historicoDe!).order("created_at");
    if (error) throw error; return data; } });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["rh-assin-docs"] });

  const ler = async () => {
    if (!files.length || !colabs.data) return;
    setLendo(true);
    try {
      const out: Previa[] = [];
      for (const [fileIdx, f] of files.entries()) {
        const g = agrupar(await textosPorPagina(f, colabs.data, setEtapa), colabs.data);
        const ids = new Set(g.map((x) => x.colaborador_id));
        // Arquivo individual: todas as páginas do mesmo colaborador viram um documento só.
        if (ids.size === 1 && !ids.has(null)) out.push({ ...g[0]!, paginas: g.flatMap((x) => x.paginas), arquivo: f.name, fileIdx, escolhido: g[0]!.colaborador_id });
        else for (const x of g) out.push({ ...x, arquivo: f.name, fileIdx, escolhido: x.colaborador_id });
      }
      setPrevia(out);
    } catch (e) { toast.error("Não foi possível ler o PDF. Confira se o arquivo não está protegido por senha."); console.error(e); }
    finally { setLendo(false); setEtapa(null); }
  };

  const gravar = async () => {
    if (!previa) return;
    const prontos = previa.filter((p) => p.escolhido);
    if (!prontos.length) return toast.error("Nenhum documento com colaborador definido.");
    setGravando(true);
    try {
      const { PDFDocument } = await import("pdf-lib");
      const { data: u } = await supabase.auth.getUser();
      const { data: lote, error } = await supabase.from("rh_envio_lotes").insert({ tipo, competencia, arquivos: files.map((f) => f.name), criado_por: u.user?.id }).select("id").single();
      if (error || !lote) throw error ?? new Error("lote");
      const originais = await Promise.all(files.map(async (f) => PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true })));
      let ok = 0, dup = 0;
      for (const p of prontos) {
        const novo = await PDFDocument.create();
        const pags = await novo.copyPages(originais[p.fileIdx]!, p.paginas.map((n) => n - 1));
        pags.forEach((x) => novo.addPage(x));
        const bytes = new Uint8Array(await novo.save()) as Uint8Array<ArrayBuffer>;
        const sha = hex(await crypto.subtle.digest("SHA-256", bytes));
        const path = `${p.escolhido}/${crypto.randomUUID()}.pdf`;
        const up = await supabase.storage.from("rh-documentos-assinatura").upload(path, new Blob([bytes], { type: "application/pdf" }), { contentType: "application/pdf" });
        if (up.error) throw up.error;
        const ins = await supabase.from("rh_envio_documentos").insert({ lote_id: lote.id, colaborador_id: p.escolhido!, tipo, competencia, arquivo_origem: p.arquivo, paginas: p.paginas, identificado_por: p.colaborador_id === p.escolhido ? (p.por ?? "manual") : "manual", storage_path: path, sha256: sha }).select("id").single();
        if (!ins.error) {
          const novoDoc = ins.data as { id: string } | null;
          if (novoDoc) {
            const h = await supabase.from("rh_envio_identificacoes").insert({ documento_id: novoDoc.id, arquivo_origem: p.arquivo, paginas: p.paginas, sugerido_colaborador_id: p.colaborador_id, sugerido_por: p.por,
              lido_da_imagem: Boolean(p.ocr), colaborador_id: p.escolhido!, acao: acaoIdentificacao(p.colaborador_id, p.escolhido!), usuario_id: u.user!.id, usuario_nome: (u.user?.user_metadata?.["full_name"] as string | undefined) ?? u.user?.email ?? null });
            if (h.error) console.error("historico identificacao", h.error);
          }
        }
        if (ins.error) { await supabase.storage.from("rh-documentos-assinatura").remove([path]); if (ins.error.code === "23505") { dup++; continue; } throw ins.error; }
        ok++;
      }
      toast.success(`${ok} documento(s) preparados${dup ? `; ${dup} já existiam e foram ignorados` : ""}. Confira e clique em Enviar.`);
      setPrevia(null); setFiles([]); recarregar();
    } catch (e) { console.error(e); toast.error("Não foi possível gravar os documentos. Verifique sua permissão na folha."); }
    finally { setGravando(false); }
  };

  const enviarUm = async (d: Doc, lembrete = false) => {
    setEnviando(d.id);
    try {
      const r = await enviar({ data: { id: d.id, lembrete } });
      window.__lovableEvents?.track?.("project.rh_documento_enviado", { tipo: d.tipo, canal: r.canal, lembrete });
      if (r.canal === "link") window.open(r.wa_url, "_blank", "noopener");
      else toast.success("Enviado pelo WhatsApp.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha no envio."); }
    finally { setEnviando(null); recarregar(); }
  };

  const enviarTodos = async () => {
    const alvo = lista.filter((d) => situacaoDoc(d) === "pendente_envio" && telefoneWhatsapp(porId.get(d.colaborador_id)?.telefone));
    if (!alvo.length) return toast.info("Nenhum documento aguardando envio com celular válido.");
    if (!(await confirmar(`Enviar ${alvo.length} documento(s) pelo WhatsApp agora?`))) return;
    let ok = 0;
    for (const d of alvo) { try { const r = await enviar({ data: { id: d.id } }); ok++; window.__lovableEvents?.track?.("project.rh_documento_enviado", { tipo: d.tipo, canal: r.canal, lembrete: false }); } catch { /* aparece na lista */ } }
    toast.success(`${ok} de ${alvo.length} enviados.`); recarregar();
  };

  const verPdf = async (d: Doc) => {
    const { data } = await supabase.storage.from("rh-documentos-assinatura").createSignedUrl(d.storage_path, 600);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener"); else toast.error("Sem acesso ao arquivo.");
  };

  const comprovante = async (d: Doc) => {
    const { data } = await supabase.storage.from("rh-documentos-assinatura").download(d.storage_path);
    if (!data) return toast.error("Sem acesso ao arquivo.");
    const { PDFDocument, StandardFonts } = await import("pdf-lib");
    const pdf = await PDFDocument.load(await data.arrayBuffer(), { ignoreEncryption: true });
    const pg = pdf.addPage([595, 842]); const f = await pdf.embedFont(StandardFonts.Helvetica);
    const c = porId.get(d.colaborador_id);
    const linhas = ["COMPROVANTE DE ASSINATURA ELETRONICA", "", `Documento: ${TIPO_LABEL[d.tipo]} ${competenciaBr(d.competencia)}`, `Colaborador: ${c?.nome ?? ""}`, `Assinado por: ${d.assinado_nome ?? ""}`,
      `CPF informado: ${d.assinado_documento ?? "-"}`, `Data/hora: ${d.assinado_em ? new Date(d.assinado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : ""}`, `IP: ${d.ip ?? "-"}`,
      `Codigo de conferencia: ${codigoAssinatura(d.conteudo_hash)}`, `SHA-256 do arquivo: ${d.sha256}`];
    linhas.forEach((t, i) => pg.drawText(t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""), { x: 40, y: 790 - i * 18, size: i === 0 ? 13 : 9, font: f }));
    if (d.assinatura_png) { const img = await pdf.embedPng(d.assinatura_png); pg.drawImage(img, { x: 40, y: 480, width: 220, height: 220 * img.height / img.width }); }
    const url = URL.createObjectURL(new Blob([new Uint8Array(await pdf.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" }));
    const a = document.createElement("a"); a.href = url; a.download = `${TIPO_LABEL[d.tipo]}-${d.competencia}-${c?.nome ?? d.id}-assinado.pdf`; a.click(); URL.revokeObjectURL(url);
  };

  if (colabs.error) return <QueryErrorCard error={colabs.error} onRetry={() => colabs.refetch()} />;
  const pendentes = previa?.filter((p) => !p.escolhido).length ?? 0;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h2 className="flex items-center gap-2 font-semibold"><FileSignature className="h-5 w-5 text-primary" />Preparar documentos</h2>
        <p className="text-sm text-muted-foreground">Envie um PDF com todos os colaboradores ou vários PDFs individuais. O sistema identifica cada um pelo CPF, matrícula ou nome; o que não for identificado com segurança fica para você escolher.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label>Documento</Label><NativeSelect value={tipo} onChange={(e) => setTipo(e.target.value as TipoDoc)}>{(Object.keys(TIPO_LABEL) as TipoDoc[]).map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}</NativeSelect></div>
          <div><Label>Competência</Label><Input type="month" value={competencia} onChange={(e) => e.target.value && setCompetencia(e.target.value)} /></div>
          <div><Label>Arquivos PDF</Label><Input type="file" accept="application/pdf" multiple onChange={(e) => { setFiles([...(e.target.files ?? [])]); setPrevia(null); }} /></div>
        </div>
        <Button onClick={ler} disabled={!files.length || lendo || !colabs.data}>{lendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Identificar colaboradores</Button>
        {etapa && <p className="text-xs text-muted-foreground">{etapa}</p>}
        {previa && (
          <div className="space-y-2">
            <p className="text-sm"><b>{previa.length - pendentes}</b> identificados · <b className={pendentes ? "text-destructive" : ""}>{pendentes}</b> pendentes (ficam de fora se não escolher)</p>
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Arquivo / páginas</TableHead><TableHead>Colaborador</TableHead><TableHead>Como</TableHead></TableRow></TableHeader>
              <TableBody>{previa.map((p, i) => (
                <TableRow key={i}>
                  <TableCell className="text-xs">{p.arquivo}<br />pág. {p.paginas.join(", ")}</TableCell>
                  <TableCell className="min-w-56">
                    <NativeSelect value={p.escolhido ?? ""} onChange={(e) => setPrevia((v) => v!.map((x, j) => (j === i ? { ...x, escolhido: e.target.value || null } : x)))}>
                      <option value="">— escolher —</option>{(colabs.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.matricula ? ` (${c.matricula})` : ""}</option>)}
                    </NativeSelect>
                    {p.motivo && !p.escolhido && <span className="text-xs text-destructive">{p.motivo}</span>}
                    {p.escolhido && !telefoneWhatsapp(porId.get(p.escolhido)?.telefone) && <span className="text-xs text-warning">Sem celular válido no cadastro.</span>}
                  </TableCell>
                  <TableCell className="text-xs">{p.escolhido && p.escolhido === p.colaborador_id ? `pelo ${p.por}` : p.escolhido ? "manual" : "—"}{p.ocr && p.escolhido === p.colaborador_id && p.colaborador_id && <span className="block text-warning">lido da imagem — confira</span>}</TableCell>
                </TableRow>))}</TableBody>
            </Table></div>
            <Button onClick={gravar} disabled={gravando}>{gravando && <Loader2 className="h-4 w-4 animate-spin" />}Gravar documentos (ainda não envia)</Button>
          </div>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{TIPO_LABEL[tipo]} · {competenciaBr(competencia)}</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant={soAviso ? "default" : "outline"} onClick={() => setSoAviso((v) => !v)}><BellRing className="h-4 w-4" />Precisam de novo aviso ({precisam.length})</Button>
            <Button onClick={enviarTodos} variant="secondary"><Send className="h-4 w-4" />Enviar todos aguardando</Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{st.data?.automatico ? `Envio automático pelo WhatsApp Business (modelo "${st.data.modelo}").` : "WhatsApp Business não conectado: cada envio abre o WhatsApp com a mensagem e o link prontos para você enviar."}</p>
        {docs.error ? <QueryErrorCard error={docs.error} onRetry={() => docs.refetch()} /> : docs.isLoading ? <Carregando /> : !lista.length ? <EstadoVazio texto="Nenhum documento preparado para este tipo e competência." /> : (
          <>
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
              <TableBody>{pag.itens.map((d) => { const s = situacaoDoc(d); const c = porId.get(d.colaborador_id); return (
                <TableRow key={d.id}>
                  <TableCell>{c?.nome ?? "—"}<span className="block text-xs text-muted-foreground">{c?.telefone || "sem telefone"} · pág. {d.paginas.join(", ")}</span></TableCell>
                  <TableCell><span className={s === "assinado" ? "text-success" : s === "falhou" || s === "expirado" ? "text-destructive" : ""}>{SITUACAO_LABEL[s]}</span>
                    {(() => { const l = situacaoLembrete(d); return s !== "pendente_envio" && s !== "assinado" && s !== "cancelado" ? <span className={`block text-xs ${l.precisa ? "text-warning" : "text-muted-foreground"}`}>{l.motivo}{l.proximo_em ? ` · novo aviso a partir de ${new Date(l.proximo_em).toLocaleDateString("pt-BR")}` : ""}{d.lembretes_enviados ? ` · ${d.lembretes_enviados} lembrete(s)` : ""}</span> : null; })()}
                    {d.whatsapp_erro && s === "falhou" && <span className="block max-w-xs truncate text-xs text-destructive" title={d.whatsapp_erro}>{d.whatsapp_erro}</span>}</TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" onClick={() => verPdf(d)}>PDF</Button>
                    <Button size="sm" variant="ghost" onClick={() => setHistoricoDe(historicoDe === d.id ? null : d.id)}><History className="h-4 w-4" />Histórico</Button>
                    {s === "assinado" ? <Button size="sm" variant="outline" onClick={() => comprovante(d)}><Download className="h-4 w-4" />Assinado</Button> : s !== "cancelado" && (<>
                      <Button size="sm" onClick={() => enviarUm(d)} disabled={enviando === d.id}>{enviando === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}{s === "pendente_envio" ? "Enviar" : "Reenviar"}</Button>
                      {situacaoLembrete(d).precisa && s !== "expirado" && s !== "falhou" && <Button size="sm" variant="outline" onClick={() => enviarUm(d, true)} disabled={enviando === d.id}><BellRing className="h-4 w-4" />Lembrar</Button>}
                      <Button size="sm" variant="ghost" aria-label="Cancelar" onClick={async () => { if (await confirmar("Cancelar este documento? O link deixa de funcionar.")) { await cancelar({ data: { id: d.id } }); recarregar(); } }}><XCircle className="h-4 w-4" /></Button>
                    </>)}
                  </TableCell>
                </TableRow>); })}</TableBody>
            </Table></div>
            <Paginacao {...pag} />
            {historicoDe && (
              <div className="rounded-md border p-3 text-sm">
                <h3 className="mb-2 font-semibold">Quem confirmou ou corrigiu o colaborador deste PDF</h3>
                {hist.isLoading ? <Carregando linhas={2} /> : hist.error ? <QueryErrorCard error={hist.error} onRetry={() => hist.refetch()} /> : !hist.data?.length ? <EstadoVazio texto="Sem registro de identificação (documento gravado antes do histórico existir)." dica="" /> : (
                  <ul className="space-y-1">{hist.data.map((h) => (
                    <li key={h.id}><b>{h.acao === "confirmado" ? "Confirmou" : h.acao === "corrigido" ? "Corrigiu" : "Escolheu manualmente"}</b> {porId.get(h.colaborador_id)?.nome ?? "—"}
                      {h.acao === "corrigido" && <> (sistema sugeriu {porId.get(h.sugerido_colaborador_id ?? "")?.nome ?? "—"})</>}
                      {h.sugerido_por && <> · sugestão pelo {h.sugerido_por}{h.lido_da_imagem ? ", lido da imagem" : ""}</>}
                      <span className="block text-xs text-muted-foreground">{h.usuario_nome ?? "usuário"} · {new Date(h.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {h.arquivo_origem} pág. {h.paginas.join(", ")}</span></li>))}</ul>)}
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
