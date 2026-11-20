import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, ImagePlus, Loader2, Send, Wand2, X, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { NAV } from "@/components/navegacao";
import { escreverChamadoIA } from "@/lib/tickets.functions";

export const TIPOS = { melhoria: "Melhoria", erro: "Erro / algo não funciona", duvida: "Dúvida", acesso: "Acesso / permissão" } as const;
export const PRIORIDADES = { baixa: "Baixa", media: "Média", alta: "Alta", critica: "Crítica (parou a operação)" } as const;
const TELAS = NAV.flatMap((g) => g.items.map((i) => ({ to: i.to, label: `${g.label} › ${i.label}` })));
const areaDa = (rota: string) => { const m = rota.split("/")[1] ?? ""; return ["rh", "folha", "sgg", "epi", "escalas"].includes(m) ? "rh" : ["financeiro", "financiamento", "orcamento", "faturamento"].includes(m) ? "financeiro" : ["frota", "gestao-frota", "abastecimento", "pneus"].includes(m) ? "frota" : ["manutencao", "painel-manutencao", "custos-manutencao"].includes(m) ? "manutencao" : ["medicoes", "contratos"].includes(m) ? "medicoes" : "sistema"; };
type Print = { id: string; file: Blob; url: string };
const MAX_PRINTS = 5;

