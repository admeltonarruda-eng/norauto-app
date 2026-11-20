import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bot, RefreshCw, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { NAV } from "@/components/navegacao";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Integridade } from "@/components/robo/Integridade";
import { Evolucao } from "@/components/robo/Evolucao";
import { featuresDasRotas, type TipoFeature } from "@/lib/robo/registro";
import { corSaude, pontoCego } from "@/lib/robo/saude";

export const Route = createFileRoute("/_app/admin_/robo-avaliador")({
  head: () => ({ meta: [{ title: "Robô Avaliador · Norauto" }, { name: "description", content: "Cobertura e saúde de cada funcionalidade do sistema." }] }),
  component: Page,
});

type Reg = { id: string; chave: string; nome: string; modulo: string; rota: string | null; tipo: string; criticidade: number; dono: string | null; ativo: boolean };
type Saude = { feature_id: string; dia: string; eventos: number; taxa_erro: number | null; latencia_p95: number | null; health_score: number | null };
const TIPOS: TipoFeature[] = ["crud", "fluxo", "relatorio", "integracao", "dashboard"];
const COR: Record<string, string> = { verde: "bg-success text-success-foreground", amarelo: "bg-attention text-attention-foreground", vermelho: "bg-destructive text-destructive-foreground", "sem-dados": "bg-muted text-muted-foreground" };
const iso = (d: number) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);

