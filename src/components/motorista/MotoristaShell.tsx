import type { ReactNode } from "react";
import { Link, redirect } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { getSessionSafe } from "@/lib/auth-gate";

/** beforeLoad das telas do motorista: sem sessão → login, voltando para a mesma tela. */
export async function exigirLoginMotorista({ location }: { location: { href: string } }) {
  const session = await getSessionSafe();
  if (!session) throw redirect({ to: "/login", search: { redirect: location.href } });
}

/** Moldura simples para celular usada pelo motorista (QR codes e "Minha área"). */
export function MotoristaShell({ titulo, children }: { titulo: string; children: ReactNode }) {
  const { user, signOut } = useAuth();
  const nome = (user?.user_metadata?.full_name as string | undefined) ?? user?.email ?? "";
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Link to="/motorista" className="shrink-0"><img src={logoNorauto.url} alt="Norauto" className="h-8 w-auto rounded" /></Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{titulo}</div>
            <div className="truncate text-xs text-sidebar-foreground/70">{nome}</div>
          </div>
          <Button size="sm" variant="ghost" className="text-sidebar-foreground hover:bg-sidebar-accent" onClick={() => signOut().then(() => (window.location.href = "/login"))} aria-label="Sair"><LogOut className="h-4 w-4" /></Button>
        </div>
      </header>
      <main className="mx-auto max-w-lg space-y-4 px-4 py-5">{children}</main>
    </div>
  );
}

/** Passo a passo visual: "Passo 2 de 6". */
export function Progresso({ passo, total }: { passo: number; total: number }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground">Passo {passo} de {total}</div>
      <div className="flex gap-1">{Array.from({ length: total }, (_, i) => <div key={i} className={`h-1.5 flex-1 rounded-full ${i < passo ? "bg-primary" : "bg-border"}`} />)}</div>
    </div>
  );
}
