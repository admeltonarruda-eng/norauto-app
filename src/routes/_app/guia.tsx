import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Circle, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { GUIAS, guiaConcluido, type Guia } from "@/lib/guia-sistema";

export const Route = createFileRoute("/_app/guia")({
  head: () => ({ meta: [{ title: "Guia do sistema · Norauto" }, { name: "description", content: "Guia institucional de uso de cada tela, com registro do treinamento." }] }),
  validateSearch: (s: Record<string, unknown>): { g?: string } => (typeof s["g"] === "string" ? { g: s["g"] } : {}),
  component: Page,
});

function Page() {
  const { user, hasRole } = useAuth();
  const gestor = hasRole("admin") || hasRole("gerente_geral");
  const qc = useQueryClient();
  const { g: guiaInicial } = Route.useSearch();
  const [aberto, setAberto] = useState<string>(guiaInicial && GUIAS.some((x) => x.chave === guiaInicial) ? guiaInicial : GUIAS[0]!.chave);
  useEffect(() => { if (guiaInicial && GUIAS.some((x) => x.chave === guiaInicial)) setAberto(guiaInicial); }, [guiaInicial]);
  const atual = GUIAS.find((g) => g.chave === aberto)!;
  // Analytics: abertura do guia (por área) sempre que o guia exibido muda.
  useEffect(() => {
    window.__lovableEvents?.track?.("project.guia_aberto", { guia: atual.chave, setor: atual.setor, versao: atual.versao });
  }, [atual.chave, atual.setor, atual.versao]);
  const meus = useQuery({
    queryKey: ["guia-meus", user?.id], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("guia_treinamentos").select("guia,versao,concluido_em").eq("user_id", user!.id);
      if (error) throw error; return data ?? [];
    },
  });
  const feitos = GUIAS.filter((g) => guiaConcluido(g, meus.data ?? [])).length;
  const guia = GUIAS.find((g) => g.chave === aberto)!;
  const setores = useMemo(() => Array.from(new Set(GUIAS.map((g) => g.setor))), []);

  async function concluir(g: Guia) {
    const { error } = await supabase.from("guia_treinamentos").insert({ guia: g.chave, versao: g.versao });
    if (error && error.code !== "23505") { toast.error(error.message); return; }
    window.__lovableEvents?.track?.("project.treinamento_concluido", { guia: g.chave, setor: g.setor, versao: g.versao });
    toast.success(`Treinamento “${g.titulo}” registrado.`);
    qc.invalidateQueries({ queryKey: ["guia-meus"] });
    qc.invalidateQueries({ queryKey: ["guia-equipe"] });
  }

  return (
    <PaginaInterna titulo="Guia do sistema" icone={BookOpen}
      descricao={<>Aprenda a usar cada área passo a passo. Ao terminar um guia, clique em “Concluí este treinamento” para registrar. Você concluiu <strong>{feitos} de {GUIAS.length}</strong>.</>}>
      <Tabs defaultValue="guias">
        <TabsList>
          <TabsTrigger value="guias">Guias</TabsTrigger>
          {gestor && <TabsTrigger value="equipe">Treinamentos da equipe</TabsTrigger>}
        </TabsList>
        <TabsContent value="guias">
          {meus.error && <QueryErrorCard error={meus.error} onRetry={() => meus.refetch()} />}
          <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <Card className="p-2">
              <nav aria-label="Guias">
                {setores.map((s) => (
                  <div key={s} className="mb-2">
                    <div className="px-2 py-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{s}</div>
                    {GUIAS.filter((g) => g.setor === s).map((g) => {
                      const ok = guiaConcluido(g, meus.data ?? []);
                      return (
                        <button key={g.chave} type="button" onClick={() => setAberto(g.chave)} aria-current={aberto === g.chave ? "true" : undefined}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${aberto === g.chave ? "bg-primary-subtle text-primary" : "hover:bg-muted"}`}>
                          {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Concluído" /> : <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Pendente" />}
                          {g.titulo}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
            </Card>
            <Card className="space-y-4 p-5">
              <div>
                <h2 className="text-lg font-semibold">{guia.titulo}</h2>
                <p className="text-sm text-muted-foreground">{guia.objetivo}</p>
              </div>
              <ol className="space-y-3">
                {guia.passos.map((p, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-2xs font-semibold text-primary-foreground">{i + 1}</span>
                    <span className="pt-0.5">{p}</span>
                  </li>
                ))}
              </ol>
              {guia.dicas?.length ? (
                <div className="rounded-md bg-info-subtle p-3 text-sm text-info">
                  <strong>Dicas:</strong> {guia.dicas.join(" ")}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild><a href={guia.rota} onClick={() => window.__lovableEvents?.track?.("project.treinamento_iniciado", { guia: guia.chave, setor: guia.setor, versao: guia.versao })}><ExternalLink className="mr-2 h-4 w-4" />Abrir a tela</a></Button>
                {guiaConcluido(guia, meus.data ?? []) ? (
                  <span className="inline-flex items-center gap-1 text-sm text-success"><CheckCircle2 className="h-4 w-4" />Treinamento concluído</span>
                ) : (
                  <Button onClick={() => concluir(guia)}><CheckCircle2 className="mr-2 h-4 w-4" />Concluí este treinamento</Button>
                )}
              </div>
            </Card>
          </div>
        </TabsContent>
        {gestor && <TabsContent value="equipe"><Equipe /></TabsContent>}
      </Tabs>
    </PaginaInterna>
  );
}

function Equipe() {
  const q = useQuery({
    queryKey: ["guia-equipe"],
    queryFn: async () => {
      const [t, p] = await Promise.all([
        supabase.from("guia_treinamentos").select("user_id,guia,versao,concluido_em").order("concluido_em", { ascending: false }),
        supabase.from("profiles").select("id,full_name,email"),
      ]);
      if (t.error) throw t.error; if (p.error) throw p.error;
      return { regs: t.data ?? [], pessoas: p.data ?? [] };
    },
  });
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading || !q.data) return <Carregando />;
  const linhas = q.data.pessoas.map((p) => {
    const regs = q.data.regs.filter((r) => r.user_id === p.id);
    const feitos = GUIAS.filter((g) => guiaConcluido(g, regs));
    return { ...p, feitos, ultimo: regs[0]?.concluido_em };
  }).sort((a, b) => b.feitos.length - a.feitos.length);
  if (!linhas.length) return <EstadoVazio texto="Nenhum colaborador encontrado." />;
  return (
    <Card className="p-0">
      <Table>
        <TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Concluídos</TableHead><TableHead>Pendentes</TableHead><TableHead>Último registro</TableHead></TableRow></TableHeader>
        <TableBody>
          {linhas.map((l) => (
            <TableRow key={l.id}>
              <TableCell><div className="text-sm font-medium">{l.full_name || l.email}</div><div className="text-2xs text-muted-foreground">{l.email}</div></TableCell>
              <TableCell className="text-xs">{l.feitos.length} de {GUIAS.length}</TableCell>
              <TableCell className="max-w-md text-xs text-muted-foreground">{GUIAS.filter((g) => !l.feitos.includes(g)).map((g) => g.titulo).join(", ") || "—"}</TableCell>
              <TableCell className="text-xs">{l.ultimo ? new Date(l.ultimo).toLocaleString("pt-BR") : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
