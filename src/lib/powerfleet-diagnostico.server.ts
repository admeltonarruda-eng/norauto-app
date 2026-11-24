type EtapaDiag = { etapa: string; ok: boolean; detalhe: string };

/** Shared read-only diagnostic. Never returns credentials, tokens or raw provider bodies. */
export async function executarDiagnosticoPowerFleet(
  credenciais: Record<string, string | undefined> = process.env,
  requisitar: typeof fetch = fetch,
  timeoutMs = 15_000,
): Promise<{ etapas: EtapaDiag[] }> {
    const etapas: EtapaDiag[] = [];
    const fim = () => ({ etapas });
    const env = (k: string) => (credenciais[k] ?? "").trim();

    // 1. Credenciais cadastradas
    const nomes = { POWERFLEET_CLIENT_ID: "Client ID", POWERFLEET_CLIENT_SECRET: "Client Secret", POWERFLEET_USUARIO: "Usuário", POWERFLEET_SENHA: "Senha", POWERFLEET_REGIAO: "Região" } as const;
    const faltam = Object.entries(nomes).filter(([k]) => !env(k)).map(([, n]) => n);
    const espacos = Object.entries(nomes).filter(([k]) => { const v = credenciais[k] ?? ""; return v && v !== v.trim(); }).map(([, n]) => n);
    etapas.push({ etapa: "1. Credenciais cadastradas", ok: !faltam.length, detalhe: faltam.length ? `Faltando: ${faltam.join(", ")}.` : espacos.length ? `Todas cadastradas (espaços extras removidos em: ${espacos.join(", ")}).` : "Todas as 5 credenciais estão cadastradas." });
    if (faltam.length) return fim();

    // 2. Região
    const r = env("POWERFLEET_REGIAO").toLowerCase();
    const validas = ["us", "uk", "za", "au", "ent", "om", "alg"];
    const regOk = validas.includes(r);
    etapas.push({ etapa: "2. Região", ok: regOk, detalhe: regOk ? `Região "${r.toUpperCase()}".` : `Região inválida. Use: ${validas.join(", ")}.` });
    if (!regOk) return fim();

    const tempo = (ms: number) => AbortSignal.timeout(Math.min(ms, timeoutMs));
    // 3. Servidor de login acessível
    const idUrl = `https://identity.${r}.mixtelematics.com/core`;
    try {
      const res = await requisitar(`${idUrl}/.well-known/openid-configuration`, { signal: tempo(10_000) });
      etapas.push({ etapa: "3. Servidor de login da Power Fleet", ok: res.ok, detalhe: res.ok ? "Respondeu normalmente." : `Respondeu com erro HTTP ${res.status}.` });
      if (!res.ok) return fim();
    } catch { etapas.push({ etapa: "3. Servidor de login da Power Fleet", ok: false, detalhe: `Não respondeu em ${Math.min(10_000, timeoutMs) / 1000} s (rede ou região errada).` }); return fim(); }

    // 4. Client ID/Secret + 5. Usuário/Senha (mesma chamada; o erro indica qual)
    let token = "";
    try {
      const body = new URLSearchParams({ grant_type: "password", username: env("POWERFLEET_USUARIO"), password: env("POWERFLEET_SENHA"), scope: "offline_access MiX.Integrate" });
      const res = await requisitar(`${idUrl}/connect/token`, { method: "POST", signal: tempo(15_000), headers: { Authorization: `Basic ${btoa(`${env("POWERFLEET_CLIENT_ID")}:${env("POWERFLEET_CLIENT_SECRET")}`)}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: body.toString() });
      const txt = await res.text();
      let err = "";
      try { const j = JSON.parse(txt); err = j.error ?? ""; if (res.ok) token = j.access_token ?? ""; } catch { /* texto */ }
      if (err === "invalid_client" || err === "unauthorized_client") {
        etapas.push({ etapa: "4. Client ID e Client Secret", ok: false, detalhe: `Recusados pela Power Fleet (${err}). Confira se foram colados sem espaços e se foram emitidos para a região ${r.toUpperCase()}.` });
        return fim();
      }
      etapas.push({ etapa: "4. Client ID e Client Secret", ok: true, detalhe: "Aceitos pela Power Fleet." });
      if (err === "invalid_scope") { etapas.push({ etapa: "5. Usuário e senha", ok: false, detalhe: "O cliente não tem permissão para o escopo MiX.Integrate — peça à Power Fleet para liberar." }); return fim(); }
      if (!res.ok || !token) { etapas.push({ etapa: "5. Usuário e senha", ok: false, detalhe: err === "invalid_grant" ? "Usuário ou senha recusados (ou usuário sem acesso à API)." : `Erro ${res.status}: resposta de autenticação recusada.` }); return fim(); }
      etapas.push({ etapa: "5. Usuário e senha", ok: true, detalhe: "Login aceito e token recebido." });
    } catch { etapas.push({ etapa: "4. Client ID e Client Secret", ok: false, detalhe: `O servidor de login não respondeu em ${Math.min(15_000, timeoutMs) / 1000} s.` }); return fim(); }

    // 6. Acesso aos dados
    try {
      const res = await requisitar(`https://integrate.${r}.mixtelematics.com/api/organisationgroups`, { signal: tempo(15_000), headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
      const txt = await res.text();
      let n = 0; try { const j = JSON.parse(txt); if (Array.isArray(j)) n = j.length; } catch { /* */ }
      etapas.push({ etapa: "6. Acesso aos dados da frota", ok: res.ok, detalhe: res.ok ? `Conectado. ${n} organização(ões) visíveis para este usuário.` : res.status === 403 ? "Login certo, mas o usuário não tem permissão para ler os dados da organização." : `Erro HTTP ${res.status}.` });
    } catch { etapas.push({ etapa: "6. Acesso aos dados da frota", ok: false, detalhe: `A API não respondeu em ${Math.min(15_000, timeoutMs) / 1000} s.` }); }
    return fim();
}
