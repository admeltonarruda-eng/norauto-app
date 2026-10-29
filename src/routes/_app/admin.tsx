import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

const ROLES = ["admin", "gestor", "fiscal", "analista", "fornecedor"] as const;

export const Route = createFileRoute("/_app/admin")({ component: Page });

function Page() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      const { data: profiles } = await supabase.from("profiles").select("*");
      const { data: roles } = await supabase.from("user_roles").select("*");
      return (profiles ?? []).map(p => ({ ...p, roles: (roles ?? []).filter(r => r.user_id === p.id).map(r => r.role) }));
    },
  });

  const setRole = useMutation({
    mutationFn: async ({ user_id, role }: { user_id: string; role: string }) => {
      await supabase.from("user_roles").delete().eq("user_id", user_id);
      const { error } = await supabase.from("user_roles").insert({ user_id, role: role as any });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); toast.success("Perfil atualizado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <header className="min-w-0"><h1 className="truncate font-display text-2xl font-semibold sm:text-3xl">Usuários e Permissões</h1><p className="text-xs text-muted-foreground sm:text-sm">Gerencie perfis de acesso (acesso restrito a admins)</p></header>
      <Card className="overflow-x-auto p-4">

        <Table>
          <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>E-mail</TableHead><TableHead>Perfil atual</TableHead><TableHead className="w-48">Alterar</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.map(u => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.full_name}</TableCell>
                <TableCell className="text-sm">{u.email}</TableCell>
                <TableCell><div className="flex flex-wrap gap-1">{u.roles.map(r => <span key={r} className="rounded bg-secondary px-2 py-0.5 text-xs uppercase">{r}</span>)}</div></TableCell>
                <TableCell>
                  <Select onValueChange={(v) => setRole.mutate({ user_id: u.id, role: v })}>
                    <SelectTrigger className="h-8"><SelectValue placeholder="Definir perfil" /></SelectTrigger>
                    <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                  </Select>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
