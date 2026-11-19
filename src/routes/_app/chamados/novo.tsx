import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { IMPACTO_LABEL, URGENCIA_LABEL, prazosDoChamado, prioridade, type Impacto, type Urgencia } from "@/lib/chamados";
import { useChamados, useInvalidarChamados, useItens, usePerfis, useServicos, useSetores, useSla } from "@/components/chamados/dados";
import { SeloPrioridade, fmtDataHora } from "@/components/chamados/Selos";
import { normNome } from "@/lib/colaborador-vinculo";

export const Route = createFileRoute("/_app/chamados/novo")({
  component: Novo,
  head: () => ({ meta: [
    { title: "Abrir chamado | Norauto" }, { name: "description", content: "Abra um chamado em 3 passos com prioridade e prazo calculados antes do envio." },
    { property: "og:title", content: "Abrir chamado | Norauto" }, { property: "og:description", content: "Abra um chamado com prazo calculado." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

function Novo() {
  const nav = useNavigate();
  const { user } = useAuth();
  const setores = useSetores(), servicos = useServicos(), itens = useItens(), sla = useSla(), chamados = useChamados(), perfis = usePerfis();
  const invalidar = useInvalidarChamados();
  const [passo, setPasso] = useState(1);
  const [setor, setSetor] = useState(""), [servico, setServico] = useState(""), [item, setItem] = useState("");
  const [titulo, setTitulo] = useState(""), [descricao, setDescricao] = useState("");
  const [impacto, setImpacto] = useState<Impacto>("medio"), [urgencia, setUrgencia] = useState<Urgencia>("media");
  const [enviando, setEnviando] = useState(false);

  const pr = prioridade(impacto, urgencia);
  const prazos = useMemo(() => prazosDoChamado(new Date(), pr, (sla.data ?? []).filter((s) => s.setor_id === setor)), [pr, sla.data, setor]);
  const duplicado = (chamados.data ?? []).find((c) => c.solicitante_id === user?.id && c.servico_id === servico && (c.item_id ?? "") === item && c.status !== "cancelado"
    && normNome(c.titulo) === normNome(titulo) && Date.now() - new Date(c.created_at).getTime() < 86_400_000);

  const enviar = async () => {
    if (!prazos || !user) return;
    setEnviando(true);
    try {
      const { data, error } = await supabase.from("chamados").insert({
        setor_id: setor, servico_id: servico, item_id: item || null, titulo: titulo.trim(), descricao: descricao.trim(),
        impacto, urgencia, prioridade: pr, solicitante_id: user.id, solicitante_nome: perfis.data?.get(user.id) ?? user.email ?? null,
        prazo_resposta: prazos.prazo_resposta.toISOString(), prazo_solucao: prazos.prazo_solucao.toISOString(),
      }).select("id,numero").single();
      if (error) throw error;
      toast.success(`Chamado nº ${data.numero} aberto.`);
      await invalidar();
      nav({ to: "/chamados/$id", params: { id: data.id } });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível abrir o chamado."); }
    finally { setEnviando(false); }
  };

  const svs = (servicos.data ?? []).filter((s) => s.setor_id === setor && s.ativo);
  const its = (itens.data ?? []).filter((i) => i.servico_id === servico && i.ativo);
  return (
    <Card className="max-w-2xl space-y-4 p-4">
      <p className="text-sm text-muted-foreground">Passo {passo} de 3</p>
      {passo === 1 && (
        <div className="space-y-3">
          <div><Label>Setor</Label>
            <Select value={setor} onValueChange={(v) => { setSetor(v); setServico(""); setItem(""); }}>
              <SelectTrigger><SelectValue placeholder="Para qual setor?" /></SelectTrigger>
              <SelectContent>{(setores.data ?? []).filter((s) => s.ativo).map((s) => <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>)}</SelectContent>
            </Select></div>
          <div><Label>Serviço</Label>
            <Select value={servico} disabled={!setor} onValueChange={(v) => { setServico(v); setItem(""); }}>
              <SelectTrigger><SelectValue placeholder="Escolha o serviço" /></SelectTrigger>
              <SelectContent>{svs.map((s) => <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>)}</SelectContent>
            </Select></div>
          {its.length > 0 && <div><Label>Item</Label>
            <Select value={item} onValueChange={setItem}>
              <SelectTrigger><SelectValue placeholder="Escolha o item" /></SelectTrigger>
              <SelectContent>{its.map((i) => <SelectItem key={i.id} value={i.id}>{i.nome}</SelectItem>)}</SelectContent>
            </Select></div>}
          {setor && !(sla.data ?? []).some((s) => s.setor_id === setor) && <p className="text-sm text-destructive">Este setor está com configuração pendente (sem prazos de SLA) — não recebe chamados ainda.</p>}
          <Button disabled={!servico || (its.length > 0 && !item) || !(sla.data ?? []).some((s) => s.setor_id === setor)} onClick={() => setPasso(2)}>Continuar</Button>
        </div>
      )}
      {passo === 2 && (
        <div className="space-y-3">
          <div><Label>Título</Label><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Resumo do problema ou pedido" /></div>
          <div><Label>Descrição</Label><Textarea rows={5} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que aconteceu, onde, desde quando" /></div>
          {duplicado && <p className="text-sm text-destructive">Você já abriu um chamado igual nas últimas 24 horas (nº {duplicado.numero}).</p>}
          <div className="flex gap-2"><Button variant="outline" onClick={() => setPasso(1)}>Voltar</Button>
            <Button disabled={titulo.trim().length < 5 || descricao.trim().length < 10 || !!duplicado} onClick={() => setPasso(3)}>Continuar</Button></div>
        </div>
      )}
      {passo === 3 && (
        <div className="space-y-3">
          <div><Label>Impacto</Label>
            <Select value={impacto} onValueChange={(v) => setImpacto(v as Impacto)}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(IMPACTO_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Urgência</Label>
            <Select value={urgencia} onValueChange={(v) => setUrgencia(v as Urgencia)}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(URGENCIA_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <p className="flex items-center gap-2">Prioridade: <SeloPrioridade p={pr} /></p>
            <p>Primeira resposta até: <b>{fmtDataHora(prazos?.prazo_resposta.toISOString() ?? null)}</b></p>
            <p>Solução até: <b>{fmtDataHora(prazos?.prazo_solucao.toISOString() ?? null)}</b></p>
          </div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => setPasso(2)}>Voltar</Button>
            <Button disabled={enviando || !prazos} onClick={enviar}>{enviando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Abrir chamado</Button></div>
        </div>
      )}
    </Card>
  );
}
