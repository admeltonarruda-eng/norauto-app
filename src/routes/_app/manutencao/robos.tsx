import { ROBOS, avaliarRobo, type LockRow } from "@/lib/saude-robos";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/use-permissoes";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Status, StatusPill, type TomStatus } from "@/components/dados/StatusPill";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Bot, Pencil, Plus, RefreshCw, Search } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { forcarRobo } from "@/lib/forcar-robo.functions";
import { toast } from "sonner";
import { ProgressoAvaliador } from "@/components/robos/ProgressoAvaliador";
import { useWebMCP } from "use-webmcp-tool";
import { matchesRobot, robotFilters, ROBOT_STATUS } from "@/lib/robot-agent";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";

export const Route = createFileRoute("/_app/manutencao/robos")({
  head: () => ({
    meta: [
      { title: "Robôs e automações | Norauto" },
      { name: "description", content: "Cadastro e consulta dos robôs físicos por filial e acompanhamento dos robôs automáticos do sistema." },
      { property: "og:title", content: "Robôs e automações | Norauto" },
      { property: "og:description", content: "Cadastre, edite e acompanhe robôs físicos e automações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RobosPage,
});

const STATUS: Record<string, { rotulo: string; tom: TomStatus }> = {
  operando: { rotulo: "Operando", tom: "sucesso" },
  parado: { rotulo: "Parado", tom: "pausa" },
  em_manutencao: { rotulo: "Em manutenção", tom: "andamento" },
  alarme: { rotulo: "Em alarme", tom: "perigo" },
  desligado: { rotulo: "Desligado", tom: "neutro" },
};

type Robo = { id: string; codigo: string; nome: string; filial_id: string | null; local: string | null; status: string; ultima_leitura_em: string | null; observacao: string | null; ativo: boolean };
const VAZIO = { codigo: "", nome: "", filial_id: "", local: "", status: "operando", observacao: "", ativo: true };
const dataHora = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

function RobosPage() {
  const { pode } = usePermissoes();
  const podeEditar = pode("manutencao", "editar");
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [fStatus, setFStatus] = useState<"" | (typeof ROBOT_STATUS)[number]>("");
  const [inativos, setInativos] = useState(false);
  const [form, setForm] = useState<(typeof VAZIO & { id?: string }) | null>(null);

  const robos = useQuery({
    queryKey: ["manut_robos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_robos").select("*").order("codigo");
      if (error) throw error;
      return data as Robo[];
    },
  });
  const filiais = useQuery({
    queryKey: ["filiais-lista"],
    queryFn: async () => (await supabase.from("filiais").select("id,nome").order("nome")).data ?? [],
  });
  const autom = useQuery({
    queryKey: ["automation_locks"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("automation_locks").select("name,locked_until,last_status,last_run_at,last_ok_at,last_error,intervalo_min").order("name");
      if (error) throw error;
      return data;
    },
  });
  const forcarFn = useServerFn(forcarRobo);
  const { roles } = useAuth();
  const podeForcar = roles.includes("admin") || roles.includes("gerente_geral");
  const forcar = useMutation({
    mutationFn: (nome: string) => forcarFn({ data: { nome } }),
    onSuccess: (r) => {
      if (r.ok && r.status === "ok" && r.http >= 200 && r.http < 300 && r.http !== 202 && r.http !== 207) {
        toast.success("Execução concluída com sucesso.");
      } else if (r.status === "parcial" || r.http === 207) {
        toast.warning(`Execução parcial: ${r.erro ?? "há falhas que precisam de atenção."}`);
      } else if (r.status === "rodando" || r.http === 202) {
        toast.info(r.erro ?? "Execução iniciada; conclusão ainda não confirmada.");
      } else {
        toast.error(r.erro ?? `Não foi possível confirmar o sucesso da execução (HTTP ${r.http}).`);
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível forçar o robô."),
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["automation_locks"] }),
        qc.invalidateQueries({ queryKey: ["saude-robos"] }),
      ]);
    },
  });
  const automacoes: LockRow[] = [
    ...ROBOS.map((r) => autom.data?.find((a) => a.name === r.nome) ?? {
      name: r.nome, locked_until: null, last_run_at: null, last_ok_at: null, last_status: null, last_error: null,
    }),
    ...(autom.data ?? []).filter((a) => !ROBOS.some((r) => r.nome === a.name)),
  ];
  const leaseAtivo = (a: LockRow) => !!a.locked_until && Date.parse(a.locked_until) > Date.now();
  const nomeFilial = (id: string | null) => (filiais.data as any[] | undefined)?.find((f) => f.id === id)?.nome ?? "—";

  const lista = useMemo(() => {
    return (robos.data ?? []).filter(r => matchesRobot(r, { search: busca, status: fStatus, includeInactive: inativos }));
  }, [robos.data, busca, fStatus, inativos]);

  function applyAgentFilters(value: unknown) {
    const parsed = robotFilters.safeParse(value);
    if (!parsed.success) throw new Error("Filtro inválido: confira busca, status e mostrar inativos.");
    const next = parsed.data;
    if (next.search !== undefined) setBusca(next.search);
    if (next.status !== undefined) setFStatus(next.status);
    if (next.includeInactive !== undefined) setInativos(next.includeInactive);
  }

  useWebMCP({
    name: "list_visible_robots", description: "Read the physical robots currently shown, with the active search and status filters. Does not change the view.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    enabled: pode("manutencao", "ver"), annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () => runWebMCPTool("list_visible_robots", () => {
      if (robos.isLoading) return "Robôs carregando.";
      if (robos.error) throw new Error("Não foi possível carregar os robôs.");
      return lista.length ? lista.map(r => `${r.id}: ${r.codigo} · ${r.nome} · ${nomeFilial(r.filial_id)} · ${r.local ?? "—"} · ${r.status}`).join("\n") : "Nenhum robô no recorte atual.";
    }),
  });
  useWebMCP({
    name: "filter_visible_robots", description: "Set the robot screen's search, status or include-inactive filters; omitted filters remain unchanged. Does not edit records.",
    inputSchema: { type: "object", properties: {
      search: { type: "string", description: "Search code, name or location." },
      status: { type: "string", enum: ["", "operando", "parado", "em_manutencao", "alarme", "desligado"], description: "Status; empty means all." },
      includeInactive: { type: "boolean", description: "Whether to show inactive robots." },
    }, additionalProperties: false },
    enabled: pode("manutencao", "ver"), annotations: { readOnlyHint: false },
    execute: (value: unknown) => runWebMCPTool("filter_visible_robots", () => { applyAgentFilters(value); return "Filtros atualizados."; }),
  });

  const salvar = useMutation({
    mutationFn: async (f: typeof VAZIO & { id?: string }) => {
      const row = { codigo: f.codigo.trim().toUpperCase(), nome: f.nome.trim(), filial_id: f.filial_id || null, local: f.local.trim() || null, status: f.status, observacao: f.observacao.trim() || null, ativo: f.ativo, ultima_leitura_em: new Date().toISOString(), updated_at: new Date().toISOString() };
      const { error } = f.id ? await supabase.from("manut_robos").update(row).eq("id", f.id) : await supabase.from("manut_robos").insert(row);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Robô salvo."); setForm(null); qc.invalidateQueries({ queryKey: ["manut_robos"] }); },
    onError: (e: any) => toast.error(
      e?.code === "23505" ? "Já existe um robô com esse código." :
      e?.code === "42501" || /row-level/i.test(e?.message ?? "") ? "Você não tem permissão para salvar robôs nesta filial." :
      "Não foi possível salvar. Confira os campos e tente de novo."),
  });

  const erroForm = form && (!form.codigo.trim() ? "Informe o código." : !form.nome.trim() ? "Informe o nome." : !form.filial_id ? "Escolha a filial." : null);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Robôs físicos</h2>
            <p className="text-sm text-muted-foreground">Equipamentos da operação, por filial. Você vê só as filiais liberadas para você.</p>
          </div>
          {podeEditar && <Button onClick={() => setForm({ ...VAZIO })}><Plus className="mr-1 h-4 w-4" /> Novo robô</Button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input className="pl-8" placeholder="Buscar por código, nome ou local" value={busca} onChange={(e) => applyAgentFilters({ search: e.target.value })} aria-label="Buscar robôs" />
          </div>
          <NativeSelect value={fStatus} onChange={(e) => applyAgentFilters({ status: e.target.value })} aria-label="Filtrar por status" className="w-48">
            <option value="">Todos os status</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
          </NativeSelect>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={inativos} onChange={(e) => applyAgentFilters({ includeInactive: e.target.checked })} /> Mostrar inativos</label>
        </div>
        <Card className="overflow-hidden">
          {robos.isLoading ? <div className="p-4"><Carregando /></div> : robos.error ? (
            <QueryErrorCard error={robos.error} onRetry={() => { void robos.refetch(); }} title="Não foi possível carregar os robôs físicos" />
          ) : lista.length === 0 ? <div className="p-4"><EstadoVazio texto="Nenhum robô encontrado." dica={podeEditar ? "Use “Novo robô” para cadastrar o primeiro." : "Peça a um responsável da manutenção para cadastrar."} /></div> : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Código</TableHead><TableHead>Nome</TableHead><TableHead>Filial</TableHead><TableHead>Local</TableHead><TableHead>Status</TableHead><TableHead>Atualizado</TableHead>{podeEditar && <TableHead className="text-right">Ações</TableHead>}
                </TableRow></TableHeader>
                <TableBody>
                  {lista.map((r) => (
                    <TableRow key={r.id} className={r.ativo ? "" : "opacity-60"}>
                      <TableCell className="font-medium">{r.codigo}</TableCell>
                      <TableCell>{r.nome}{!r.ativo && <span className="ml-2 text-xs text-muted-foreground">(inativo)</span>}</TableCell>
                      <TableCell>{nomeFilial(r.filial_id)}</TableCell>
                      <TableCell>{r.local ?? "—"}</TableCell>
                      <TableCell><StatusPill status={r.status} mapa={STATUS} /></TableCell>
                      <TableCell>{dataHora(r.ultima_leitura_em)}</TableCell>
                      {podeEditar && <TableCell className="text-right">
                        <Button size="sm" variant="ghost" aria-label={`Editar ${r.codigo}`} onClick={() => setForm({ id: r.id, codigo: r.codigo, nome: r.nome, filial_id: r.filial_id ?? "", local: r.local ?? "", status: r.status, observacao: r.observacao ?? "", ativo: r.ativo })}><Pencil className="h-4 w-4" /></Button>
                      </TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Robôs do sistema (automações)</h2>
          <p className="text-sm text-muted-foreground">Rotinas automáticas de importação, medições e conferências. Elas são criadas pela equipe de sistemas; aqui você acompanha a situação.</p>
        </div>
        <Card className="overflow-hidden">
          {autom.isLoading ? <div className="p-4"><Carregando /></div> : autom.error ? (
            <QueryErrorCard error={autom.error} onRetry={() => { void autom.refetch(); }} title="Não foi possível consultar a situação das automações" />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Automação</TableHead><TableHead>Situação</TableHead><TableHead>Última execução</TableHead><TableHead>Último sucesso</TableHead><TableHead>Erro</TableHead><TableHead className="text-right">Ação</TableHead></TableRow></TableHeader>
                <TableBody>
                  {automacoes.map((a) => (
                    <TableRow key={a.name}>
                      <TableCell className="font-medium"><Bot className="mr-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />{ROBOS.find((r) => r.nome === a.name)?.titulo ?? a.name}</TableCell>
                      <TableCell>{(() => {
                        const def = ROBOS.find((r) => r.nome === a.name);
                        const s = def ? avaliarRobo(def, a) : null;
                        return s ? <span title={s.motivo}><Status dominio="robo" valor={s.status} /></span> : <span className="text-xs text-muted-foreground">Não monitorada</span>;
                      })()}</TableCell>
                      <TableCell>{dataHora(a.last_run_at)}</TableCell>
                      <TableCell>{dataHora(a.last_ok_at)}</TableCell>
                      <TableCell className="max-w-xs truncate text-xs text-muted-foreground" title={a.last_error ?? ""}>{a.last_error ?? "—"}</TableCell>
                      <TableCell className="text-right">{ROBOS.some((r) => r.nome === a.name) && <Button size="sm" variant="outline" disabled={!podeForcar || forcar.isPending || leaseAtivo(a) || autom.isFetching} title={!podeForcar ? "Só administrador ou gerente geral" : leaseAtivo(a) ? "Execução em andamento; aguarde o fim da trava ativa" : "Executar agora"} onClick={() => { if (!leaseAtivo(a)) forcar.mutate(a.name); }}><RefreshCw className={`h-4 w-4 ${forcar.isPending && forcar.variables === a.name ? "animate-spin" : ""}`} />{forcar.isPending && forcar.variables === a.name ? "Rodando…" : "Forçar agora"}</Button>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
        <ProgressoAvaliador />
      </section>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Editar robô" : "Novo robô"}</DialogTitle></DialogHeader>
          {form && (
            <form id="form-robo" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!erroForm) salvar.mutate(form); }}>
              <div className="space-y-1"><Label htmlFor="r-cod">Código *</Label><Input id="r-cod" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} placeholder="ROB-001" /></div>
              <div className="space-y-1"><Label htmlFor="r-nome">Nome *</Label><Input id="r-nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Robô de solda linha 2" /></div>
              <div className="space-y-1"><Label htmlFor="r-fil">Filial *</Label>
                <NativeSelect id="r-fil" value={form.filial_id} onChange={(e) => setForm({ ...form, filial_id: e.target.value })}>
                  <option value="">Escolha…</option>
                  {(filiais.data as any[] | undefined)?.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </NativeSelect>
              </div>
              <div className="space-y-1"><Label htmlFor="r-loc">Local</Label><Input id="r-loc" value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} placeholder="Galpão A" /></div>
              <div className="space-y-1"><Label htmlFor="r-st">Status</Label>
                <NativeSelect id="r-st" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
                </NativeSelect>
              </div>
              <label className="flex min-h-11 items-center gap-2 self-end text-sm"><input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} /> Ativo</label>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="r-obs">Observação</Label><Textarea id="r-obs" value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} /></div>
              {erroForm && <p className="text-xs text-destructive sm:col-span-2">{erroForm}</p>}
            </form>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button type="submit" form="form-robo" disabled={!!erroForm || salvar.isPending}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
