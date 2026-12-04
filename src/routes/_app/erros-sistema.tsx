import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { Bug, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { buscarTodas } from "@/lib/buscar-todas";
import type { Tables } from "@/integrations/supabase/types";
import { MODULOS, moduloDoCaminho } from "@/lib/permissoes";

export const Route = createFileRoute("/_app/erros-sistema")({
  head: () => ({ meta: [{ title: "Erros registrados · Norauto" }, { name: "description", content: "Consulta dos erros técnicos registrados no sistema." }] }),
  component: Page,
});

const TIPOS: Record<string, string> = { tela: "Falha ao carregar", global: "Erro solto", promessa: "Falha em ação", quebra: "Quebra de tela" };
const tipoDe = (area: string | null) => (area && area in TIPOS ? area : "quebra");
const hojeIso = () => new Date().toISOString().slice(0, 10);
const diasAtras = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

function Page() {
  const { hasRole } = useAuth();
  const [de, setDe] = useState(diasAtras(7));
  const [ate, setAte] = useState(hojeIso());
  const [modulo, setModulo] = useState("todos");
  const [tipo, setTipo] = useState("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const admin = hasRole("admin");

  const q = useQuery({
    queryKey: ["app-erros", de, ate],
    enabled: admin,
    queryFn: () => buscarTodas<Tables<"app_erros">>((inicio, fim) => supabase.from("app_erros").select("*")
      .gte("created_at", `${de}T00:00:00`).lte("created_at", `${ate}T23:59:59`)
      .order("created_at", { ascending: false }).order("id").range(inicio, fim)),
  });

  const linhas = useMemo(() => (q.data ?? []).map((e) => ({
    ...e,
    tipo: tipoDe(e.area),
    modulo: (e.area && MODULOS.some((m) => m.key === e.area) ? e.area : moduloDoCaminho(e.caminho ?? "")) ?? "outros",
  })).filter((e) => (modulo === "todos" || e.modulo === modulo) && (tipo === "todos" || e.tipo === tipo)), [q.data, modulo, tipo]);
  const pag = usePaginacao(linhas);
  const nomeModulo = (k: string) => MODULOS.find((m) => m.key === k)?.label ?? "Outras telas";

  if (!admin) return <Card className="m-6 p-6 text-sm text-muted-foreground">Somente administradores consultam os erros registrados.</Card>;

  return (
    <PaginaInterna titulo="Erros registrados" icone={Bug}
      descricao="Falhas técnicas registradas nas telas, com o detalhe para a equipe técnica."
      topo={<Link to="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Usuários e permissões</Link>}>
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1"><Label htmlFor="er-de">De</Label><Input id="er-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="er-ate">Até</Label><Input id="er-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="er-mod">Módulo</Label>
          <NativeSelect id="er-mod" value={modulo} onChange={(e) => setModulo(e.target.value)}>
            <option value="todos">Todos os módulos</option>
            {MODULOS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            <option value="outros">Outras telas</option>
          </NativeSelect></div>
        <div className="space-y-1"><Label htmlFor="er-tipo">Tipo de falha</Label>
          <NativeSelect id="er-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="todos">Todos os tipos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect></div>
      </Card>

      {q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Carregando /> : !linhas.length ? (
        <EstadoVazio texto="Nenhum erro registrado para os filtros escolhidos." dica="Ajuste o período, o módulo ou o tipo de falha." />
      ) : (
        <Card className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Módulo</TableHead><TableHead>Tipo</TableHead><TableHead>Mensagem</TableHead><TableHead>Tela</TableHead></TableRow></TableHeader>
            <TableBody>
              {pag.itens.map((e) => (
                <Fragment key={e.id}>
                  <TableRow className="cursor-pointer" onClick={() => setAberto(aberto === e.id ? null : e.id)} aria-expanded={aberto === e.id}>
                    <TableCell className="text-xs">{new Date(e.created_at).toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-xs">{nomeModulo(e.modulo)}</TableCell>
                    <TableCell className="text-xs">{TIPOS[e.tipo]}</TableCell>
                    <TableCell className="max-w-md truncate text-xs">{e.mensagem}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{e.caminho}</TableCell>
                  </TableRow>
                  {aberto === e.id && (
                    <TableRow><TableCell colSpan={5}>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div>Usuário: {e.user_id ?? "—"} · Navegador: {e.navegador ?? "—"}</div>
                        <pre className="max-h-painel overflow-auto whitespace-pre-wrap rounded-md bg-muted p-2 font-mono text-2xs text-foreground">{e.detalhe}</pre>
                      </div>
                    </TableCell></TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
          <Paginacao {...pag} />
        </Card>
      )}
    </PaginaInterna>
  );
}
