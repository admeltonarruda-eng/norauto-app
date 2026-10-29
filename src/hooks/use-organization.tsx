import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type OrgRole = "admin_master" | "gerente_filial" | "usuario";

export interface Organization {
  id: string;
  name: string;
  document: string | null;
  plan_id: string;
}

export interface Branch {
  id: string;
  organization_id: string;
  name: string;
  code: string | null;
  address: string | null;
  ativo: boolean;
}

interface OrgCtx {
  loading: boolean;
  organizations: Organization[];
  branches: Branch[];
  /** Filiais da organização ativa */
  activeBranches: Branch[];
  orgId: string | null;
  /** null = visão consolidada da matriz */
  branchId: string | null;
  organization: Organization | null;
  branch: Branch | null;
  orgRoles: OrgRole[];
  isOrgAdmin: boolean;
  setOrgId: (id: string | null) => void;
  setBranchId: (id: string | null) => void;
  refresh: () => void;
}

const Ctx = createContext<OrgCtx | null>(null);

const LS_ORG = "hydro:activeOrg";
const LS_BRANCH = "hydro:activeBranch";

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { user, hasRole } = useAuth();
  const qc = useQueryClient();
  const [orgId, setOrgIdState] = useState<string | null>(null);
  const [branchId, setBranchIdState] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  // localStorage só depois da hidratação (evita mismatch de SSR/hydration)
  useEffect(() => {
    setOrgIdState(localStorage.getItem(LS_ORG));
    setBranchIdState(localStorage.getItem(LS_BRANCH));
    setRestored(true);
  }, []);

  const enabled = !!user;

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["org-context", user?.id],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      // Convites pendentes são aceitos automaticamente no primeiro acesso
      const fetchAll = () =>
        Promise.all([
          supabase.from("organizations").select("id, name, document, plan_id").order("name"),
          supabase.from("branches").select("id, organization_id, name, code, address, ativo").order("name"),
          supabase.from("organization_roles").select("organization_id, role").eq("user_id", user!.id),
        ]);

      // Convites e leitura em paralelo (evita duas idas ao servidor em série).
      const invites = supabase.rpc("accept_pending_invites");
      let [orgsRes, branchesRes, rolesRes] = await fetchAll();

      // Só espera o aceite de convites se o usuário ainda não vê nenhuma empresa.
      if ((orgsRes.data ?? []).length === 0) {
        await invites;
        [orgsRes, branchesRes, rolesRes] = await fetchAll();
      }
      return {
        organizations: (orgsRes.data ?? []) as Organization[],
        branches: (branchesRes.data ?? []) as Branch[],
        roles: (rolesRes.data ?? []) as { organization_id: string; role: OrgRole }[],
      };
    },
  });

  const organizations = data?.organizations ?? [];
  const branches = data?.branches ?? [];

  // Seleção padrão: primeira organização disponível
  useEffect(() => {
    if (!restored || organizations.length === 0) return;
    if (!orgId || !organizations.some((o) => o.id === orgId)) {
      setOrgId(organizations[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, organizations.map((o) => o.id).join(","), orgId]);

  function setOrgId(id: string | null) {
    setOrgIdState(id);
    if (id) localStorage.setItem(LS_ORG, id);
    else localStorage.removeItem(LS_ORG);
    // troca de contexto zera a filial e recarrega os dados da tela
    setBranchIdState(null);
    localStorage.removeItem(LS_BRANCH);
    qc.invalidateQueries();
  }

  function setBranchId(id: string | null) {
    setBranchIdState(id);
    if (id) localStorage.setItem(LS_BRANCH, id);
    else localStorage.removeItem(LS_BRANCH);
    qc.invalidateQueries();
  }

  const value = useMemo<OrgCtx>(() => {
    const activeBranches = branches.filter((b) => b.organization_id === orgId);
    const orgRoles = (data?.roles ?? []).filter((r) => r.organization_id === orgId).map((r) => r.role);
    return {
      loading: enabled ? isLoading : false,
      organizations,
      branches,
      activeBranches,
      orgId,
      branchId,
      organization: organizations.find((o) => o.id === orgId) ?? null,
      branch: branches.find((b) => b.id === branchId) ?? null,
      orgRoles,
      isOrgAdmin: hasRole("admin") || orgRoles.includes("admin_master"),
      setOrgId,
      setBranchId,
      refresh: () => { void refetch(); },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, orgId, branchId, isLoading, enabled]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrganization() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useOrganization deve ser usado dentro de OrganizationProvider");
  return c;
}

/** Sufixo estável para chaves de query, garantindo cache isolado por contexto */
export function useOrgScope() {
  const { orgId, branchId } = useOrganization();
  return { orgId, branchId, scopeKey: `${orgId ?? "none"}:${branchId ?? "all"}` };
}
