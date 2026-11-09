import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { ACOES, MODULOS, type Acao } from "@/lib/permissoes";
import type { Database } from "@/integrations/supabase/types";

type Role = Database["public"]["Enums"]["app_role"];
export const PERFIS_EDITAVEIS: { key: Role; label: string }[] = [
  { key: "gerente_geral", label: "Gerente geral" }, { key: "gestor", label: "Gestor" }, { key: "fiscal", label: "Fiscal" },
  { key: "analista", label: "Analista" }, { key: "fornecedor", label: "Fornecedor" },
];

export function PermissoesPerfil() {
  const qc = useQueryClient();
  const [role, setRole] = useState<Role>("gestor");
  const { data = [] } = useQuery({
    queryKey: ["perm-perfil", role],
    queryFn: async () => {
      const { data, error } = await supabase.from("permissoes_perfil").select("*").eq("role", role);
      if (error) throw error;
      return data;
    },
  });
  const salvar = useMutation({
    mutationFn: async ({ modulo, acao, valor }: { modulo: string; acao: Acao; valor: boolean }) => {
      const atual = data.find((d) => d.modulo === modulo);
      const row = { role, modulo, ver: atual?.ver ?? false, editar: atual?.editar ?? false, excluir: atual?.excluir ?? false, aprovar: atual?.aprovar ?? false, [acao]: valor };
      if (acao === "ver" && !valor) Object.assign(row, { editar: false, excluir: false, aprovar: false });
      if (acao !== "ver" && valor) row.ver = true;
      const { error } = await supabase.from("permissoes_perfil").upsert({ ...row, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["perm-perfil"] }); qc.invalidateQueries({ queryKey: ["minhas-permissoes"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="overflow-x-auto p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium">Perfil:</span>
        <Select value={role} onValueChange={(v) => setRole(v as Role)}>
          <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
          <SelectContent>{PERFIS_EDITAVEIS.map((p) => <SelectItem key={p.key} value={p.key}>{p.label}</SelectItem>)}</SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">Administrador tem acesso total. Etapas já executadas só mudam por reabertura com motivo.</span>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>Módulo</TableHead>{ACOES.map((a) => <TableHead key={a.key} className="text-center">{a.label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {MODULOS.map((m) => {
            const r = data.find((d) => d.modulo === m.key);
            return (
              <TableRow key={m.key}>
                <TableCell className="font-medium">{m.label}</TableCell>
                {ACOES.map((a) => (
                  <TableCell key={a.key} className="text-center">
                    <Checkbox checked={!!r?.[a.key]} onCheckedChange={(v) => salvar.mutate({ modulo: m.key, acao: a.key, valor: v === true })} aria-label={`${m.label} ${a.label}`} />
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

const ciclo = (v: boolean | null | undefined): boolean | null => (v === null || v === undefined ? true : v ? false : null);

export function ExcecoesUsuario({ userId, nome, onClose }: { userId: string; nome: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["perm-usuario", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("permissoes_usuario").select("*").eq("user_id", userId);
      if (error) throw error;
      return data;
    },
  });
  const salvar = useMutation({
    mutationFn: async ({ modulo, acao }: { modulo: string; acao: Acao }) => {
      const atual = data.find((d) => d.modulo === modulo);
      const row = { user_id: userId, modulo, ver: atual?.ver ?? null, editar: atual?.editar ?? null, excluir: atual?.excluir ?? null, aprovar: atual?.aprovar ?? null };
      row[acao] = ciclo(atual?.[acao]);
      if ([row.ver, row.editar, row.excluir, row.aprovar].every((v) => v === null)) {
        const { error } = await supabase.from("permissoes_usuario").delete().eq("user_id", userId).eq("modulo", modulo);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("permissoes_usuario").upsert({ ...row, updated_at: new Date().toISOString() });
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["perm-usuario", userId] }); qc.invalidateQueries({ queryKey: ["minhas-permissoes"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Exceções de {nome}</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">Clique para alternar: <b>Perfil</b> (segue o perfil) → <b className="text-primary">Liberado</b> → <b className="text-destructive">Bloqueado</b>.</p>
        <Table>
          <TableHeader><TableRow><TableHead>Módulo</TableHead>{ACOES.map((a) => <TableHead key={a.key} className="text-center">{a.label}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {MODULOS.map((m) => {
              const r = data.find((d) => d.modulo === m.key);
              return (
                <TableRow key={m.key}>
                  <TableCell className="text-sm">{m.label}</TableCell>
                  {ACOES.map((a) => {
                    const v = r?.[a.key];
                    return (
                      <TableCell key={a.key} className="text-center">
                        <Button size="sm" variant={v === true ? "default" : v === false ? "destructive" : "outline"} className="h-7 w-24 text-xs" onClick={() => salvar.mutate({ modulo: m.key, acao: a.key })}>
                          {v === true ? "Liberado" : v === false ? "Bloqueado" : "Perfil"}
                        </Button>
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}

export function HistoricoPermissoes({ nomes }: { nomes: Record<string, string> }) {
  const { data = [] } = useQuery({
    queryKey: ["perm-log"],
    queryFn: async () => {
      const { data, error } = await supabase.from("permissoes_log").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  const mod = (k: string) => MODULOS.find((m) => m.key === k)?.label ?? k;
  const alvo = (a: string) => a.startsWith("usuario:") ? `Usuário ${nomes[a.slice(8)] ?? ""}` : `Perfil ${PERFIS_EDITAVEIS.find((p) => `perfil:${p.key}` === a)?.label ?? a.slice(7)}`;
  const resumo = (j: unknown) => {
    if (!j) return "—";
    const o = j as Record<string, boolean | null>;
    return ACOES.map((a) => `${a.label}: ${o[a.key] === null || o[a.key] === undefined ? "perfil" : o[a.key] ? "sim" : "não"}`).join(" · ");
  };
  return (
    <Card className="overflow-x-auto p-4">
      <Table>
        <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Alvo</TableHead><TableHead>Módulo</TableHead><TableHead>Antes</TableHead><TableHead>Depois</TableHead><TableHead>Por</TableHead></TableRow></TableHeader>
        <TableBody>
          {data.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="whitespace-nowrap text-xs">{new Date(l.created_at).toLocaleString("pt-BR")}</TableCell>
              <TableCell className="text-xs">{alvo(l.alvo)}</TableCell>
              <TableCell className="text-xs">{mod(l.modulo)}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{resumo(l.antes)}</TableCell>
              <TableCell className="text-xs">{resumo(l.depois)}</TableCell>
              <TableCell className="text-xs">{l.alterado_por ? nomes[l.alterado_por] ?? "—" : "sistema"}</TableCell>
            </TableRow>
          ))}
          {data.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">Nenhuma alteração registrada.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </Card>
  );
}
