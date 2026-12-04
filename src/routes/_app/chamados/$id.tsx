import { createFileRoute } from "@tanstack/react-router";
import { CarregandoInline } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { PRECISA_MOTIVO, STATUS_LABEL, proximosStatus, type StatusChamado } from "@/lib/chamados";
import { useChamado, useConversaChamado, useInvalidarChamados, useItens, useMembros, usePerfis, useServicos, useSetores } from "@/components/chamados/dados";
import { SeloPrioridade, SeloSla, SeloStatus, fmtDataHora } from "@/components/chamados/Selos";

export const Route = createFileRoute("/_app/chamados/$id")({
  component: Detalhe,
  head: () => ({ meta: [
    { title: "Chamado | Norauto" }, { name: "description", content: "Detalhe do chamado com conversa, histórico de status e prazos de SLA." },
    { property: "og:title", content: "Chamado | Norauto" }, { property: "og:description", content: "Detalhe do chamado." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

function Detalhe() {
  const { id } = Route.useParams();
  const { user, isAnyRole } = useAuth();
  const chamado = useChamado(id), setores = useSetores(), servicos = useServicos(), itens = useItens(), membros = useMembros(), perfis = usePerfis();
  const invalidar = useInvalidarChamados();
  const det = useConversaChamado(id, !!chamado.data && !chamado.error);
  const conversa = usePaginacao(det.data?.interacoes ?? []);
  const historico = usePaginacao(det.data?.historico ?? []);
  const [texto, setTexto] = useState(""), [interna, setInterna] = useState(false), [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const c = chamado.data;
  const dependencias = [chamado, setores, servicos, itens, membros, perfis];
  const retry = () => { dependencias.forEach((q) => void q.refetch()); if (c) void det.refetch(); };
  const erro = dependencias.find((q) => q.error)?.error;
  if (erro) return <QueryErrorCard error={erro} onRetry={retry} />;
  if (chamado.isPending) return <Card className="p-4"><CarregandoInline /></Card>;
  if (!c) return <Card className="p-4 text-sm text-muted-foreground">Chamado não encontrado ou sem acesso.</Card>;
  if (dependencias.some((q) => q.isPending)) return <Card className="p-4"><CarregandoInline /></Card>;
  const atende = isAnyRole(["admin", "gerente_geral"]) || (membros.data ?? []).some((m) => m.setor_id === c.setor_id && m.user_id === user?.id);
  const dono = c.solicitante_id === user?.id;
  const acoes = proximosStatus(c, { atende, dono });
  const nome = (u: string | null) => (u ? perfis.data?.get(u) ?? "—" : "Sistema");

  const mudar = async (para: StatusChamado) => {
    if (PRECISA_MOTIVO.includes(para) && !motivo.trim()) return toast.error("Informe o motivo no campo ao lado.");
    setOcupado(true);
    const { error } = await supabase.rpc("chamado_mudar_status", { _id: c.id, _para: para, _motivo: motivo.trim() });
    setOcupado(false);
    if (error) return toast.error(error.message);
    setMotivo(""); toast.success(`Status: ${STATUS_LABEL[para]}`); await invalidar();
  };
  const comentar = async () => {
    if (!texto.trim() || !user) return;
    setOcupado(true);
    const { error } = await supabase.from("chamado_interacoes").insert({ chamado_id: c.id, autor_id: user.id, autor_nome: perfis.data?.get(user.id) ?? user.email ?? null, texto: texto.trim(), interna: atende && interna });
    setOcupado(false);
    if (error) return toast.error(error.message);
    setTexto(""); await invalidar();
  };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="space-y-3 p-4 lg:col-span-2">
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">Nº {c.numero} — {c.titulo}</h2><SeloPrioridade p={c.prioridade} /><SeloStatus s={c.status} /></div>
        <p className="text-xs text-muted-foreground">{setores.data?.find((s) => s.id === c.setor_id)?.nome} · {servicos.data?.find((s) => s.id === c.servico_id)?.nome}{c.item_id ? ` · ${itens.data?.find((i) => i.id === c.item_id)?.nome}` : ""} · aberto por {c.solicitante_nome ?? nome(c.solicitante_id)} em {fmtDataHora(c.created_at)}</p>
        <p className="whitespace-pre-wrap text-sm">{c.descricao}</p>
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Conversa</p>
          {det.error ? <QueryErrorCard error={det.error} onRetry={() => void det.refetch()} />
            : det.isPending ? <CarregandoInline />
            : !det.data?.interacoes.length ? <p className="text-sm text-muted-foreground">Nenhuma mensagem registrada.</p>
            : conversa.itens.map((i) => (
            <div key={i.id} className={`rounded-md border p-2 text-sm ${i.interna ? "bg-muted/40" : ""}`}>
              <p className="text-xs text-muted-foreground">{i.autor_nome ?? nome(i.autor_id)} · {fmtDataHora(i.created_at)}{i.interna ? " · nota interna" : ""}</p>
              <p className="whitespace-pre-wrap">{i.texto}</p>
            </div>
          ))}
          {!det.error && !det.isPending && <Paginacao {...conversa} />}
          {!["encerrado", "cancelado"].includes(c.status) && <>
            <Textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma mensagem" />
            <div className="flex items-center gap-3">
              <Button size="sm" disabled={ocupado || !texto.trim()} onClick={comentar}>Enviar</Button>
              {atende && <label className="flex items-center gap-1 text-xs"><Checkbox checked={interna} onCheckedChange={(v) => setInterna(!!v)} />Nota interna (o solicitante não vê)</label>}
            </div>
          </>}
        </div>
      </Card>
      <div className="space-y-4">
        <Card className="space-y-2 p-4 text-sm">
          <p className="font-medium">Prazos</p>
          <p>Resposta até {fmtDataHora(c.prazo_resposta)} <SeloSla c={c} tipo="resposta" /></p>
          <p>Solução até {fmtDataHora(c.prazo_solucao)} <SeloSla c={c} tipo="solucao" /></p>
          {c.pausado_min > 0 && <p className="text-xs text-muted-foreground">Pausado {Math.round(c.pausado_min / 60)} h no total (teto de 5 dias).</p>}
          <p className="text-xs text-muted-foreground">Atendente: {nome(c.atendente_id)}</p>
        </Card>
        {acoes.length > 0 && (
          <Card className="space-y-2 p-4">
            <p className="text-sm font-medium">Ações</p>
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (obrigatório para cancelar, reabrir ou aguardar terceiro)" />
            <div className="flex flex-wrap gap-2">{acoes.map((a) => <Button key={a} size="sm" variant={a === "cancelado" ? "destructive" : "outline"} disabled={ocupado} onClick={() => mudar(a)}>{a === "encerrado" ? "Confirmar solução" : STATUS_LABEL[a]}</Button>)}</div>
            {c.status === "resolvido" && dono && <p className="text-xs text-muted-foreground">Se não houver retorno, encerra sozinho em 3 dias úteis. Reabertura: uma vez, até 15 dias.</p>}
          </Card>
        )}
        <Card className="space-y-1 p-4 text-xs">
          <p className="text-sm font-medium">Histórico</p>
          {det.error ? <QueryErrorCard error={det.error} onRetry={() => void det.refetch()} />
            : det.isPending ? <CarregandoInline />
            : !det.data?.historico.length ? <p className="text-muted-foreground">Nenhuma alteração de status registrada.</p>
            : historico.itens.map((h) => <p key={h.id}>{fmtDataHora(h.created_at)} · {nome(h.usuario_id)}: {h.de ? `${STATUS_LABEL[h.de as StatusChamado] ?? h.de} → ` : ""}{STATUS_LABEL[h.para as StatusChamado] ?? h.para}{h.motivo ? ` — ${h.motivo}` : ""}</p>)}
          {!det.error && !det.isPending && <Paginacao {...historico} />}
        </Card>
      </div>
    </div>
  );
}
