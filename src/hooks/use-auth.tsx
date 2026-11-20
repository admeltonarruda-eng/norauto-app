import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "gerente_geral" | "gestor" | "fiscal" | "analista" | "fornecedor" | "motorista" | "ti" | "agente";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  /** true apenas enquanto a sessão é resolvida (rápido, vem do storage local) */
  loading: boolean;
  /** true enquanto os papéis são buscados em segundo plano */
  rolesLoading: boolean;
  signOut: () => Promise<void>;
  hasRole: (r: AppRole) => boolean;
  isAnyRole: (rs: AppRole[]) => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [rolesLoading, setRolesLoading] = useState(false);

  useEffect(() => {
    let mounted = true;

    // A sessão vem do storage local (rápido). A interface é liberada assim que
    // ela é conhecida; os papéis chegam em segundo plano, sem travar a tela.
    async function initialize() {
      const { data: { session: s } } = await supabase.auth.getSession();
      if (!mounted) return;

      setSession(s);
      setUser(s?.user ?? null);
      setLoading(false);

      if (s?.user) void loadRoles(s.user.id);
      else setRoles([]);
    }

    initialize();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (!mounted) return;
      setSession(s);
      setUser(s?.user ?? null);
      setLoading(false);

      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        if (!s?.user) return;
        void loadRoles(s.user.id);
      } else if (event === "SIGNED_OUT") {
        setRoles([]);
        setRolesLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function loadRoles(uid: string) {
    setRolesLoading(true);
    try {
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", uid);
      setRoles((data ?? []).map((r) => r.role as AppRole));
    } finally {
      setRolesLoading(false);
    }
  }

  return (
    <Ctx.Provider value={{
      user, session, roles, loading, rolesLoading,
      signOut: async () => { await supabase.auth.signOut(); },
      hasRole: (r) => roles.includes(r),
      isAnyRole: (rs) => rs.some((r) => roles.includes(r)),
    }}>{children}</Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used within AuthProvider");
  return c;
}