function Page() {
  const { hasRole } = useAuth();
  const admin = hasRole("admin");
  const router = useRouter();
  const qc = useQueryClient();
  const [modulo, setModulo] = useState("todos");
  const [crit, setCrit] = useState("todas");
  const [editar, setEditar] = useState<Reg | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const q = useQuery({
    queryKey: ["robo-cobertura"], enabled: admin,
    queryFn: async () => {
      await supabase.rpc("robo_calcular_saude", {});
      const [r, s] = await Promise.all([
        supabase.from("robo_feature_registry").select("id,chave,nome,modulo,rota,tipo,criticidade,dono,ativo").order("modulo").order("nome"),
        supabase.from("robo_feature_health_daily").select("feature_id,dia,eventos,taxa_erro,latencia_p95,health_score").gte("dia", iso(29)).limit(20000),
      ]);
      if (r.error) throw r.error; if (s.error) throw s.error;
      return { reg: (r.data ?? []) as Reg[], saude: (s.data ?? []) as Saude[] };
    },
  });

  const linhas = useMemo(() => {
    const d7 = iso(6);
    const por = new Map<string, Saude[]>();
    for (const s of q.data?.saude ?? []) { const a = por.get(s.feature_id) ?? []; a.push(s); por.set(s.feature_id, a); }
    return (q.data?.reg ?? []).map((r) => {
      const ss = (por.get(r.id) ?? []).sort((a, b) => b.dia.localeCompare(a.dia));
      const ev30 = ss.reduce((t, s) => t + s.eventos, 0);
      const ev7 = ss.filter((s) => s.dia >= d7).reduce((t, s) => t + s.eventos, 0);
      const erro = ev30 ? ss.reduce((t, s) => t + (s.taxa_erro ?? 0) * s.eventos, 0) / ev30 : null;
      const p95 = ss.length ? Math.max(...ss.map((s) => s.latencia_p95 ?? 0)) : null;
      return { ...r, ev30, ev7, erro, p95, score: ss[0]?.health_score ?? null };
    });
  }, [q.data]);
  const modulos = useMemo(() => [...new Set(linhas.map((l) => l.modulo))].sort(), [linhas]);
  const filtradas = linhas.filter((l) => (modulo === "todos" || l.modulo === modulo) && (crit === "todas" || String(l.criticidade) === crit));
  const pag = usePaginacao(filtradas);
  const cegos = filtradas.filter((l) => pontoCego(l.criticidade, l.ev7)).length;

  async function sincronizar() {
    setOcupado(true);
    try {
      const nomes: Record<string, string> = {};
      for (const g of NAV) for (const i of g.items) nomes[i.to] = i.label;
      const rotas = (Object.values(router.routesById) as { fullPath: string }[]).map((r) => r.fullPath).filter((p) => p && p !== "/" && !/^\/(auth|login|definir-senha|assinar)/.test(p));
      const novas = featuresDasRotas(rotas, nomes);
      const { error, count } = await supabase.from("robo_feature_registry").upsert(novas, { onConflict: "chave", ignoreDuplicates: true, count: "exact" });
      if (error) throw error;
      toast.success(`Registro sincronizado: ${count ?? 0} tela(s) nova(s).`);
      await qc.invalidateQueries({ queryKey: ["robo-cobertura"] });
    } catch (e) { toast.error((e as Error).message); } finally { setOcupado(false); }
  }
  async function salvar() {
    if (!editar) return;
    const { error } = await supabase.from("robo_feature_registry").update({ criticidade: editar.criticidade, dono: editar.dono || null, tipo: editar.tipo }).eq("id", editar.id);
    if (error) return toast.error(error.message);
    toast.success("Registro atualizado."); setEditar(null); void qc.invalidateQueries({ queryKey: ["robo-cobertura"] });
  }

  if (!admin) return <PaginaInterna titulo="Robô Avaliador" icone={Bot}><EstadoVazio texto="Acesso restrito a administradores." dica="Peça acesso a um administrador." /></PaginaInterna>;
  return (
    <PaginaInterna titulo="Robô Avaliador" descricao="Cobertura e saúde: o robô só observa o uso das telas, sem alterar nada." icone={Bot}
      acoes={<Button variant="outline" onClick={sincronizar} disabled={ocupado}><RefreshCw className="mr-1 h-4 w-4" />Sincronizar telas</Button>}>
      <Tabs defaultValue="saude">
      <TabsList className="mb-4"><TabsTrigger value="saude">Cobertura e Saúde</TabsTrigger><TabsTrigger value="integridade">Integridade</TabsTrigger><TabsTrigger value="evolucao">Evolução e alertas</TabsTrigger></TabsList>
      <TabsContent value="saude">
      <Card className="mb-4 flex flex-wrap items-end gap-3 p-3">
        <div><Label>Módulo</Label><NativeSelect value={modulo} onChange={(e) => setModulo(e.target.value)}><option value="todos">Todos</option>{modulos.map((m) => <option key={m} value={m}>{m}</option>)}</NativeSelect></div>
        <div><Label>Criticidade</Label><NativeSelect value={crit} onChange={(e) => setCrit(e.target.value)}><option value="todas">Todas</option>{[1, 2, 3, 4, 5].map((c) => <option key={c} value={c}>{c}</option>)}</NativeSelect></div>
        <p className="text-sm text-muted-foreground">{filtradas.length} funcionalidades · {cegos} ponto(s) cego(s)</p>
      </Card>
      {q.isLoading ? <Carregando /> : q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : !filtradas.length ? (
        <EstadoVazio texto="Nenhuma funcionalidade registrada." dica="Use “Sincronizar telas” para registrar as telas do sistema." />
      ) : (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>Funcionalidade</TableHead><TableHead>Módulo</TableHead><TableHead className="text-right">Criticidade</TableHead><TableHead className="text-right">Eventos 30d</TableHead><TableHead className="text-right">Taxa de erro</TableHead><TableHead className="text-right">p95</TableHead><TableHead className="text-right">Saúde</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {pag.itens.map((l) => (
                <TableRow key={l.id}>
                  <TableCell><div className="font-medium">{l.nome}</div><div className="text-xs text-muted-foreground">{l.rota} · {l.tipo}{l.dono ? ` · ${l.dono}` : ""}</div>
                    {pontoCego(l.criticidade, l.ev7) && <Badge variant="destructive" className="mt-1"><EyeOff className="mr-1 h-3 w-3" />ponto cego de observabilidade</Badge>}</TableCell>
                  <TableCell>{l.modulo}</TableCell>
                  <TableCell className="text-right">{l.criticidade}</TableCell>
                  <TableCell className="text-right">{l.ev30}</TableCell>
                  <TableCell className="text-right">{l.erro == null ? "—" : `${(l.erro * 100).toFixed(1)}%`}</TableCell>
                  <TableCell className="text-right">{l.p95 == null ? "—" : `${l.p95} ms`}</TableCell>
                  <TableCell className="text-right"><Badge className={COR[corSaude(l.score)]}>{l.score == null ? "—" : l.score}</Badge></TableCell>
                  <TableCell><Button size="sm" variant="ghost" onClick={() => setEditar(l)}>Editar registro</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Paginacao {...pag} />
        </Card>
      )}
      </TabsContent>
      <TabsContent value="integridade"><Integridade /></TabsContent>
      <TabsContent value="evolucao"><Evolucao /></TabsContent>
      </Tabs>
      <Dialog open={!!editar} onOpenChange={(o) => !o && setEditar(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar registro · {editar?.nome}</DialogTitle></DialogHeader>
          {editar && <div className="grid gap-3">
            <div><Label>Criticidade (1 a 5)</Label><NativeSelect value={editar.criticidade} onChange={(e) => setEditar({ ...editar, criticidade: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((c) => <option key={c} value={c}>{c}</option>)}</NativeSelect></div>
            <div><Label>Tipo</Label><NativeSelect value={editar.tipo} onChange={(e) => setEditar({ ...editar, tipo: e.target.value })}>{TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}</NativeSelect></div>
            <div><Label>Dono</Label><Input value={editar.dono ?? ""} onChange={(e) => setEditar({ ...editar, dono: e.target.value })} /></div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEditar(null)}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </PaginaInterna>
  );
}
