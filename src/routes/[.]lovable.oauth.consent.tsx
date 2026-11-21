import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { consentApi, consentRedirect } from "@/lib/oauth-consent";
import { Button } from "@/components/ui/button";
import logo from "@/assets/logo_norauto.png.asset.json";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({ authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "" }),
  head: () => ({ meta: [
    { title: "Autorizar integração | Norauto Gestão" },
    { name: "description", content: "Revise e autorize o acesso de um assistente aos robôs permitidos na sua conta Norauto." },
    { property: "og:title", content: "Autorizar integração | Norauto Gestão" },
    { property: "og:description", content: "Consentimento protegido para integrações com os robôs da Norauto." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("Solicitação inválida.");
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error("Não foi possível conferir o acesso.");
    if (!data.session) throw redirect({ to: "/login", search: { next: location.pathname + location.searchStr + location.hash } });
  },
  loaderDeps: ({ search }) => ({ id: search.authorization_id }),
  loader: async ({ deps }) => {
    const { data, error } = await consentApi().getAuthorizationDetails(deps.id);
    if (error || !data) throw new Error("Solicitação inválida ou expirada.");
    const immediate = consentRedirect(data);
    if (immediate && !data.client) throw redirect({ href: immediate });
    const { data: sessionData } = await supabase.auth.getSession();
    return { details: data, email: sessionData.session?.user.email ?? "Conta conectada" };
  },
  pendingComponent: ConsentPending,
  errorComponent: ConsentError,
  component: ConsentPage,
});

function ConsentPending() {
  return <main className="flex min-h-screen items-center justify-center p-6"><p role="status">Conferindo a solicitação…</p></main>;
}
function ConsentError() {
  return <main className="mx-auto max-w-lg space-y-4 px-6 py-16"><h1 className="text-xl font-semibold">Não foi possível abrir a autorização</h1><p role="alert">A solicitação pode ter expirado ou estar indisponível. Inicie a conexão novamente no assistente.</p><Button variant="outline" asChild><a href="/">Voltar à Norauto</a></Button></main>;
}
function ConsentPage() {
  const { details, email } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const client = details.client?.name ?? details.client?.client_name ?? "Assistente";
  const scopes = details.scopes ?? (details.scope ?? "").split(" ").filter(Boolean);
  const labels: Record<string, string> = { openid: "Identificar sua conta", email: "Compartilhar seu e-mail", profile: "Compartilhar seu perfil básico" };
  async function decide(approve: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const api = consentApi();
      const result = approve ? await api.approveAuthorization(authorization_id) : await api.denyAuthorization(authorization_id);
      const target = consentRedirect(result.data);
      if (result.error || !target) throw new Error("Falha na autorização.");
      window.location.assign(target);
    } catch { setError("Não foi possível concluir. Tente novamente ou reinicie a conexão no assistente."); setBusy(false); }
  }
  async function switchAccount() {
    setBusy(true);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) { setError("Não foi possível sair da conta."); setBusy(false); return; }
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  return <main className="mx-auto max-w-lg space-y-6 px-6 py-12">
    <img src={logo.url} alt="Norauto" className="h-12 w-auto" />
    <h1 className="text-2xl font-semibold">Conectar {client} à Norauto Gestão</h1>
    <div className="flex flex-wrap items-center justify-between gap-2 border-y py-3"><span className="break-all text-sm">{email}</span><Button variant="ghost" disabled={busy} onClick={switchAccount}>Trocar conta</Button></div>
    <p>{client} poderá consultar robôs em seu nome, somente nas filiais e módulos autorizados.</p>
    {details.redirect_uri && <p className="break-all text-sm text-muted-foreground">Destino do assistente: {details.redirect_uri}</p>}
    {scopes.length > 0 && <ul className="list-disc space-y-2 pl-5 text-sm">{scopes.map(scope => <li key={scope}>{labels[scope] ?? `Permissão adicional solicitada: ${scope}`}</li>)}</ul>}
    <p className="text-sm text-muted-foreground">Sem cadastro, edição, exclusão ou execução de automações. Esta autorização não altera suas permissões nem libera outras filiais.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => decide(true)}>{busy ? "Aguarde…" : "Autorizar conexão"}</Button><Button variant="outline" disabled={busy} onClick={() => decide(false)}>Cancelar conexão</Button></div>
  </main>;
}