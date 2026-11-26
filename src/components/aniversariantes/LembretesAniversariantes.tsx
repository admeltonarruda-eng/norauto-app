import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { reenviarLembrete } from "@/lib/aniversariantes/aniversariantes.functions";

type Cfg = { id?: string; ativo: boolean; dias_antecedencia: number; hora_envio: string; canal: string; destinatarios: string };
const PADRAO: Cfg = { ativo: true, dias_antecedencia: 0, hora_envio: "08:00", canal: "app", destinatarios: "" };

export function LembretesAniversariantes() {
  const { isAnyRole } = useAuth();
  const admin = isAnyRole(["admin"]);
  const qc = useQueryClient();
  const reenviar = useServerFn(reenviarLembrete);
  const cfgQ = useQuery({ queryKey: ["aniv-cfg"], queryFn: async () => {
    const { data, error } = await supabase.from("config_lembretes_aniversario").select("*").order("criado_em").limit(1).maybeSingle();
    if (error) throw error; return data;
  } });
  const logQ = useQuery({ queryKey: ["aniv-log"], queryFn: async () => {
    const { data, error } = await supabase.from("log_lembretes_aniversario").select("id, colaborador_nome, dia_aniversario, tipo, canal, status, data_envio, mensagem_erro").order("criado_em", { ascending: false }).limit(50);
    if (error) throw error; return data ?? [];
  } });
  const [f, setF] = useState<Cfg>(PADRAO);
  useEffect(() => { const d = cfgQ.data; if (d) setF({ id: d.id, ativo: d.ativo, dias_antecedencia: d.dias_antecedencia, hora_envio: String(d.hora_envio).slice(0, 5), canal: d.canal, destinatarios: Array.isArray(d.destinatarios) ? (d.destinatarios as string[]).join(", ") : "" }); }, [cfgQ.data]);
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const lista = f.destinatarios.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    const ruim = lista.find((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (ruim) return toast.error(`E-mail inválido: ${ruim}`);
    if (f.canal !== "app" && !lista.length) return toast.error("Informe ao menos um e-mail para o canal escolhido.");
    setSalvando(true);
    const row = { ativo: f.ativo, dias_antecedencia: f.dias_antecedencia, hora_envio: f.hora_envio, canal: f.canal, destinatarios: lista };
    const r = f.id ? await supabase.from("config_lembretes_aniversario").update(row).eq("id", f.id).select("id") : await supabase.from("config_lembretes_aniversario").insert(row).select("id");
    setSalvando(false);
    if (r.error || !r.data?.length) return toast.error("Não foi possível salvar a configuração.");
    toast.success("Configuração salva — vale a partir da próxima execução.");
    qc.invalidateQueries({ queryKey: ["aniv-cfg"] });
  };

  if (cfgQ.error) return <QueryErrorCard error={cfgQ.error} onRetry={() => cfgQ.refetch()} />;
  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-lg border p-4">
        <div className="flex items-center gap-3"><Switch id="aniv-ativo" checked={f.ativo} disabled={!admin} onCheckedChange={(v) => setF({ ...f, ativo: v })} /><Label htmlFor="aniv-ativo">Lembretes ativos</Label></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label htmlFor="aniv-ant">Antecedência</Label>
            <NativeSelect id="aniv-ant" disabled={!admin} value={String(f.dias_antecedencia)} onChange={(e) => setF({ ...f, dias_antecedencia: Number(e.target.value) })}>
              <option value="0">No dia</option><option value="1">1 dia antes</option><option value="3">3 dias antes</option><option value="7">7 dias antes</option>
            </NativeSelect></div>
          <div><Label htmlFor="aniv-hora">Hora de envio</Label><Input id="aniv-hora" type="time" disabled={!admin} value={f.hora_envio} onChange={(e) => setF({ ...f, hora_envio: e.target.value })} /></div>
          <div><Label htmlFor="aniv-canal">Canal</Label>
            <NativeSelect id="aniv-canal" disabled={!admin} value={f.canal} onChange={(e) => setF({ ...f, canal: e.target.value })}>
              <option value="app">No sistema</option><option value="email">E-mail</option><option value="app_email">Sistema e e-mail</option>
            </NativeSelect></div>
        </div>
        <div><Label htmlFor="aniv-dest">E-mails destinatários</Label><Input id="aniv-dest" disabled={!admin} placeholder="rh@norautorentacar.com.br, ..." value={f.destinatarios} onChange={(e) => setF({ ...f, destinatarios: e.target.value })} /></div>
        <p className="text-xs text-muted-foreground">Horário de Brasília. {cfgQ.data?.atualizado_em ? `Última alteração em ${new Date(cfgQ.data.atualizado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` : "Ainda não configurado."}</p>
        {admin ? <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar configuração"}</Button> : <p className="text-sm text-muted-foreground">Somente administradores alteram a configuração.</p>}
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">Últimos lembretes</h3>
        {logQ.error ? <QueryErrorCard error={logQ.error} onRetry={() => logQ.refetch()} /> : !logQ.data?.length ? <p className="text-sm text-muted-foreground">Nenhum lembrete registrado ainda.</p> : (
          <ul className="divide-y rounded-lg border text-sm">
            {logQ.data.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                <span className="w-14 font-medium tabular-nums">{l.dia_aniversario}</span>
                <span className="flex-1">{l.colaborador_nome} · {l.tipo === "no_dia" ? "no dia" : "antecedência"} · {l.canal === "email" ? "e-mail" : "sistema"}</span>
                <span className={l.status === "falha" ? "text-destructive" : "text-muted-foreground"}>{l.status === "enviado" ? "Enviado" : l.status === "falha" ? `Falha: ${l.mensagem_erro ?? ""}` : "Ignorado"}</span>
                {l.status === "falha" && <Button size="sm" variant="outline" onClick={async () => {
                  try { const r = await reenviar({ data: { id: l.id } }); r.ok ? toast.success("Reenviado.") : toast.error("Falhou de novo."); } catch (e) { toast.error((e as Error).message); }
                  qc.invalidateQueries({ queryKey: ["aniv-log"] });
                }}>Reenviar</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
