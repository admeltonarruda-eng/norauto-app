import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization, type OrgRole } from "@/hooks/use-organization";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2, GitBranch, Mail, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import type { AppRole } from "@/hooks/use-auth";

export const Route = createFileRoute("/_app/empresa")({
  head: () => ({
    meta: [
      { title: "Empresa & Filiais · Gestão de Medições" },
      { name: "description", content: "Cadastre empresas, unidades operacionais e convide usuários com acesso por filial." },
      { property: "og:title", content: "Empresa & Filiais · Gestão de Medições" },
      { property: "og:description", content: "Cadastre empresas, unidades operacionais e convide usuários com acesso por filial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const ORG_ROLES: { v: OrgRole; label: string }[] = [
  { v: "admin_master", label: "Administrador da empresa" },
  { v: "gerente_filial", label: "Gerente de filial" },
  { v: "usuario", label: "Usuário" },
];

const APP_ROLES: AppRole[] = ["admin", "gestor", "fiscal", "analista", "fornecedor"];

function Page() {
  const { organizations, organization, orgId, activeBranches, isOrgAdmin, loading, refresh, setOrgId } = useOrganization();
  const qc = useQueryClient();

  const [orgName, setOrgName] = useState("");
  const [orgDoc, setOrgDoc] = useState("");
  const [firstBranch, setFirstBranch] = useState("");

  const [branchName, setBranchName] = useState("");
  const [branchCode, setBranchCode] = useState("");

  const [email, setEmail] = useState("");
  const [orgRole, setOrgRole] = useState<OrgRole>("usuario");
  const [appRole, setAppRole] = useState<AppRole>("fornecedor");
  const [branchIds, setBranchIds] = useState<string[]>([]);

  const { data: plan } = useQuery({
    queryKey: ["plan", organization?.plan_id],
    enabled: !!organization?.plan_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plans")
        .select("id, name, max_branches, max_users, price_month")
        .eq("id", organization!.plan_id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: invites = [] } = useQuery({
    queryKey: ["org-invites", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("organization_invites")
        .select("id, email, org_role, app_role, status, created_at")
        .eq("organization_id", orgId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const createOrg = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("create_organization", {
        _name: orgName,
        _document: orgDoc || undefined,
        _branch_name: firstBranch || undefined,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      setOrgName(""); setOrgDoc(""); setFirstBranch("");
      toast.success("Empresa criada");
      refresh();
      setOrgId(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createBranch = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("branches").insert({
        organization_id: orgId!,
        name: branchName,
        code: branchCode || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBranchName(""); setBranchCode("");
      toast.success("Filial cadastrada");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const invite = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("organization_invites").insert({
        organization_id: orgId!,
        email: email.trim().toLowerCase(),
        org_role: orgRole,
        app_role: appRole,
        branch_ids: branchIds,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setEmail(""); setBranchIds([]);
      toast.success("Convite registrado — o acesso é liberado no primeiro login do usuário");
      qc.invalidateQueries({ queryKey: ["org-invites", orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (loading) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando…</div>;
  }

  const branchLimitReached = !!plan?.max_branches && activeBranches.length >= plan.max_branches;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:space-y-6 sm:p-6">
      {organizations.length === 0 || !organization ? (
        <Card className="p-4 sm:p-6">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            <h2 className="font-display text-lg">Criar sua empresa</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Cadastre a matriz para começar. Você se torna o administrador dela automaticamente.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Nome da empresa</Label>
              <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Ex.: Mineração Paragominas S/A" />
            </div>
            <div className="space-y-1.5">
              <Label>CNPJ (opcional)</Label>
              <Input value={orgDoc} onChange={(e) => setOrgDoc(e.target.value)} placeholder="00.000.000/0000-00" />
            </div>
            <div className="space-y-1.5">
              <Label>Primeira unidade (opcional)</Label>
              <Input value={firstBranch} onChange={(e) => setFirstBranch(e.target.value)} placeholder="Matriz" />
            </div>
          </div>
          <Button
            className="mt-4"
            disabled={!orgName.trim() || createOrg.isPending}
            onClick={() => createOrg.mutate()}
          >
            <Plus className="mr-2 h-4 w-4" /> Criar empresa
          </Button>
        </Card>
      ) : (
        <>
          <Card className="p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-primary" />
                  <h2 className="truncate font-display text-lg">{organization.name}</h2>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {organization.document ? `CNPJ ${organization.document} · ` : ""}
                  {activeBranches.length} unidade(s) cadastrada(s)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="uppercase">Plano {plan?.name ?? organization.plan_id}</Badge>
                {plan && (
                  <span className="text-[11px] text-muted-foreground">
                    até {plan.max_branches} filiais · {plan.max_users} usuários
                  </span>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-6">
            <div className="flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-primary" />
              <h3 className="font-display text-base">Unidades / filiais</h3>
            </div>
            <div className="mt-3 divide-y divide-border rounded-md border border-border">
              {activeBranches.length === 0 && (
                <div className="p-3 text-sm text-muted-foreground">Nenhuma unidade cadastrada.</div>
              )}
              {activeBranches.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <span className="truncate">{b.name}</span>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{b.code ?? "—"}</span>
                </div>
              ))}
            </div>

            {isOrgAdmin && (
              <div className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
                <div className="space-y-1.5">
                  <Label>Nome da unidade</Label>
                  <Input value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="Ex.: Filial Barcarena" />
                </div>
                <div className="space-y-1.5">
                  <Label>Código</Label>
                  <Input value={branchCode} onChange={(e) => setBranchCode(e.target.value)} placeholder="BAR" />
                </div>
                <Button
                  disabled={!branchName.trim() || createBranch.isPending || branchLimitReached}
                  onClick={() => createBranch.mutate()}
                >
                  <Plus className="mr-2 h-4 w-4" /> Adicionar
                </Button>
                {branchLimitReached && (
                  <p className="text-xs text-destructive sm:col-span-3">
                    Limite de filiais do plano atingido. Faça upgrade para cadastrar mais unidades.
                  </p>
                )}
              </div>
            )}
          </Card>

          {isOrgAdmin && (
            <Card className="p-4 sm:p-6">
              <div className="flex items-center gap-2">
                <Mail className="h-5 w-5 text-primary" />
                <h3 className="font-display text-base">Convidar usuários</h3>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                O convite é aplicado automaticamente quando a pessoa entra no sistema com este e-mail.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>E-mail</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@empresa.com" />
                </div>
                <div className="space-y-1.5">
                  <Label>Papel na empresa</Label>
                  <Select value={orgRole} onValueChange={(v) => setOrgRole(v as OrgRole)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ORG_ROLES.map((r) => <SelectItem key={r.v} value={r.v}>{r.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Perfil no sistema</Label>
                  <Select value={appRole} onValueChange={(v) => setAppRole(v as AppRole)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {APP_ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {activeBranches.length > 0 && (
                <div className="mt-3 space-y-2">
                  <Label>Unidades liberadas</Label>
                  <div className="flex flex-wrap gap-3">
                    {activeBranches.map((b) => (
                      <label key={b.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={branchIds.includes(b.id)}
                          onCheckedChange={(c) =>
                            setBranchIds((prev) => (c ? [...prev, b.id] : prev.filter((x) => x !== b.id)))
                          }
                        />
                        {b.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <Button
                className="mt-4"
                disabled={!email.trim() || invite.isPending}
                onClick={() => invite.mutate()}
              >
                <Mail className="mr-2 h-4 w-4" /> Enviar convite
              </Button>

              {invites.length > 0 && (
                <div className="mt-5 divide-y divide-border rounded-md border border-border">
                  {invites.map((i) => (
                    <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                      <span className="truncate">{i.email}</span>
                      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <span>{i.org_role}</span>
                        <span>·</span>
                        <span>{i.app_role}</span>
                        <Badge variant={i.status === "aceito" ? "secondary" : "outline"}>{i.status}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {!isOrgAdmin && (
            <Card className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4" /> Apenas administradores da empresa podem cadastrar unidades e convidar usuários.
            </Card>
          )}
        </>
      )}
    </div>
  );
}
