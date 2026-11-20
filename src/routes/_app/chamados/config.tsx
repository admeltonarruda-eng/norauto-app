import { confirmar } from "@/components/Confirmar";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { PRIORIDADE_LABEL, type Prioridade } from "@/lib/chamados";
import { useInvalidarChamados, useItens, useMembros, usePerfis, useServicos, useSetores, useSla } from "@/components/chamados/dados";

export const Route = createFileRoute("/_app/chamados/config")({
  component: Config,
  head: () => ({ meta: [
    { title: "Configuração de chamados | Norauto" }, { name: "description", content: "Setores, serviços, itens, prazos de SLA e equipe de atendimento." },
    { property: "og:title", content: "Configuração de chamados | Norauto" }, { property: "og:description", content: "Catálogo e SLA da Central de chamados." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const PRS: Prioridade[] = ["P1", "P2", "P3", "P4"];

function Adicionar({ placeholder, onAdd }: { placeholder: string; onAdd: (nome: string) => Promise<void> }) {
  const [v, setV] = useState("");
  return (
    <div className="flex gap-2"><Input className="h-8" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
      <Button size="sm" variant="outline" disabled={!v.trim()} onClick={async () => { await onAdd(v.trim()); setV(""); }}><Plus className="mr-1 h-4 w-4" />Adicionar</Button></div>
  );
}

function Config() {
  const { isAnyRole } = useAuth();
  const pode = isAnyRole(["admin", "gerente_geral"]);
  const setores = useSetores(), servicos = useServicos(), itens = useItens(), sla = useSla(), membros = useMembros(), perfis = usePerfis();
  const invalidar = useInvalidarChamados();
  const [setorId, setSetorId] = useState("");
  const [novoMembro, setNovoMembro] = useState(""), [papel, setPapel] = useState<"atendente" | "supervisor">("atendente");
  const setor = (setores.data ?? []).find((s) => s.id === setorId) ?? setores.data?.[0];
  const ok = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; if (error) toast.error(error.message); else invalidar(); };
  if (!pode) return <Card className="p-4 text-sm text-muted-foreground">A configuração é feita pelo admin ou gerente geral.</Card>;
  if (!setor) return <Card className="p-4"><Adicionar placeholder="Novo setor" onAdd={(nome) => ok(supabase.from("chamado_setores").insert({ nome }))} /></Card>;
  const slaDo = (p: Prioridade) => (sla.data ?? []).find((s) => s.setor_id === setor.id && s.prioridade === p);
  const salvarSla = (p: Prioridade, campo: "tpr_horas" | "tmr_horas", valor: number) => {
    if (!(valor > 0)) return toast.error("Informe horas maiores que zero.");
    const atual = slaDo(p);
    return ok(atual ? supabase.from("chamado_sla").update(campo === "tpr_horas" ? { tpr_horas: valor } : { tmr_horas: valor }).eq("id", atual.id)
      : supabase.from("chamado_sla").insert({ setor_id: setor.id, prioridade: p, tpr_horas: campo === "tpr_horas" ? valor : valor, tmr_horas: valor }));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <Card className="space-y-2 p-3">
        <p className="text-sm font-medium">Setores</p>
        {(setores.data ?? []).map((s) => (
          <button aria-pressed={s.id === setor.id} key={s.id} onClick={() => setSetorId(s.id)} className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-sm ${s.id === setor.id ? "bg-muted font-medium" : ""}`}>
            {s.nome}{!(sla.data ?? []).some((x) => x.setor_id === s.id) && <span className="text-xs text-destructive">pendente</span>}{!s.ativo && <span className="text-xs text-muted-foreground">inativo</span>}
          </button>
        ))}
        <Adicionar placeholder="Novo setor" onAdd={(nome) => ok(supabase.from("chamado_setores").insert({ nome, ordem: (setores.data?.length ?? 0) + 1 }))} />
      </Card>
      <div className="space-y-4">
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between"><p className="font-medium">{setor.nome}</p>
            <label className="flex items-center gap-2 text-sm">Ativo <Switch checked={setor.ativo} onCheckedChange={(v) => ok(supabase.from("chamado_setores").update({ ativo: v }).eq("id", setor.id))} /></label></div>
          <p className="text-sm font-medium">Prazos de SLA (horas úteis)</p>
          {!(sla.data ?? []).some((x) => x.setor_id === setor.id) && <p className="text-xs text-destructive">Configuração pendente: sem prazos o setor não recebe chamados.</p>}
          <div className="grid gap-2 sm:grid-cols-4">{PRS.map((p) => (
            <div key={p} className="rounded border p-2 text-xs"><p className="mb-1 font-medium">{PRIORIDADE_LABEL[p]}</p>
              <label className="block">Resposta <Input key={`r${slaDo(p)?.tpr_horas}`} type="number" className="h-7" defaultValue={slaDo(p)?.tpr_horas ?? ""} onBlur={(e) => e.target.value && Number(e.target.value) !== slaDo(p)?.tpr_horas && salvarSla(p, "tpr_horas", Number(e.target.value))} /></label>
              <label className="block">Solução <Input key={`s${slaDo(p)?.tmr_horas}`} type="number" className="h-7" defaultValue={slaDo(p)?.tmr_horas ?? ""} onBlur={(e) => e.target.value && Number(e.target.value) !== slaDo(p)?.tmr_horas && salvarSla(p, "tmr_horas", Number(e.target.value))} /></label>
            </div>
          ))}</div>
        </Card>
        <Card className="space-y-2 p-4">
          <p className="font-medium">Serviços e itens</p>
          {(servicos.data ?? []).filter((s) => s.setor_id === setor.id).map((sv) => (
            <div key={sv.id} className="rounded border p-2">
              <div className="flex items-center justify-between text-sm"><span className={sv.ativo ? "font-medium" : "text-muted-foreground line-through"}>{sv.nome}</span>
                <Switch checked={sv.ativo} onCheckedChange={(v) => ok(supabase.from("chamado_servicos").update({ ativo: v }).eq("id", sv.id))} /></div>
              <div className="mt-1 flex flex-wrap gap-1">{(itens.data ?? []).filter((i) => i.servico_id === sv.id).map((i) => (
                <button key={i.id} title={i.ativo ? "Clique para desativar" : "Clique para reativar"} onClick={() => ok(supabase.from("chamado_itens").update({ ativo: !i.ativo }).eq("id", i.id))}
                  className={`rounded border px-2 py-0.5 text-xs ${i.ativo ? "" : "text-muted-foreground line-through"}`}>{i.nome}</button>
              ))}</div>
              <div className="mt-2"><Adicionar placeholder="Novo item" onAdd={(nome) => ok(supabase.from("chamado_itens").insert({ servico_id: sv.id, nome }))} /></div>
            </div>
          ))}
          <Adicionar placeholder="Novo serviço" onAdd={(nome) => ok(supabase.from("chamado_servicos").insert({ setor_id: setor.id, nome }))} />
        </Card>
        <Card className="space-y-2 p-4">
          <p className="font-medium">Equipe de atendimento</p>
          {(membros.data ?? []).filter((m) => m.setor_id === setor.id).map((m) => (
            <div key={m.id} className="flex items-center justify-between text-sm"><span>{perfis.data?.get(m.user_id) ?? m.user_id} · {m.papel === "supervisor" ? "Supervisor" : "Atendente"}</span>
              <Button size="icon" variant="ghost" aria-label="Remover membro" onClick={async () => { if (await confirmar("Remover este membro do setor?")) ok(supabase.from("chamado_membros").delete().eq("id", m.id)); }}><Trash2 className="h-4 w-4" /></Button></div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Select value={novoMembro} onValueChange={setNovoMembro}><SelectTrigger className="w-64"><SelectValue placeholder="Escolha a pessoa" /></SelectTrigger>
              <SelectContent>{[...(perfis.data ?? new Map()).entries()].map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent></Select>
            <Select value={papel} onValueChange={(v) => setPapel(v as typeof papel)}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="atendente">Atendente</SelectItem><SelectItem value="supervisor">Supervisor</SelectItem></SelectContent></Select>
            <Button size="sm" variant="outline" disabled={!novoMembro} onClick={async () => { await ok(supabase.from("chamado_membros").insert({ setor_id: setor.id, user_id: novoMembro, papel })); setNovoMembro(""); }}><Plus className="mr-1 h-4 w-4" />Adicionar</Button>
          </div>
          <p className="text-xs text-muted-foreground">Admin e gerente geral atendem todos os setores.</p>
        </Card>
      </div>
    </div>
  );
}