async function paraDataUrl(b: Blob, max = 1400): Promise<string> {
  const img = await createImageBitmap(b);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

export function NovoChamado({ telaInicial, onCriado }: { telaInicial?: string; onCriado: (id: string) => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const escrever = useServerFn(escreverChamadoIA);
  const input = useRef<HTMLInputElement>(null);
  const [tela, setTela] = useState(telaInicial ?? "");
  const [tipo, setTipo] = useState<keyof typeof TIPOS>("melhoria");
  const [prioridade, setPrioridade] = useState<keyof typeof PRIORIDADES>("media");
  const [relato, setRelato] = useState("");
  const [prints, setPrints] = useState<Print[]>([]);
  const [f, setF] = useState({ titulo: "", problema: "", solicitacao: "", criterios: "" });
  const [perguntas, setPerguntas] = useState<string[]>([]);
  const [ia, setIa] = useState(false);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (telaInicial) setTela(telaInicial); }, [telaInicial]);

  function addPrints(files: (Blob | File)[]) {
    const imgs = files.filter((x) => x.type.startsWith("image/") && x.size <= 8_000_000);
    if (imgs.length < files.length) toast.error("Só imagens de até 8 MB.");
    setPrints((p) => [...p, ...imgs.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))].slice(0, MAX_PRINTS));
  }
  function colar(e: React.ClipboardEvent) {
    const fs = [...e.clipboardData.items].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter(Boolean) as File[];
    if (fs.length) { e.preventDefault(); addPrints(fs); toast.success("Print colado."); }
  }
  async function capturar() {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const v = document.createElement("video"); v.srcObject = stream; v.muted = true; await v.play();
      await new Promise((r) => setTimeout(r, 300));
      const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d")!.drawImage(v, 0, 0);
      stream.getTracks().forEach((t) => t.stop());
      const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
      if (b) { addPrints([b]); toast.success("Tela capturada."); }
    } catch { toast.error("Captura cancelada ou não permitida pelo navegador. Você pode colar um print (Ctrl+V)."); }
  }
  async function comIa() {
    if (relato.trim().length < 5) return toast.error("Escreva com suas palavras o que precisa (pelo menos uma frase).");
    setIa(true);
    try {
      const imagens = await Promise.all(prints.slice(0, 3).map((p) => paraDataUrl(p.file)));
      const r = await escrever({ data: { texto: relato, tela: TELAS.find((t) => t.to === tela)?.label ?? tela, tipo, imagens } });
      setF({ titulo: r.titulo, problema: r.problema, solicitacao: r.solicitacao, criterios: r.criterios.map((c) => `- ${c}`).join("\n") });
      if (r.tipo in TIPOS) setTipo(r.tipo as keyof typeof TIPOS);
      if (r.prioridade in PRIORIDADES) setPrioridade(r.prioridade as keyof typeof PRIORIDADES);
      setPerguntas(r.perguntas);
      window.__lovableEvents?.track?.("project.chamado_ia_usada", { tipo: String(r.tipo), prints: Math.min(prints.length, 3), perguntas: r.perguntas.length });
      toast.success("A IA escreveu o chamado. Revise antes de enviar.");
    } catch (e) { toast.error((e as Error).message); } finally { setIa(false); }
  }
  async function salvar(enviar: boolean) {
    const titulo = f.titulo.trim() || relato.trim().split("\n")[0]!.slice(0, 120);
    if (!titulo) return toast.error("Informe o título ou descreva o pedido.");
    setEnviando(true);
    try {
      const criterios = f.criterios.split("\n").map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
      const partes = [f.problema && `Problema:\n${f.problema}`, f.solicitacao && `Solicitação:\n${f.solicitacao}`, criterios.length && `Critérios de aceite:\n${criterios.map((c) => `- ${c}`).join("\n")}`, relato && `Relato original:\n${relato}`].filter(Boolean);
      const { data: t, error } = await supabase.from("tickets").insert({ area: areaDa(tela), tipo, titulo, descricao: partes.join("\n\n"), autor_id: user!.id, tela_rota: tela || null, prioridade, criterios_aceite: criterios } as never).select("id,protocolo").single();
      if (error) throw error;
      const tk = t as { id: string; protocolo: string };
      let falhas = 0;
      for (const p of prints) {
        const path = `${user!.id}/${tk.id}/${p.id}.${p.file.type.includes("png") ? "png" : "jpg"}`;
        const up = await supabase.storage.from("ticket-anexos").upload(path, p.file, { contentType: p.file.type || "image/png" });
        if (up.error) { falhas++; continue; }
        const { error: e2 } = await supabase.from("ticket_attachments").insert({ ticket_id: tk.id, storage_path: path, mime: p.file.type || "image/png", legenda: "Print do solicitante", url_origem: tela || null } as never);
        if (e2) falhas++;
      }
      window.__lovableEvents?.track?.("project.chamado_aberto", { tipo: String(tipo), prioridade: String(prioridade), area: String(areaDa(tela)), prints: prints.length, com_ia: !!f.problema || !!f.solicitacao, enviado: enviar });
      if (enviar) { const { error: e3 } = await supabase.rpc("ticket_mudar_status", { _ticket: tk.id, _novo: "em_analise" }); if (!e3) window.__lovableEvents?.track?.("project.chamado_enviado", { origem: "abertura", tipo: String(tipo), prioridade: String(prioridade) }); }
      toast.success(`${tk.protocolo} ${enviar ? "enviado para a TI" : "salvo como rascunho"}${falhas ? ` · ${falhas} print(s) não anexado(s)` : ""}.`);
      prints.forEach((p) => URL.revokeObjectURL(p.url));
      setPrints([]); setRelato(""); setF({ titulo: "", problema: "", solicitacao: "", criterios: "" }); setPerguntas([]);
      await qc.invalidateQueries({ queryKey: ["tickets"] });
      onCriado(tk.id);
    } catch (e) { toast.error((e as Error).message); } finally { setEnviando(false); }
  }

  return (
    <Card className="grid gap-4 p-4" onPaste={colar}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1"><Label htmlFor="n-tela">Tela afetada</Label>
          <NativeSelect id="n-tela" value={tela} onChange={(e) => setTela(e.target.value)}><option value="">Sistema em geral</option>{TELAS.map((t) => <option key={t.to} value={t.to}>{t.label}</option>)}{tela && !TELAS.some((t) => t.to === tela) && <option value={tela}>{tela}</option>}</NativeSelect></div>
        <div className="grid gap-1"><Label htmlFor="n-tipo">Tipo</Label><NativeSelect id="n-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as keyof typeof TIPOS)}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
        <div className="grid gap-1"><Label htmlFor="n-pri">Prioridade</Label><NativeSelect id="n-pri" value={prioridade} onChange={(e) => setPrioridade(e.target.value as keyof typeof PRIORIDADES)}>{Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
      </div>
      <div>
        <Label htmlFor="n-relato">1. Conte com suas palavras o que precisa</Label>
        <Textarea id="n-relato" rows={4} value={relato} onChange={(e) => setRelato(e.target.value)} placeholder="Ex.: no relatório de avarias eu preciso filtrar por período antes de exportar, hoje exporto tudo e filtro no Excel." />
      </div>
      <div>
        <Label>2. Prints da tela (opcional, até {MAX_PRINTS})</Label>
        <div className="mt-1 flex flex-wrap items-center gap-2 rounded-md border border-dashed p-3"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addPrints([...e.dataTransfer.files]); }}>
          {prints.map((p) => (
            <div key={p.id} className="relative">
              <img src={p.url} alt="Print anexado" className="h-20 w-32 rounded border object-cover" />
              <button type="button" aria-label="Remover print" onClick={() => setPrints((x) => x.filter((y) => y.id !== p.id))} className="absolute -right-2 -top-2 rounded-full bg-destructive p-0.5 text-destructive-foreground"><X className="h-3 w-3" /></button>
            </div>
          ))}
          {prints.length < MAX_PRINTS && <>
            <Button type="button" size="sm" variant="outline" onClick={capturar}><Camera className="mr-1 h-4 w-4" />Capturar tela</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}><ImagePlus className="mr-1 h-4 w-4" />Enviar imagem</Button>
            <span className="text-xs text-muted-foreground">ou arraste aqui / cole com Ctrl+V</span>
          </>}
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPrints([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={comIa} disabled={ia}>{ia ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Wand2 className="mr-1 h-4 w-4" />}3. Escrever com IA</Button>
        <span className="text-xs text-muted-foreground">A IA lê seu relato e os prints e monta título, problema, solicitação e critérios. Você revisa tudo.</span>
      </div>
      {perguntas.length > 0 && (
        <div className="rounded-md border border-attention/40 bg-attention/10 p-3 text-sm"><b>A IA sugere completar:</b><ul className="ml-4 list-disc">{perguntas.map((p) => <li key={p}>{p}</li>)}</ul><span className="text-xs text-muted-foreground">Acrescente no relato e clique de novo em "Escrever com IA".</span></div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Label htmlFor="n-tit">Título</Label><Input id="n-tit" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></div>
        <div className="grid gap-1"><Label htmlFor="n-prob">Problema (hoje)</Label><Textarea id="n-prob" rows={3} value={f.problema} onChange={(e) => setF({ ...f, problema: e.target.value })} /></div>
        <div className="grid gap-1"><Label htmlFor="n-sol">Solicitação (o que deve mudar)</Label><Textarea id="n-sol" rows={3} value={f.solicitacao} onChange={(e) => setF({ ...f, solicitacao: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor="n-crit">Critérios de aceite (um por linha)</Label><Textarea id="n-crit" rows={3} value={f.criterios} onChange={(e) => setF({ ...f, criterios: e.target.value })} placeholder="- o filtro aplica antes da exportação" /></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => salvar(true)} disabled={enviando}>{enviando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}Enviar para a TI</Button>
        <Button variant="outline" onClick={() => salvar(false)} disabled={enviando}><Save className="mr-1 h-4 w-4" />Salvar rascunho</Button>
      </div>
    </Card>
  );
}
