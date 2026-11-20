import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, RefreshCw, Send, Wrench, User as UserIcon, ThumbsUp, ThumbsDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AcaoCard } from "./AcaoCard";
import { NoraAvatar } from "./NoraAvatar";

const SUGESTOES = [
  "Gere o resumo diário da operação",
  "Qual o status dos robôs?",
  "Agende uma preventiva para a placa ABC1D23 na próxima segunda",
  "Abra uma corretiva: veículo ABC1D23 com barulho no freio",
];

const ROTULO_FERRAMENTA: Record<string, string> = {
  resumo_diario: "Resumo do dia",
  buscar_ativos: "Busca de ativos",
  listar_solicitacoes: "Solicitações",
  status_robos: "Status dos robôs",
  listar_lancamentos: "Lançamentos",
  propor_agendar_preventiva: "Proposta de preventiva",
  propor_abrir_corretiva: "Proposta de corretiva",
  propor_lancamento: "Proposta de lançamento",
};

/** Conversa com a Nora; salva as mensagens na conta ao fim de cada resposta. */
export function NoraChat({ conversaId, iniciais, token }: { conversaId: string; iniciais: UIMessage[]; token: string }) {
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [falhaSalvar, setFalhaSalvar] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const transport = useMemo(
    () => new DefaultChatTransport<UIMessage>({ api: "/api/chat", headers: { Authorization: `Bearer ${token}` }, body: { conversaId } }),
    [token, conversaId],
  );
  const { messages, sendMessage, status, error, regenerate, stop, clearError } = useChat({ id: conversaId, messages: iniciais, transport });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);
  useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy, conversaId]);

  // Persiste ao terminar uma resposta
  const salvos = useRef(new Set(iniciais.map((m) => m.id)));
  useEffect(() => {
    if (status !== "ready" || messages.length === 0) return;
    const novos = messages.filter((m) => !salvos.current.has(m.id));
    if (!novos.length) return;
    (async () => {
      const { error: e } = await supabase.from("nora_mensagens").upsert(
        novos.map((m) => ({ conversa_id: conversaId, msg_id: m.id, role: m.role, parts: m.parts as any })),
        { onConflict: "conversa_id,msg_id" },
      );
      if (e) { console.error("Falha ao salvar conversa", e); setFalhaSalvar(true); return; }
      setFalhaSalvar(false);
      novos.forEach((m) => salvos.current.add(m.id));
      const primeira = messages.find((m) => m.role === "user");
      const texto = primeira?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();
      const upd: { updated_at: string; titulo?: string } = { updated_at: new Date().toISOString() };
      if (texto && salvos.current.size <= 2) upd.titulo = texto.slice(0, 60);
      await supabase.from("nora_conversas").update(upd).eq("id", conversaId);
      qc.invalidateQueries({ queryKey: ["nora_conversas"] });
    })();
  }, [status, messages, conversaId, qc]);

  // Perguntas frequentes do próprio usuário viram sugestões iniciais.
  const frequentes = useQuery({
    queryKey: ["nora_frequentes"],
    enabled: messages.length === 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("nora_mensagens").select("parts").eq("role", "user").order("created_at", { ascending: false }).limit(300);
      const cont = new Map<string, { t: string; n: number }>();
      for (const r of data ?? []) {
        const t = ((r.parts as any[]) ?? []).map((p) => (p?.type === "text" ? p.text : "")).join(" ").trim();
        if (t.length < 6 || t.length > 160) continue;
        const k = t.toLowerCase().replace(/\s+/g, " ");
        const c = cont.get(k) ?? { t, n: 0 };
        c.n++;
        cont.set(k, c);
      }
      return [...cont.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 4).map((c) => c.t);
    },
  });
  const sugestoes = [...(frequentes.data ?? []), ...SUGESTOES.filter((s) => !(frequentes.data ?? []).some((f) => f.toLowerCase() === s.toLowerCase()))].slice(0, 4);
  const textoDe = (m?: UIMessage) => (m?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();

  const enviar = (t?: string) => {
    const texto = (t ?? input).trim();
    if (!texto || busy) return;
    if (error) clearError();
    setInput("");
    void sendMessage({ text: texto });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6" aria-live="polite">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md space-y-3 py-8 text-center">
            <NoraAvatar className="mx-auto h-12 w-12" />
            <p className="text-sm text-muted-foreground">Oi, eu sou a Nora. Consulto a operação e preparo ações para você confirmar.</p>
            <div className="flex flex-col gap-2">
              {sugestoes.map((s) => (
                <button key={s} type="button" onClick={() => enviar(s)} className="min-h-11 rounded-md border border-border bg-muted/30 px-3 py-2 text-left text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={m.id}>
            <Mensagem m={m} />
            {m.role === "assistant" && !(busy && i === messages.length - 1) && textoDe(m) && (
              <Avaliar conversaId={conversaId} msgId={m.id} pergunta={textoDe(messages.slice(0, i).reverse().find((x) => x.role === "user"))} resposta={textoDe(m)} />
            )}
          </div>
        ))}
        {status === "submitted" && (
          <div className="flex items-center gap-3" role="status">
            <NoraAvatar className="h-8 w-8 shrink-0" />
            <div className="flex items-center gap-2 rounded-2xl border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <span className="flex gap-1" aria-hidden>
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground" />
              </span>
              Nora está consultando…
            </div>
          </div>
        )}
        {status === "streaming" && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Nora está escrevendo…
            <button type="button" onClick={() => stop()} className="min-h-8 rounded px-2 text-primary underline-offset-2 hover:underline">Parar</button>
          </div>
        )}
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="flex-1">{mensagemErro(error)}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => { clearError(); void regenerate(); }}>Tentar de novo</Button>
          </div>
        )}
        {falhaSalvar && !error && (
          <div role="alert" className="rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-foreground">
            A resposta chegou, mas não consegui salvar esta conversa na sua conta. Ela pode sumir ao recarregar.
          </div>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); enviar(); }} className="flex items-end gap-2 border-t bg-background/60 p-3">
        <Textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }}
          placeholder="Fale com a Nora…"
          aria-label="Mensagem para a Nora"
          rows={1}
          className="max-h-40 min-h-11 resize-none"
        />
        <Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={busy || !input.trim()} aria-label="Enviar">
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}

