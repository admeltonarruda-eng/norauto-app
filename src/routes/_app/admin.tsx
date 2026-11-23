import { PaginaInterna } from "@/components/PaginaInterna";
import { ShieldCheck } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PermissoesPerfil, ExcecoesUsuario, HistoricoPermissoes } from "@/components/admin/Permissoes";
import { EditarAcessoFiliais, resumoAcesso } from "@/components/admin/AcessoFiliais";
import { useFiliais } from "@/hooks/use-filial";

const ROLES = ["admin", "gerente_geral", "gestor", "fiscal", "analista", "fornecedor"] as const;
const ROLE_LABEL: Record<string, string> = {
  admin: "Admin", gerente_geral: "Gerente geral", gestor: "Gestor", fiscal: "Fiscal", analista: "Analista", fornecedor: "Fornecedor",
};

export const Route = createFileRoute("/_app/admin")({ head: () => ({ meta: [{ title: "Administração · Norauto" }, { name: "description", content: "Usuários, perfis e configurações do sistema." }, { property: "og:title", content: "Administração · Norauto" }, { property: "og:description", content: "Usuários, perfis e configurações do sistema." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: Page });

function Page() {
  const qc = useQueryClient();
  const [excecao, setExcecao] = useState<{ id: string; nome: string } | null>(null);
  const [acesso, setAcesso] = useState<{ id: string; nome: string } | null>(null);
  const filiais = useFiliais();
  const { data = [], error: usersError, refetch } = useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      const { data: profiles, error: e1 } = await supabase.from("profiles").select("*");
      if (e1) throw e1;
      const { data: roles, error: e2 } = await supabase.from("user_roles").select("*");
      if (e2) throw e2;
      const { data: acessos, error: e3 } = await supabase.from("filial_acessos").select("user_id,filial_id");
      if (e3) throw e3;
      return (profiles ?? []).map(p => ({
        ...p,
        roles: (roles ?? []).filter(r => r.user_id === p.id).map(r => r.role),
        filiais: (acessos ?? []).filter(a => a.user_id === p.id).map(a => a.filial_id),
      }));
    },
  });

  const setRole = useMutation({
    mutationFn: async ({ user_id, role }: { user_id: string; role: string }) => {
      const { error } = await supabase.rpc("set_user_role", { _user_id: user_id, _role: role as (typeof ROLES)[number] });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); toast.success("Perfil atualizado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <PaginaInterna titulo="Usuários e permissões" descricao="Gerencie perfis de acesso (acesso restrito a admins)" icone={ShieldCheck} acoes={<div className="flex gap-2"><Button variant="outline" asChild><Link to="/erros-sistema">Erros registrados</Link></Button><Button variant="outline" asChild><Link to="/admin/robo-avaliador">Robô Avaliador</Link></Button></div>}>
      {usersError && <QueryErrorCard error={usersError} onRetry={() => refetch()} />}
      <Tabs defaultValue="usuarios">
        <TabsList>
          <TabsTrigger value="usuarios">Usuários</TabsTrigger>
          <TabsTrigger value="perfis">Permissões por perfil</TabsTrigger>
          <TabsTrigger value="historico">Histórico de liberações</TabsTrigger>
        </TabsList>
        <TabsContent value="perfis"><PermissoesPerfil /></TabsContent>
        <TabsContent value="historico"><HistoricoPermissoes nomes={Object.fromEntries(data.map((u) => [u.id, u.full_name || u.email]))} /></TabsContent>
        <TabsContent value="usuarios">
      {acesso && <EditarAcessoFiliais usuario={acesso} filiais={filiais.data ?? []} atuais={data.find((u) => u.id === acesso.id)?.filiais ?? []} onClose={() => setAcesso(null)} />}
      {excecao && <ExcecoesUsuario userId={excecao.id} nome={excecao.nome} onClose={() => setExcecao(null)} />}
      <Card className="overflow-x-auto p-4">

        <Table>
          <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>E-mail</TableHead><TableHead>Perfil atual</TableHead><TableHead className="w-48">Alterar</TableHead><TableHead>Filiais de acesso</TableHead><TableHead>Exceções</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.map(u => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.full_name}</TableCell>
                <TableCell className="text-sm">{u.email}</TableCell>
                <TableCell><div className="flex flex-wrap gap-1">{u.roles.map(r => <span key={r} className="rounded bg-secondary px-2 py-0.5 text-xs uppercase">{ROLE_LABEL[r] ?? r}</span>)}</div></TableCell>
                <TableCell>
                  <Select onValueChange={(v) => setRole.mutate({ user_id: u.id, role: v })}>
                    <SelectTrigger className="h-8"><SelectValue placeholder="Definir perfil" /></SelectTrigger>
                    <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
                  </Select>
                </TableCell>
                <TableCell>{(() => {
                  const r = resumoAcesso(u.roles, u.filiais, filiais.data ?? []);
                  if (u.roles.some((x) => x === "admin" || x === "gerente_geral")) return <span className="text-xs text-muted-foreground">{r.texto}</span>;
                  return (
                    <Button size="sm" variant={r.tipo === "nenhuma" ? "destructive" : "outline"} className="h-8 max-w-56 justify-start truncate" onClick={() => setAcesso({ id: u.id, nome: u.full_name || u.email })}>
                      {r.texto}
                    </Button>
                  );
                })()}</TableCell>
                <TableCell><Button size="sm" variant="outline" className="h-8" onClick={() => setExcecao({ id: u.id, nome: u.full_name || u.email })}>Liberações</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
        </TabsContent>
      </Tabs>
    </PaginaInterna>
  );
}
