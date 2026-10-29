import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Send, RefreshCw, Bot, User as UserIcon, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_app/assistente")({
  component: AssistantPage,
});

const SUGGESTIONS = [
  "Quais contratos vencem nos próximos 60 dias?",
  "Mostre o total bruto e glosa do contrato XYZ em 2025",
  "Listar medições aprovadas do contrato …",
];

function AssistantPage() {
  const [transport, setTransport] = useState<DefaultChatTransport<UIMessage> | null>(null);

  // Cria transport com bearer da sessão (sem isso, RLS bloqueia tudo)
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      const token = data.session?.access_token;
      setTransport(
        new DefaultChatTransport({
          api: "/api/chat",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      );
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!transport) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-muted-foreground">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Carregando assistente…
      </div>
    );
  }

  return <ChatWindow transport={transport} />;
}

function ChatWindow({ transport }: { transport: DefaultChatTransport<UIMessage> }) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, error } = useChat({
    transport,
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const busy = status === "submitted" || status === "streaming";

  const submit = async (text?: string) => {
    const t = (text ?? input).trim();
    if (!t || busy) return;
    setInput("");
    await sendMessage({ text: t });
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col p-4 sm:p-6 lg:p-8">
      <header className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold sm:text-2xl">Assistente IA</h1>
          <p className="text-xs text-muted-foreground">
            Pergunte sobre contratos, medições, vencimentos e totais. Os dados respeitam suas permissões.
          </p>
        </div>
      </header>

      <Card className="flex flex-1 min-h-0 flex-col overflow-hidden">
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {messages.length === 0 && (
            <div className="mx-auto max-w-md space-y-3 py-8 text-center">
              <Bot className="mx-auto h-10 w-10 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">
                Comece com uma pergunta ou escolha uma sugestão:
              </p>
              <div className="flex flex-col gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => submit(s)}
                    className="rounded-md border border-border bg-muted/30 px-3 py-2 text-left text-xs hover:bg-muted"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}

          {busy && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> pensando…
            </div>
          )}

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {error.message}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex items-center gap-2 border-t bg-background/60 p-3"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pergunte algo… (ex: vencimentos em 30 dias)"
            disabled={busy}
          />
          <Button type="submit" disabled={busy || !input.trim()} size="icon">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}

function MessageBubble({ message }: { message: UIMessage }) {
  const isUser = message.role === "user";
  const text = message.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .filter(Boolean)
    .join("");
  const toolParts = message.parts.filter((p) => p.type.startsWith("tool-"));

  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <div
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${
          isUser ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
        }`}
      >
        {isUser ? <UserIcon className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
      </div>
      <div className={`max-w-[85%] space-y-2 ${isUser ? "items-end" : ""}`}>
        {toolParts.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {toolParts.map((p, i) => (
              <Badge key={i} variant="outline" className="gap-1 text-[10px]">
                <Wrench className="h-2.5 w-2.5" />
                {p.type.replace("tool-", "")}
              </Badge>
            ))}
          </div>
        )}
        {text && (
          <div
            className={`whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${
              isUser
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-foreground"
            }`}
          >
            {text}
          </div>
        )}
      </div>
    </div>
  );
}
