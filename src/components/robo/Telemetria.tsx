import { useEffect } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { classificarChamada, definirUsuarioRobo, trackFeatureEvent } from "@/lib/robo/telemetry";

/** Rota da tela em uso (padrão, ex.: /sgg/cracha/$id) — vira a chave da funcionalidade. */
let telaAtual = "";
let instalado = false;

function instalar() {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "");
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    let acao = null as ReturnType<typeof classificarChamada>;
    let tam = 0;
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const mesmo = url.startsWith(base) || url.startsWith("/") || url.startsWith(window.location.origin);
      const metodo = init?.method ?? (input instanceof Request ? input.method : "GET");
      const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      acao = mesmo && telaAtual ? classificarChamada(url, metodo, h.get("Prefer") ?? "") : null;
      const b = init?.body;
      tam = typeof b === "string" ? b.length : b instanceof Blob ? b.size : 0;
    } catch { acao = null; }
    if (!acao) return original(input, init);
    const t0 = performance.now(); const tela = telaAtual;
    try {
      const r = await original(input, init);
      trackFeatureEvent({ featureKey: tela, acao, duracaoMs: performance.now() - t0, sucesso: r.ok, ...(r.ok ? {} : { codigoErro: `http_${r.status}` }), contexto: { rota: tela, payload_size: tam } });
      return r;
    } catch (e) {
      trackFeatureEvent({ featureKey: tela, acao, duracaoMs: performance.now() - t0, sucesso: false, codigoErro: "rede", contexto: { rota: tela, payload_size: tam } });
      throw e;
    }
  };
  // Exportações (PDF/Excel/CSV) saem por link de download.
  const marcar = (a: HTMLAnchorElement) => { try { if (a.download && telaAtual) trackFeatureEvent({ featureKey: telaAtual, acao: "export", contexto: { rota: telaAtual } }); } catch { /* silencioso */ } };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { marcar(this); return click.call(this); };
  const disp = HTMLAnchorElement.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (this: HTMLAnchorElement, ev: Event) { if (ev.type === "click") marcar(this); return disp.call(this, ev); };
  document.addEventListener("click", (ev) => { const a = (ev.target as Element | null)?.closest?.("a[download]"); if (a && ev.isTrusted) marcar(a as HTMLAnchorElement); }, true);
}

/** Observação do Robô Avaliador: registra uso de cada tela sem interferir nela. */
export function RoboTelemetria() {
  const { user, roles } = useAuth();
  const router = useRouter();
  const rota = useRouterState({ select: (s) => s.matches[s.matches.length - 1]?.fullPath ?? "" });
  useEffect(() => { definirUsuarioRobo(user?.id, roles[0]); }, [user?.id, roles]);
  useEffect(() => { instalar(); }, []);
  useEffect(() => {
    let t0 = performance.now();
    const a = router.subscribe("onBeforeLoad", () => { t0 = performance.now(); });
    const b = router.subscribe("onResolved", () => {
      const s = router.state.matches[router.state.matches.length - 1]?.fullPath ?? "";
      telaAtual = s.length > 1 ? s.replace(/\/$/, "") : s;
      trackFeatureEvent({ featureKey: telaAtual, acao: "view", duracaoMs: performance.now() - t0, contexto: { rota: telaAtual } });
    });
    return () => { a(); b(); };
  }, [router]);
  useEffect(() => { telaAtual = rota.length > 1 ? rota.replace(/\/$/, "") : rota; }, [rota]);
  return null;
}
