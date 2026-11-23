import { createFileRoute } from "@tanstack/react-router";
import { confirmar } from "@/components/Confirmar";
import { CabecalhoModulo } from "@/components/dados";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Settings2, Trash2, Star } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_RULES, mergeRules, FORMULA_LABELS, SLA_MODELO_LABELS, type MeasurementRules, type ValorItemFormula, type SlaModelo } from "@/lib/measurement-rules";

export const Route = createFileRoute("/_app/regras")({ head: () => ({ meta: [{ title: "Regras · Norauto" }, { name: "description", content: "Perfis de regras aplicadas às medições." }, { property: "og:title", content: "Regras · Norauto" }, { property: "og:description", content: "Perfis de regras aplicadas às medições." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: Page });

type Profile = { id: string; nome: string; descricao: string | null; rules: any; is_default: boolean };

function Page() {
  const { isAnyRole } = useAuth();
  const canEdit = isAnyRole(["admin", "gestor"]);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Profile | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const { data: profiles = [] } = useQuery({
    queryKey: ["rule-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("measurement_rule_profiles").select("*").order("nome");
      if (error) throw error;
      return data as Profile[];
    },
  });

  const create = useMutation({
    mutationFn: async (f: FormData) => {
      const o = Object.fromEntries(f);
      const { error } = await supabase.from("measurement_rule_profiles").insert({
        nome: String(o.nome),
        descricao: String(o.descricao || ""),
        rules: DEFAULT_RULES as any,
      });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["rule-profiles"] }); setCreateOpen(false); toast.success("Perfil criado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: async (p: { id: string; nome: string; descricao: string; rules: MeasurementRules }) => {
      const { error } = await supabase.from("measurement_rule_profiles").update({
        nome: p.nome, descricao: p.descricao, rules: p.rules as any,
      }).eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["rule-profiles"] }); qc.invalidateQueries({ queryKey: ["contract-rules"] }); setEditing(null); toast.success("Perfil atualizado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("measurement_rule_profiles").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["rule-profiles"] }); toast.success("Perfil removido"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <CabecalhoModulo titulo="Regras de Medição" descricao={<>Perfis reutilizáveis aplicáveis a contratos. Cada contrato pode sobrescrever regras pontualmente.</>} />
        {canEdit && (
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Novo Perfil</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Novo Perfil de Regras</DialogTitle></DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); create.mutate(new FormData(e.currentTarget)); }} className="space-y-3">
                <div><Label>Nome</Label><Input name="nome" required /></div>
                <div><Label>Descrição</Label><Textarea name="descricao" /></div>
                <DialogFooter><Button type="submit">Criar com regras padrão</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {profiles.map((p) => {
          const r = mergeRules(p.rules);
          return (
            <Card key={p.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Settings2 className="h-4 w-4 text-primary" />
                    <h3 className="font-display text-lg font-semibold">{p.nome}</h3>
                    {p.is_default && <span className="inline-flex items-center gap-1 rounded bg-gold/20 px-2 py-0.5 text-3xs font-medium text-gold"><Star className="h-3 w-3" />Padrão</span>}
                  </div>
                  {p.descricao && <p className="mt-1 text-xs text-muted-foreground">{p.descricao}</p>}
                </div>
                {canEdit && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => setEditing(p)}>Editar</Button>
                    {!p.is_default && (
                      <Button size="icon" variant="ghost" onClick={async () => { if ((await confirmar("Remover perfil?"))) remove.mutate(p.id); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <DT label="Cálculo valor_item">{FORMULA_LABELS[r.valor_item.formula]}</DT>
                <DT label="SLA">{r.sla.habilitado ? "Habilitado" : "Desabilitado"}</DT>
                <DT label="Faixas SLA">{r.sla.faixas.length}</DT>
                <DT label="Indicadores SLA">{r.sla.indicadores.length}</DT>
                <DT label="CC obrigatório">{r.validacoes.cc_obrigatorio ? "Sim" : "Não"}</DT>
                <DT label="Fluxo aprovação">{r.fluxo_aprovacao.etapas.join(" → ")}</DT>
              </dl>
            </Card>
          );
        })}
        {profiles.length === 0 && <Card className="col-span-full p-12 text-center text-muted-foreground">Nenhum perfil cadastrado.</Card>}
      </div>

      {editing && (
        <ProfileEditor
          profile={editing}
          onClose={() => setEditing(null)}
          onSave={(nome, descricao, rules) => save.mutate({ id: editing.id, nome, descricao, rules })}
          saving={save.isPending}
        />
      )}
    </div>
  );
}

function DT({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-3xs uppercase text-muted-foreground">{label}</dt><dd className="font-medium">{children}</dd></div>;
}

export function ProfileEditor({ profile, onClose, onSave, saving }: { profile: Profile; onClose: () => void; onSave: (nome: string, descricao: string, rules: MeasurementRules) => void; saving: boolean }) {
  const [nome, setNome] = useState(profile.nome);
  const [descricao, setDescricao] = useState(profile.descricao ?? "");
  const [rules, setRules] = useState<MeasurementRules>(mergeRules(profile.rules));

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-dialog overflow-y-auto">
        <DialogHeader><DialogTitle>Editar Perfil: {profile.nome}</DialogTitle></DialogHeader>
        <div className="space-y-6">
          <section className="space-y-3">
            <h4 className="font-semibold">Identificação</h4>
            <div><Label>Nome</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} /></div>
            <div><Label>Descrição</Label><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} /></div>
          </section>

          <RulesEditor rules={rules} onChange={setRules} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => onSave(nome, descricao, rules)} disabled={saving}>Salvar alterações</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RulesEditor({ rules, onChange }: { rules: MeasurementRules; onChange: (r: MeasurementRules) => void }) {
  const set = <K extends keyof MeasurementRules>(k: K, v: MeasurementRules[K]) => onChange({ ...rules, [k]: v });

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-lg border p-4">
        <h4 className="font-semibold">Cálculo do valor_item</h4>
        <div>
          <Label>Fórmula</Label>
          <Select value={rules.valor_item.formula} onValueChange={(v) => set("valor_item", { ...rules.valor_item, formula: v as ValorItemFormula })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(FORMULA_LABELS) as ValorItemFormula[]).map(k => <SelectItem key={k} value={k}>{FORMULA_LABELS[k]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Casas decimais</Label>
          <Input type="number" min={0} max={6} value={rules.valor_item.casas_decimais}
            onChange={(e) => set("valor_item", { ...rules.valor_item, casas_decimais: Number(e.target.value) })} />
        </div>
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">SLA / Desempenho</h4>
          <div className="flex items-center gap-2">
            <Label htmlFor="sla-on" className="text-sm">Habilitado</Label>
            <Switch id="sla-on" checked={rules.sla.habilitado} onCheckedChange={(v) => set("sla", { ...rules.sla, habilitado: v })} />
          </div>
        </div>
        {rules.sla.habilitado && (
          <>
            <div>
              <Label>Modelo de avaliação</Label>
              <Select value={rules.sla.modelo} onValueChange={(v) => set("sla", { ...rules.sla, modelo: v as SlaModelo })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(SLA_MODELO_LABELS) as SlaModelo[]).map(k => <SelectItem key={k} value={k}>{SLA_MODELO_LABELS[k]}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="mt-1 text-2xs text-muted-foreground">
                {rules.sla.modelo === "hydro_ip"
                  ? "Modelo Norauto: cada indicador tem itens com tolerância. % NC define a nota (0–10), e a faixa correspondente aplica o fator de correção."
                  : "Modelo simples: cada indicador recebe uma nota de 0–100, ponderada pelos pesos; o score final cai em uma faixa de glosa."}
              </p>
            </div>

            {rules.sla.modelo === "hydro_ip" && (
              <div>
                <Label>Pontuação por % de Não Conformidade do indicador</Label>
                <div className="space-y-2">
                  {(rules.sla.pontuacao_nc ?? []).map((p, i) => (
                    <div key={i} className="grid grid-cols-[1fr,1fr,32px] items-center gap-2">
                      <Input type="number" value={p.max_pct} onChange={(e) => {
                        const a = [...(rules.sla.pontuacao_nc ?? [])]; a[i] = { ...p, max_pct: Number(e.target.value) };
                        set("sla", { ...rules.sla, pontuacao_nc: a });
                      }} placeholder="% NC ≤" />
                      <Input type="number" value={p.nota} onChange={(e) => {
                        const a = [...(rules.sla.pontuacao_nc ?? [])]; a[i] = { ...p, nota: Number(e.target.value) };
                        set("sla", { ...rules.sla, pontuacao_nc: a });
                      }} placeholder="Nota (0-10)" />
                      <Button size="icon" variant="ghost" onClick={() => set("sla", { ...rules.sla, pontuacao_nc: (rules.sla.pontuacao_nc ?? []).filter((_, j) => j !== i) })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  <Button size="sm" variant="outline" onClick={() => set("sla", { ...rules.sla, pontuacao_nc: [...(rules.sla.pontuacao_nc ?? []), { max_pct: 0, nota: 0 }] })}>
                    <Plus className="mr-1 h-3 w-3" />Adicionar linha
                  </Button>
                </div>
                <p className="mt-1 text-2xs text-muted-foreground">Para cada indicador: se % NC ≤ max_pct, recebe a respectiva nota (avaliação crescente).</p>
              </div>
            )}

            <div>
              <Label>
                {rules.sla.modelo === "hydro_ip"
                  ? "Faixas IP (nota ≥ min → glosa % e fator de correção)"
                  : "Faixas (score ≥ min → % de glosa)"}
              </Label>
              <div className="space-y-2">
                {rules.sla.faixas.map((f, i) => (
                  <div key={i} className={`grid items-center gap-2 ${rules.sla.modelo === "hydro_ip" ? "grid-cols-[70px,1fr,80px,80px,32px]" : "grid-cols-[80px,1fr,100px,32px]"}`}>
                    <Input type="number" value={f.min} onChange={(e) => {
                      const a = [...rules.sla.faixas]; a[i] = { ...f, min: Number(e.target.value) };
                      set("sla", { ...rules.sla, faixas: a });
                    }} />
                    <Input value={f.label} onChange={(e) => {
                      const a = [...rules.sla.faixas]; a[i] = { ...f, label: e.target.value };
                      set("sla", { ...rules.sla, faixas: a });
                    }} />
                    <Input type="number" step="0.5" value={f.glosa_pct} onChange={(e) => {
                      const a = [...rules.sla.faixas]; a[i] = { ...f, glosa_pct: Number(e.target.value) };
                      set("sla", { ...rules.sla, faixas: a });
                    }} placeholder="Glosa %" />
                    {rules.sla.modelo === "hydro_ip" && (
                      <Input type="number" step="0.01" value={f.fator ?? ""} onChange={(e) => {
                        const a = [...rules.sla.faixas]; a[i] = { ...f, fator: e.target.value === "" ? undefined : Number(e.target.value) };
                        set("sla", { ...rules.sla, faixas: a });
                      }} placeholder="Fator" />
                    )}
                    <Button size="icon" variant="ghost" onClick={() => set("sla", { ...rules.sla, faixas: rules.sla.faixas.filter((_, j) => j !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={() => set("sla", { ...rules.sla, faixas: [...rules.sla.faixas, { min: 0, glosa_pct: 0, label: "Nova faixa" }] })}>
                  <Plus className="mr-1 h-3 w-3" />Adicionar faixa
                </Button>
              </div>
            </div>

            <div>
              <Label>Indicadores</Label>
              <div className="space-y-3">
                {rules.sla.indicadores.map((ind, i) => (
                  <div key={i} className="rounded-md border p-3">
                    <div className="grid grid-cols-[140px,1fr,80px,32px] items-center gap-2">
                      <Input value={ind.codigo} onChange={(e) => {
                        const a = [...rules.sla.indicadores]; a[i] = { ...ind, codigo: e.target.value };
                        set("sla", { ...rules.sla, indicadores: a });
                      }} />
                      <Input value={ind.descricao} onChange={(e) => {
                        const a = [...rules.sla.indicadores]; a[i] = { ...ind, descricao: e.target.value };
                        set("sla", { ...rules.sla, indicadores: a });
                      }} />
                      <Input type="number" value={ind.peso} onChange={(e) => {
                        const a = [...rules.sla.indicadores]; a[i] = { ...ind, peso: Number(e.target.value) };
                        set("sla", { ...rules.sla, indicadores: a });
                      }} placeholder="Peso %" />
                      <Button size="icon" variant="ghost" onClick={() => set("sla", { ...rules.sla, indicadores: rules.sla.indicadores.filter((_, j) => j !== i) })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    {rules.sla.modelo === "hydro_ip" && (
                      <div className="mt-3 space-y-2 border-t pt-3">
                        <div className="text-2xs uppercase text-muted-foreground">Itens do indicador (com tolerância)</div>
                        {(ind.items ?? []).map((it, j) => (
                          <div key={j} className="grid grid-cols-[90px,1fr,80px,32px] items-center gap-2">
                            <Input value={it.codigo} onChange={(e) => {
                              const items = [...(ind.items ?? [])]; items[j] = { ...it, codigo: e.target.value };
                              const a = [...rules.sla.indicadores]; a[i] = { ...ind, items };
                              set("sla", { ...rules.sla, indicadores: a });
                            }} />
                            <Input value={it.descricao} onChange={(e) => {
                              const items = [...(ind.items ?? [])]; items[j] = { ...it, descricao: e.target.value };
                              const a = [...rules.sla.indicadores]; a[i] = { ...ind, items };
                              set("sla", { ...rules.sla, indicadores: a });
                            }} />
                            <Input type="number" value={it.tolerancia} onChange={(e) => {
                              const items = [...(ind.items ?? [])]; items[j] = { ...it, tolerancia: Number(e.target.value) };
                              const a = [...rules.sla.indicadores]; a[i] = { ...ind, items };
                              set("sla", { ...rules.sla, indicadores: a });
                            }} placeholder="Tol." />
                            <Button size="icon" variant="ghost" onClick={() => {
                              const items = (ind.items ?? []).filter((_, k) => k !== j);
                              const a = [...rules.sla.indicadores]; a[i] = { ...ind, items };
                              set("sla", { ...rules.sla, indicadores: a });
                            }}><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        ))}
                        <Button size="sm" variant="outline" onClick={() => {
                          const items = [...(ind.items ?? []), { codigo: `${ind.codigo}${(ind.items?.length ?? 0) + 1}`, descricao: "", tolerancia: 0 }];
                          const a = [...rules.sla.indicadores]; a[i] = { ...ind, items };
                          set("sla", { ...rules.sla, indicadores: a });
                        }}><Plus className="mr-1 h-3 w-3" />Adicionar item</Button>
                      </div>
                    )}
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={() => set("sla", { ...rules.sla, indicadores: [...rules.sla.indicadores, { codigo: "NOVO", descricao: "", peso: 0, items: rules.sla.modelo === "hydro_ip" ? [] : undefined }] })}>
                  <Plus className="mr-1 h-3 w-3" />Adicionar indicador
                </Button>
              </div>
              <p className="mt-1 text-2xs text-muted-foreground">Soma dos pesos: {rules.sla.indicadores.reduce((s, i) => s + Number(i.peso || 0), 0)}%</p>
            </div>
          </>
        )}
      </section>


      <section className="space-y-3 rounded-lg border p-4">
        <h4 className="font-semibold">Validações</h4>
        <div className="flex items-center justify-between">
          <Label htmlFor="cc-obr">Centro de Custo obrigatório</Label>
          <Switch id="cc-obr" checked={rules.validacoes.cc_obrigatorio}
            onCheckedChange={(v) => set("validacoes", { ...rules.validacoes, cc_obrigatorio: v })} />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="qqp-blk">Bloquear corrida com QQP não localizado</Label>
          <Switch id="qqp-blk" checked={rules.validacoes.bloquear_qqp_nao_localizado}
            onCheckedChange={(v) => set("validacoes", { ...rules.validacoes, bloquear_qqp_nao_localizado: v })} />
        </div>
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <h4 className="font-semibold">Fluxo de aprovação</h4>
        <p className="text-xs text-muted-foreground">Selecione as etapas necessárias na ordem. Desmarque para pular.</p>
        <div className="flex gap-3">
          {(["fiscal", "analista", "gestor"] as const).map(et => {
            const on = rules.fluxo_aprovacao.etapas.includes(et);
            return (
              <label key={et} className="flex items-center gap-2 rounded border px-3 py-2 cursor-pointer">
                <input type="checkbox" checked={on} onChange={(e) => {
                  const base = ["fiscal", "analista", "gestor"].filter(x =>
                    x === et ? e.target.checked : rules.fluxo_aprovacao.etapas.includes(x as any)
                  ) as MeasurementRules["fluxo_aprovacao"]["etapas"];
                  set("fluxo_aprovacao", { etapas: base });
                }} />
                <span className="capitalize text-sm">{et}</span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <h4 className="font-semibold">Importação (mapeamento de colunas)</h4>
        <p className="text-xs text-muted-foreground">Nome exato da coluna na planilha importada de corridas.</p>
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(rules.importacao.mapeamento_colunas).map(([k, v]) => (
            <div key={k}>
              <Label className="text-xs">{k}</Label>
              <Input value={v} onChange={(e) => set("importacao", {
                ...rules.importacao,
                mapeamento_colunas: { ...rules.importacao.mapeamento_colunas, [k]: e.target.value }
              })} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
