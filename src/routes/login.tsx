import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { bloqueioRestante, limparTentativas, mensagemBloqueio, registrarFalha } from "@/lib/limite-tentativas";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSessionSafe } from "@/lib/auth-gate";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { senhaAceitavel, traduzirErroAuth } from "@/lib/senha";
import { SenhaRegras } from "@/components/SenhaRegras";
import logoNorauto from "@/assets/logo_norauto.png.asset.json";
import { BarChart3, CalendarClock, Disc3, FileSignature, Fuel, Receipt, ShieldCheck, Truck, Users, Wrench } from "lucide-react";

const MODULOS = [
  { icon: FileSignature, nome: "Contratos e medições", desc: "BM, aprovações, SLA e glosas" },
  { icon: Receipt, nome: "Faturamento e receita", desc: "Ciclos, NF, saldo e envio automático" },
  { icon: Truck, nome: "Gestão da frota", desc: "Alocação, custo × receita, transferências" },
  { icon: Wrench, nome: "Manutenção", desc: "Planos, O.S., hodômetro e vida útil" },
  { icon: Disc3, nome: "Pneus", desc: "Fogo por filial, montagem, CPK" },
  { icon: Fuel, nome: "Abastecimento", desc: "Postos, faturas e auditoria com IA" },
  { icon: CalendarClock, nome: "Escalas de motoristas", desc: "5x2, 6x1, reservas e coberturas" },
  { icon: ShieldCheck, nome: "SGG", desc: "Segurança, documentos e auditorias" },
  { icon: BarChart3, nome: "Painéis executivos", desc: "Indicadores gerais e por filial" },
  { icon: Users, nome: "Filiais e permissões", desc: "Acesso por CNPJ e por módulo" },
];

/** Volta para a tela pedida (ex.: QR code do veículo) só se for um caminho deste site. */
function destino(r: unknown): string {
  return typeof r === "string" ? oauthReturnPath(r) : "/dashboard";
}

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string; next?: string } => ({
    ...(typeof s["redirect"] === "string" ? { redirect: s["redirect"] } : {}),
    ...(typeof s["next"] === "string" ? { next: s["next"] } : {}),
  }),
  head: () => ({ meta: [
    { title: "Entrar | Norauto Gestão" },
    { name: "description", content: "Acesse a Norauto Gestão: contratos, faturamento, frota, manutenção, pneus, abastecimento, escalas e SGG em uma só plataforma." },
    { property: "og:title", content: "Entrar | Norauto Gestão" },
    { property: "og:description", content: "Contratos, faturamento, frota, manutenção, pneus, abastecimento, escalas e SGG em uma só plataforma." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  ssr: false,
  beforeLoad: async ({ search }) => {
    const session = await getSessionSafe();
    if (session) throw redirect({ href: destino(search.next ?? search.redirect) });
  },
  pendingMs: 0,
  pendingComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      Carregando…
    </div>
  ),
  component: LoginPage,
});



function LoginPage() {
  const nav = useNavigate();
  const search = Route.useSearch();
  const voltar = search.next ?? search.redirect;
  const ir = () => nav({ href: destino(voltar) });
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session) ir();
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav, voltar]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const espera = bloqueioRestante("login");
    if (espera) { toast.error(mensagemBloqueio(espera)); return; }
    setLoading(true);
    try {
      if (mode === "signup") {
        if (!senhaAceitavel(password, { email, nome: name })) { toast.error("A senha ainda não atende a todos os itens da lista abaixo do campo."); return; }
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: new URL(destino(voltar), window.location.origin).href, data: { full_name: name } },
        });
        if (error) throw error;
        if (!data.session) {
          toast.success("Conta criada. Confira seu e-mail e clique no link para ativar o acesso.");
          setMode("signin");
          return;
        }
        toast.success("Conta criada com sucesso");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) { registrarFalha("login"); throw error; }
        limparTentativas("login");
      }
      ir();
    } catch (err) {
      toast.error(err instanceof Error ? traduzirErroAuth(err.message) : "Erro");
    } finally { setLoading(false); }
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: new URL(destino(voltar), window.location.origin).href });
    if (r.error) toast.error("Falha no Google login");
  }

  async function esqueci() {
    if (!email) { toast.error("Digite seu e-mail acima primeiro."); return; }
    const espera = bloqueioRestante("esqueci");
    if (espera) { toast.error(mensagemBloqueio(espera)); return; }
    registrarFalha("esqueci"); // cada pedido conta: no máximo 5 links a cada 5 minutos
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/definir-senha` });
    if (error) toast.error(traduzirErroAuth(error.message));
    else toast.success("Enviamos um link para definir sua senha. Confira seu e-mail.");
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      <div className="relative hidden bg-sidebar p-12 text-sidebar-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <img src={logoNorauto.url} alt="Norauto Rent a Car" className="h-12 w-auto rounded-md" />
          <div>
            <div className="font-display text-xl font-semibold">Norauto Gestão</div>
            <div className="text-xs text-sidebar-foreground/60">Plataforma integrada de contratos, frota e operação</div>
          </div>
        </div>
        <div>
          <h1 className="font-display text-4xl font-bold leading-tight">Toda a operação da Norauto em uma só plataforma.</h1>
          <p className="mt-4 max-w-lg text-sidebar-foreground/70">Do contrato ao faturamento, da frota ao pneu e ao abastecimento — com cada filial vendo só os seus CNPJs e cada usuário só os módulos liberados.</p>
          <div className="mt-8 grid max-w-xl grid-cols-2 gap-3">
            {MODULOS.map(({ icon: Icon, nome, desc }) => (
              <div key={nome} className="flex items-start gap-3 rounded-md border border-sidebar-border/50 bg-sidebar-accent/40 px-3 py-2.5">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-sidebar-primary" />
                <div>
                  <div className="text-sm font-semibold text-sidebar-foreground">{nome}</div>
                  <div className="text-xs text-sidebar-foreground/60">{desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="text-xs text-sidebar-foreground/50">© 2026 Norauto Rent a Car — uso interno</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md p-8">
          <img src={logoNorauto.url} alt="Norauto Rent a Car" className="mb-6 h-12 w-auto lg:hidden" />
          <h2 className="font-display text-2xl font-semibold">{mode === "signin" ? "Entrar" : "Criar conta"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Acesse a Norauto Gestão com seu e-mail corporativo</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <div><Label>Nome completo</Label><Input value={name} onChange={e => setName(e.target.value)} required /></div>
            )}
            <div><Label>E-mail</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
            <div><Label htmlFor="senha-login">Senha</Label><Input id="senha-login" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)} minLength={8} required />
              {mode === "signup" && <SenhaRegras senha={password} email={email} nome={name} />}</div>
            <Button type="submit" disabled={loading} className="w-full">{loading ? "..." : mode === "signin" ? "Entrar" : "Criar conta"}</Button>
            {mode === "signin" && (
              <button type="button" onClick={esqueci} className="w-full text-center text-xs text-muted-foreground hover:text-foreground">Esqueci minha senha / primeiro acesso</button>
            )}
          </form>
          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground"><div className="h-px flex-1 bg-border" />ou<div className="h-px flex-1 bg-border" /></div>
          <Button variant="outline" className="w-full" onClick={google}>Entrar com Google</Button>
          <button onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground">
            {mode === "signin" ? "Criar uma nova conta" : "Já tenho conta"}
          </button>
        </Card>
      </div>
    </div>
  );
}
