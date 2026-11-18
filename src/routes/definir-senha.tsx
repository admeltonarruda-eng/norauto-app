import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { senhaAceitavel, traduzirErroAuth } from "@/lib/senha";
import { SenhaRegras } from "@/components/SenhaRegras";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";

export const Route = createFileRoute("/definir-senha")({
  ssr: false,
  component: DefinirSenha,
  head: () => ({
    meta: [
      { title: "Definir senha | Norauto" },
      { name: "description", content: "Crie ou redefina sua senha de acesso ao sistema de gestão Norauto." },
      { property: "og:title", content: "Definir senha | Norauto" },
      { property: "og:description", content: "Primeiro acesso e redefinição de senha do sistema Norauto." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function DefinirSenha() {
  const nav = useNavigate();
  const [estado, setEstado] = useState<"verificando" | "pronto" | "invalido">("verificando");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    const aplicar = (s: { user: { email?: string } } | null) => {
      if (!ativo || !s) return;
      setEmail(s.user.email ?? "");
      setEstado("pronto");
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => aplicar(s));
    supabase.auth.getSession().then(({ data }) => aplicar(data.session));
    const t = setTimeout(() => { if (ativo) setEstado((e) => (e === "verificando" ? "invalido" : e)); }, 4000);
    return () => { ativo = false; clearTimeout(t); subscription.unsubscribe(); };
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!senhaAceitavel(senha, { email })) { toast.error("A senha ainda não atende a todos os itens da lista abaixo do campo."); return; }
    if (senha !== confirma) { toast.error("As senhas não conferem."); return; }
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setSalvando(false);
    if (error) { toast.error(traduzirErroAuth(error.message)); return; }
    toast.success("Senha definida. Bem-vindo!");
    nav({ to: "/dashboard" });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md p-8">
        <img src={logoNorauto.url} alt="Norauto Rent a Car" className="mb-6 h-12 w-auto" />
        {estado === "verificando" && <p className="text-sm text-muted-foreground">Validando seu link de acesso…</p>}
        {estado === "invalido" && (
          <div className="space-y-3">
            <h1 className="font-display text-2xl font-semibold">Link expirado ou inválido</h1>
            <p className="text-sm text-muted-foreground">Peça um novo convite ao administrador ou use "Esqueci minha senha" na tela de entrada.</p>
            <Button asChild className="w-full"><Link to="/login">Ir para a entrada</Link></Button>
          </div>
        )}
        {estado === "pronto" && (
          <>
            <h1 className="font-display text-2xl font-semibold">Defina sua senha</h1>
            <p className="mt-1 text-sm text-muted-foreground">{email}</p>
            <form onSubmit={salvar} className="mt-6 space-y-4">
              <div><Label htmlFor="senha">Nova senha</Label><Input id="senha" type="password" minLength={8} required autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /><SenhaRegras senha={senha} email={email} /></div>
              <div><Label htmlFor="confirma">Confirme a senha</Label><Input id="confirma" type="password" minLength={8} required value={confirma} onChange={(e) => setConfirma(e.target.value)} /></div>
              <Button type="submit" className="w-full" disabled={salvando}>{salvando ? "Salvando…" : "Salvar e entrar"}</Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
