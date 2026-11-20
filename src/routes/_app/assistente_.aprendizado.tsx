import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CabecalhoModulo } from "@/components/dados";
import { NoraAvatar } from "@/components/nora/NoraAvatar";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/_app/assistente_/aprendizado")({
  head: () => ({ meta: [
    { title: "Nora · Aprendizado" },
    { name: "description", content: "Preferências, instruções da operação e revisão das avaliações que ensinam a Nora." },
    { property: "og:title", content: "Nora · Aprendizado" },
    { property: "og:description", content: "Preferências, instruções e avaliações que ensinam a Nora." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Aprendizado,
});

function Aprendizado() {
  const { roles } = useAuth();
  const admin = roles.includes("admin");
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <header className="flex items-center gap-3">
        <NoraAvatar className="h-10 w-10" />
        <CabecalhoModulo titulo="Aprendizado da Nora" descricao="O que a Nora usa para melhorar a cada conversa. Nada aqui amplia permissões nem dispensa o clique em Confirmar." />
      </header>
      <Button asChild variant="ghost" size="sm"><Link to="/assistente"><ArrowLeft className="mr-1 h-4 w-4" /> Voltar à Nora</Link></Button>
      <Tabs defaultValue="pref">
        <TabsList>
          <TabsTrigger value="pref">Minhas preferências</TabsTrigger>
          {admin && <TabsTrigger value="instr">Instruções</TabsTrigger>}
          {admin && <TabsTrigger value="aval">Avaliações</TabsTrigger>}
        </TabsList>
        <TabsContent value="pref"><Preferencias /></TabsContent>
        {admin && <TabsContent value="instr"><Instrucoes /></TabsContent>}
        {admin && <TabsContent value="aval"><Avaliacoes /></TabsContent>}
      </Tabs>
    </div>
  );
}

function Preferencias() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["nora_pref"], queryFn: async () => (await supabase.from("nora_preferencias").select("*").maybeSingle()).data });
  const [f, setF] = useState({ filial: "", placas: "", formato: "", outras: "" });
  useEffect(() => { if (q.data) setF({ filial: q.data.filial ?? "", placas: q.data.placas ?? "", formato: q.data.formato ?? "", outras: q.data.outras ?? "" }); }, [q.data]);
  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("nora_preferencias").upsert({ user_id: user!.id, ...f, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => toast.success("Preferências salvas. A Nora usa a partir da próxima mensagem."),
    onError: () => toast.error("Não consegui salvar."),
  });
  const campo = (k: keyof typeof f, rotulo: string, ph: string) => (
    <label className="block space-y-1 text-sm"><span className="font-medium">{rotulo}</span>
      <Input value={f[k]} maxLength={300} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <Card className="max-w-xl space-y-3 p-4">
      {campo("filial", "Filial que mais acompanho", "Ex.: Belém")}
      {campo("placas", "Placas que acompanho", "Ex.: ABC1D23, QWE4R56")}
      {campo("formato", "Como prefiro as respostas", "Ex.: curtas, em tabela")}
      {campo("outras", "Outras preferências", "Ex.: sempre mostrar km atual")}
      <Button onClick={() => salvar.mutate()} disabled={salvar.isPending || !user}>Salvar</Button>
    </Card>
  );
}

function Instrucoes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["nora_instr"], queryFn: async () => (await supabase.from("nora_instrucoes").select("*").order("created_at")).data ?? [] });
  const [titulo, setTitulo] = useState(""); const [texto, setTexto] = useState("");
  const criar = async () => {
    const { error } = await supabase.from("nora_instrucoes").insert({ titulo: titulo.trim(), texto: texto.trim() });
    if (error) return toast.error("Não consegui salvar.");
    setTitulo(""); setTexto(""); qc.invalidateQueries({ queryKey: ["nora_instr"] }); toast.success("Instrução criada.");
  };
  const alternar = async (id: string, ativo: boolean) => {
    const { error } = await supabase.from("nora_instrucoes").update({ ativo, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return toast.error("Não consegui alterar.");
    qc.invalidateQueries({ queryKey: ["nora_instr"] });
  };
  return (
    <div className="space-y-4">
      <Card className="max-w-xl space-y-2 p-4">
        <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título (ex.: Termo 'parada')" maxLength={80} aria-label="Título" />
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Regra ou termo da operação que a Nora deve seguir" maxLength={2000} rows={3} aria-label="Instrução" />
        <Button onClick={criar} disabled={!titulo.trim() || !texto.trim()}>Adicionar instrução</Button>
      </Card>
      {q.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma instrução ainda.</p>}
      {q.data?.map((i) => (
        <Card key={i.id} className="flex flex-wrap items-start gap-3 p-3">
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">{i.titulo} {!i.ativo && <Badge variant="outline">Inativa</Badge>}</p><p className="whitespace-pre-wrap text-sm text-muted-foreground">{i.texto}</p></div>
          <Button size="sm" variant="outline" onClick={() => alternar(i.id, !i.ativo)}>{i.ativo ? "Desativar" : "Ativar"}</Button>
        </Card>
      ))}
    </div>
  );
}

function Avaliacoes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["nora_aval"], queryFn: async () => (await supabase.from("nora_avaliacoes").select("*").order("created_at", { ascending: false }).limit(200)).data ?? [] });
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const salvar = async (id: string, orientacao: string, ativa: boolean) => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("nora_avaliacoes").update({ orientacao: orientacao.trim() || null, orientacao_ativa: ativa && !!orientacao.trim(), revisado_por: u.user?.id, revisado_em: new Date().toISOString() }).eq("id", id);
    if (error) return toast.error("Não consegui salvar.");
    qc.invalidateQueries({ queryKey: ["nora_aval"] }); toast.success(ativa ? "Orientação ativa: a Nora passa a seguir." : "Orientação desativada.");
  };
  const lista = q.data ?? [];
  const neg = lista.filter((a) => a.nota === -1);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{lista.filter((a) => a.nota === 1).length} úteis · {neg.length} não ajudaram. Escreva a orientação correta e ative para a Nora aprender.</p>
      {neg.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma resposta mal avaliada.</p>}
      {neg.map((a) => {
        const v = rascunho[a.id] ?? a.orientacao ?? "";
        return (
          <Card key={a.id} className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleString("pt-BR")}</span>{a.orientacao_ativa ? <Badge>Ativa</Badge> : a.revisado_em ? <Badge variant="outline">Revisada</Badge> : <Badge variant="outline">Pendente</Badge>}</div>
            <p><span className="font-medium">Pergunta:</span> {a.pergunta || "—"}</p>
            <p className="line-clamp-4 text-muted-foreground"><span className="font-medium text-foreground">Resposta:</span> {a.resposta}</p>
            {a.comentario && <p><span className="font-medium">Comentário:</span> {a.comentario}</p>}
            <Textarea value={v} onChange={(e) => setRascunho({ ...rascunho, [a.id]: e.target.value })} rows={2} maxLength={400} placeholder="Orientação para a Nora (ex.: ao falar de preventiva atrasada, mostrar dias de atraso)" aria-label="Orientação" />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => salvar(a.id, v, true)} disabled={!v.trim()}>Ativar orientação</Button>
              {a.orientacao_ativa && <Button size="sm" variant="outline" onClick={() => salvar(a.id, v, false)}>Desativar</Button>}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
