import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type EtapaDiag = { etapa: string; ok: boolean; detalhe: string };

/** Diagnóstico passo a passo da Power Fleet (admin/gerente geral). Nunca devolve valores das credenciais. */
export const diagnosticarPowerFleet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ etapas: EtapaDiag[] }> => {
    const [a, g] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "gerente_geral" }),
    ]);
    if (!a.data && !g.data) throw new Error("Só administrador ou gerente geral pode diagnosticar a Power Fleet.");
    const etapas: EtapaDiag[] = [];
    const fim = () => ({ etapas });
    const env = (k: string) => (process.env[k] ?? "").trim();

    // 1. Credenciais cadastradas
    const nomes = { POWERFLEET_CLIENT_ID: "Client ID", POWERFLEET_CLIENT_SECRET: "Client Secret", POWERFLEET_USUARIO: "Usuário", POWERFLEET_SENHA: "Senha", POWERFLEET_REGIAO: "Região" } as const;
    const faltam = Object.entries(nomes).filter(([k]) => !env(k)).map(([, n]) => n);
    const espacos = Object.entries(nomes).filter(([k]) => { const v = process.env[k] ?? ""; return v && v !== v.trim(); }).map(([, n]) => n);
    etapas.push({ etapa: "1. Credenciais cadastradas", ok: !faltam.length, detalhe: faltam.length ? `Faltando: ${faltam.join(", ")}.` : espacos.length ? `Todas cadastradas (espaços extras removidos em: ${espacos.join(", ")}).` : "Todas as 5 credenciais estão cadastradas." });
    if (faltam.length) return fim();

    // 2. Região
    const r = env("POWERFLEET_REGIAO").toLowerCase();
    const validas = ["us", "uk", "za", "au", "ent", "om", "alg"];
    const regOk = validas.includes(r);
    etapas.push({ etapa: "2. Região", ok: regOk, detalhe: regOk ? `Região "${r.toUpperCase()}".` : `"${r}" não é uma região válida. Use: ${validas.join(", ")}.` });
    if (!regOk) return fim();

    const tempo = (ms: number) => AbortSignal.timeout(ms);
    // 3. Servidor de login acessível
    const idUrl = `https://identity.${r}.mixtelematics.com/core`;
    try {
      const res = await fetch(`${idUrl}/.well-known/openid-configuration`, { signal: tempo(10_000) });
      etapas.push({ etapa: "3. Servidor de login da Power Fleet", ok: res.ok, detalhe: res.ok ? "Respondeu normalmente." : `Respondeu com erro HTTP ${res.status}.` });
      if (!res.ok) return fim();
    } catch { etapas.push({ etapa: "3. Servidor de login da Power Fleet", ok: false, detalhe: "Não respondeu em 10 s (rede ou região errada)." }); return fim(); }

    // 4. Client ID/Secret + 5. Usuário/Senha (mesma chamada; o erro indica qual)
    let token = "";
    try {
      const body = new URLSearchParams({ grant_type: "password", username: env("POWERFLEET_USUARIO"), password: env("POWERFLEET_SENHA"), scope: "offline_access MiX.Integrate" });
      const res = await fetch(`${idUrl}/connect/token`, { method: "POST", signal: tempo(15_000), headers: { Authorization: `Basic ${btoa(`${env("POWERFLEET_CLIENT_ID")}:${env("POWERFLEET_CLIENT_SECRET")}`)}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: body.toString() });
      const txt = await res.text();
      let err = ""; let desc = "";
      try { const j = JSON.parse(txt); err = j.error ?? ""; desc = j.error_description ?? ""; if (res.ok) token = j.access_token ?? ""; } catch { /* texto */ }
      if (err === "invalid_client" || err === "unauthorized_client") {
        etapas.push({ etapa: "4. Client ID e Client Secret", ok: false, detalhe: `Recusados pela Power Fleet (${err}). Confira se foram colados sem espaços e se foram emitidos para a região ${r.toUpperCase()}.` });
        return fim();
      }
      etapas.push({ etapa: "4. Client ID e Client Secret", ok: true, detalhe: "Aceitos pela Power Fleet." });
      if (err === "invalid_scope") { etapas.push({ etapa: "5. Usuário e senha", ok: false, detalhe: "O cliente não tem permissão para o escopo MiX.Integrate — peça à Power Fleet para liberar." }); return fim(); }
      if (!res.ok || !token) { etapas.push({ etapa: "5. Usuário e senha", ok: false, detalhe: err === "invalid_grant" ? "Usuário ou senha recusados (ou usuário sem acesso à API)." : `Erro ${res.status}: ${desc || err || txt.slice(0, 200)}` }); return fim(); }
      etapas.push({ etapa: "5. Usuário e senha", ok: true, detalhe: "Login aceito e token recebido." });
    } catch { etapas.push({ etapa: "4. Client ID e Client Secret", ok: false, detalhe: "O servidor de login não respondeu em 15 s." }); return fim(); }

    // 6. Acesso aos dados
    try {
      const res = await fetch(`https://integrate.${r}.mixtelematics.com/api/organisationgroups`, { signal: tempo(15_000), headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
      const txt = await res.text();
      let n = 0; try { const j = JSON.parse(txt); if (Array.isArray(j)) n = j.length; } catch { /* */ }
      etapas.push({ etapa: "6. Acesso aos dados da frota", ok: res.ok, detalhe: res.ok ? `Conectado. ${n} organização(ões) visíveis para este usuário.` : res.status === 403 ? "Login certo, mas o usuário não tem permissão para ler os dados da organização." : `Erro HTTP ${res.status}.` });
    } catch { etapas.push({ etapa: "6. Acesso aos dados da frota", ok: false, detalhe: "A API não respondeu em 15 s." }); }
    return fim();
  });
