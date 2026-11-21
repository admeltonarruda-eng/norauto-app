import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { Maximize2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Carregando } from "@/components/EstadosLista";
import { usePermissoes } from "@/hooks/use-permissoes";
import { useAuth } from "@/hooks/use-auth";
import { NoraAvatar } from "./NoraAvatar";
import { NoraChat } from "./NoraChat";
import noraMascote from "@/assets/nora_rosto.png.asset.json";

type Canto = "br" | "bl" | "tr" | "tl";
const CHAVE_CANTO = "nora_botao_canto";
/** Posição só vale no celular; no computador o botão fica sempre no canto inferior direito. */
const CLASSE_CANTO: Record<Canto, string> = {
  br: "bottom-3 right-3",
  bl: "bottom-3 left-3",
  tr: "top-20 right-3",
  tl: "top-20 left-3",
};

/** Botão flutuante no canto da tela que abre a Nora (última conversa ou uma nova). Mesmo chat e regras do /assistente. */
export function NoraFlutuante() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { pode, ready } = usePermissoes();
  const { roles } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [conversaId, setConversaId] = useState<string | null>(null);
  const [canto, setCanto] = useState<Canto>("br");
  const [arraste, setArraste] = useState<{ x: number; y: number } | null>(null);
  const [dica, setDica] = useState(false);
  const inicio = useRef<{ x: number; y: number; moveu: boolean } | null>(null);
  const ignorarClique = useRef(false);
  const timerDica = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const salvo = window.localStorage.getItem(CHAVE_CANTO);
    if (salvo === "br" || salvo === "bl" || salvo === "tr" || salvo === "tl") setCanto(salvo);
  }, []);
  useEffect(() => () => { if (timerDica.current) clearTimeout(timerDica.current); }, []);

  const somenteMotorista = roles.length > 0 && roles.every((r) => r === "motorista");
  if (!ready || !pode("assistente", "ver") || somenteMotorista || pathname.startsWith("/assistente")) return null;

  const telaPequena = () => window.matchMedia("(max-width: 639px)").matches;
  const mostrarDica = () => {
    setDica(true);
    if (timerDica.current) clearTimeout(timerDica.current);
    timerDica.current = setTimeout(() => setDica(false), 2000);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "touch") mostrarDica();
    if (!telaPequena()) return;
    inicio.current = { x: e.clientX, y: e.clientY, moveu: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const i = inicio.current;
    if (!i) return;
    if (!i.moveu && Math.hypot(e.clientX - i.x, e.clientY - i.y) < 10) return;
    i.moveu = true;
    setArraste({ x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const i = inicio.current;
    inicio.current = null;
    if (!i?.moveu) return;
    ignorarClique.current = true;
    const direita = e.clientX > window.innerWidth / 2;
    const baixo = e.clientY > window.innerHeight / 2;
    const novo: Canto = `${baixo ? "b" : "t"}${direita ? "r" : "l"}` as Canto;
    setCanto(novo);
    setArraste(null);
    window.localStorage.setItem(CHAVE_CANTO, novo);
  };
  const dicaEsquerda = canto.endsWith("r");

  return (
    <>
      {aberto && <PainelNora conversaId={conversaId} setConversaId={setConversaId} fechar={() => setAberto(false)} />}
      {!aberto && (
        <button
          type="button"
          onClick={() => {
            if (ignorarClique.current) { ignorarClique.current = false; return; }
            setAberto(true);
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { inicio.current = null; setArraste(null); }}
          aria-label="Fale com a Nora"
          aria-describedby="nora-botao-dica"
          title="Fale com a Nora"
          style={arraste ? { left: arraste.x - 24, top: arraste.y - 24, right: "auto", bottom: "auto" } : undefined}
          className={`group fixed z-40 flex h-12 w-12 touch-none items-center justify-center rounded-full border-2 border-primary bg-card opacity-90 shadow-lg transition-transform hover:scale-105 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:bottom-6 sm:right-6 sm:left-auto sm:top-auto sm:h-16 sm:w-16 sm:touch-auto sm:opacity-100 ${CLASSE_CANTO[canto]} ${arraste ? "scale-110 opacity-100" : ""}`}
        >
          <img src={noraMascote.url} alt="" className="pointer-events-none h-full w-full rounded-full object-cover" draggable={false} />
          <span
            id="nora-botao-dica"
            role="tooltip"
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:right-full sm:left-auto sm:ml-0 sm:mr-2 ${dicaEsquerda ? "right-full mr-2" : "left-full ml-2"} ${dica ? "opacity-100" : "opacity-0"}`}
          >
            Fale com a Nora
            <span className="sr-only"> — no celular, arraste para mudar de canto</span>
          </span>
        </button>
      )}
    </>
  );
}

function PainelNora({ conversaId, setConversaId, fechar }: { conversaId: string | null; setConversaId: (id: string) => void; fechar: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["nora_flutuante", conversaId],
    queryFn: async () => {
      const { data: s } = await supabase.auth.getSession();
      let id = conversaId;
      if (!id) {
        const { data: ult, error } = await supabase.from("nora_conversas").select("id").order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw error;
        if (ult) id = ult.id;
        else {
          const { data: nova, error: e2 } = await supabase.from("nora_conversas").insert({}).select("id").single();
          if (e2) throw e2;
          id = nova.id;
          qc.invalidateQueries({ queryKey: ["nora_conversas"] });
        }
        setConversaId(id!);
      }
      const { data: msgs, error: e3 } = await supabase.from("nora_mensagens").select("msg_id,role,parts").eq("conversa_id", id!).order("created_at");
      if (e3) throw e3;
      return {
        id: id!,
        token: s.session?.access_token ?? "",
        mensagens: (msgs ?? []).map((m) => ({ id: m.msg_id, role: m.role, parts: m.parts })) as unknown as UIMessage[],
      };
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const nova = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("nora_conversas").insert({}).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["nora_conversas"] }); setConversaId(id); },
    onError: () => toast.error("Não foi possível criar a conversa."),
  });

  return (
    <section
      role="dialog"
      aria-label="Conversa com a Nora"
      className="fixed inset-x-2 bottom-2 top-16 z-40 flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:h-[min(640px,calc(100dvh-6rem))] sm:w-[400px]"
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <NoraAvatar className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Nora</p>
          <p className="truncate text-xs text-muted-foreground">Ações só valem depois do seu Confirmar</p>
        </div>
        <Button size="icon" variant="ghost" aria-label="Nova conversa" title="Nova conversa" onClick={() => nova.mutate()} disabled={nova.isPending}><Plus className="h-4 w-4" /></Button>
        {q.data && (
          <Button asChild size="icon" variant="ghost" aria-label="Abrir em tela cheia" title="Abrir em tela cheia">
            <Link to="/assistente/$conversaId" params={{ conversaId: q.data.id }} onClick={fechar}><Maximize2 className="h-4 w-4" /></Link>
          </Button>
        )}
        <Button size="icon" variant="ghost" aria-label="Fechar a Nora" onClick={fechar}><X className="h-4 w-4" /></Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        {q.isLoading || !q.data ? (q.isError ? <p className="p-4 text-sm text-muted-foreground">Não foi possível abrir a Nora agora.</p> : <Carregando />) : (
          <NoraChat key={q.data.id} conversaId={q.data.id} iniciais={q.data.mensagens} token={q.data.token} />
        )}
      </div>
    </section>
  );
}