/** 👍/👎 por resposta; as negativas vão para revisão do administrador. */
function Avaliar({ conversaId, msgId, pergunta, resposta }: { conversaId: string; msgId: string; pergunta: string; resposta: string }) {
  const [nota, setNota] = useState<1 | -1 | null>(null);
  const [comentando, setComentando] = useState(false);
  const [comentario, setComentario] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.from("nora_avaliacoes").select("nota").eq("msg_id", msgId).maybeSingle().then(({ data }) => { if (vivo && data) setNota(data.nota as 1 | -1); });
    return () => { vivo = false; };
  }, [msgId]);
  const gravar = async (n: 1 | -1, c?: string) => {
    setSalvando(true);
    const { error } = await supabase.from("nora_avaliacoes").insert({ conversa_id: conversaId, msg_id: msgId, nota: n, comentario: c || null, pergunta: pergunta.slice(0, 2000), resposta: resposta.slice(0, 4000) });
    setSalvando(false);
    if (error) return toast.error("Não consegui salvar sua avaliação.");
    setNota(n); setComentando(false);
    toast.success(n === 1 ? "Obrigado! A Nora vai manter esse jeito." : "Obrigado! Um administrador vai revisar esta resposta.");
  };
  if (nota) return <p className="ml-11 mt-1 text-3xs text-muted-foreground">{nota === 1 ? "Você achou útil" : "Enviado para revisão"}</p>;
  return (
    <div className="ml-11 mt-1 space-y-2">
      <div className="flex items-center gap-1">
        <button type="button" disabled={salvando} onClick={() => gravar(1)} className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Resposta útil"><ThumbsUp className="h-3.5 w-3.5" /></button>
        <button type="button" disabled={salvando} onClick={() => setComentando((v) => !v)} className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Resposta não ajudou"><ThumbsDown className="h-3.5 w-3.5" /></button>
      </div>
      {comentando && (
        <div className="flex max-w-md flex-col gap-2">
          <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={2} placeholder="O que faltou ou estava errado? (opcional)" aria-label="Comentário da avaliação" className="text-xs" maxLength={1000} />
          <Button type="button" size="sm" variant="outline" className="w-fit" disabled={salvando} onClick={() => gravar(-1, comentario.trim())}>Enviar avaliação</Button>
        </div>
      )}
    </div>
  );
}

function Mensagem({ m }: { m: UIMessage }) {
  const eu = m.role === "user";
  return (
    <div className={`flex gap-3 ${eu ? "flex-row-reverse" : ""}`}>
      {eu ? (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><UserIcon className="h-4 w-4" /></div>
      ) : <NoraAvatar className="h-8 w-8 shrink-0" />}
      <div className={`flex min-w-0 max-w-[88%] flex-col gap-2 ${eu ? "items-end" : ""}`}>
        {m.parts.map((p, i) => {
          if (p.type === "text") {
            return eu ? (
              <div key={i} className="whitespace-pre-wrap break-words rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">{p.text}</div>
            ) : (
              <div key={i} className="prose prose-sm max-w-none break-words text-foreground dark:prose-invert [&_table]:block [&_table]:overflow-x-auto"><ReactMarkdown>{p.text}</ReactMarkdown></div>
            );
          }
          if (p.type.startsWith("tool-")) {
            const nome = p.type.slice(5);
            const tp = p as any;
            if (nome.startsWith("propor_") && tp.state === "output-available" && tp.output?.acao_id) {
              return <AcaoCard key={i} acaoId={tp.output.acao_id} />;
            }
            return (
              <Badge key={i} variant="outline" className="w-fit gap-1 text-3xs">
                <Wrench className="h-2.5 w-2.5" aria-hidden />
                {ROTULO_FERRAMENTA[nome] ?? nome}
                {tp.state === "output-error" ? " · falhou" : tp.state === "output-available" ? "" : "…"}
              </Badge>
            );
          }
          return null;
        })}
      </div>
    </div>
  );
}

/** Texto amigável para falha no envio, sem detalhes técnicos. */
function mensagemErro(e: Error): string {
  const t = (e.message || "").toLowerCase();
  if (typeof navigator !== "undefined" && !navigator.onLine) return "Sem conexão com a internet. Verifique e tente de novo.";
  if (t.includes("401") || t.includes("unauthor")) return "Sua sessão expirou. Recarregue a página e entre de novo.";
  if (t.includes("429") || t.includes("limit")) return "Muitas perguntas seguidas. Aguarde um instante e tente de novo.";
  if (t.includes("402") || t.includes("crédit") || t.includes("credit")) return "A Nora está sem créditos de IA no momento. Avise o administrador.";
  return "Não consegui responder agora. Tente de novo.";
}
