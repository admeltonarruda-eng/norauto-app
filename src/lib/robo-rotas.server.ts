/** Rota de cada robô (nome do lock → arquivo em /api/public/jobs). */
export const ROTAS: Record<string, () => Promise<{ Route: unknown }>> = {
  abastecimento_planilha_sharepoint: () => import("@/routes/api/public/jobs/abastecimento-planilha"),
  abastecimento_manutencao: () => import("@/routes/api/public/jobs/abastecimento-manutencao"),
  fluxo_caixa_sharepoint: () => import("@/routes/api/public/jobs/fluxo-caixa-planilha"),
  "medicoes-automaticas": () => import("@/routes/api/public/jobs/medicoes-automaticas"),
  "consistencia-diaria": () => import("@/routes/api/public/jobs/consistencia-diaria"),
  "monday-sync": () => import("@/routes/api/public/jobs/monday-sync"),
  "avisos-manutencao": () => import("@/routes/api/public/jobs/avisos-manutencao"),
  "lembretes-satisfacao": () => import("@/routes/api/public/jobs/lembretes-satisfacao"),
  "robo-avaliador": () => import("@/routes/api/public/jobs/robo-avaliador"),
  "cupom-ia": () => import("@/routes/api/public/jobs/cupom-ia"),
  "vigia-robos": () => import("@/routes/api/public/jobs/vigia-robos"),
  "powerfleet-monitor": () => import("@/routes/api/public/jobs/powerfleet-monitor"),
  "bluefleet-sync": () => import("@/routes/api/public/jobs/bluefleet-sync"),
  "regua-documentos": () => import("@/routes/api/public/jobs/regua-documentos"),
};

type Post = (c: { request: Request }) => Promise<Response>;
/** Valida o cadastro e resolve o handler sem executar o robô. */
export async function prepararRobo(nome: string): Promise<Post> {
  if (!Object.hasOwn(ROTAS, nome)) throw new Error("Rota do robô não configurada.");
  const mod = await ROTAS[nome]();
  const post = (mod.Route as { options?: { server?: { handlers?: { POST?: Post } } } })?.options?.server?.handlers?.POST;
  if (typeof post !== "function") throw new Error("Rotina do robô indisponível.");
  return post;
}
/** Roda a mesma rotina do agendador para um robô (sem regra nova). */
export async function rodarRobo(nome: string): Promise<Response> {
  const secret = process.env["LOVABLE_CRON_SECRET"];
  if (!secret) throw new Error("Agendador não configurado.");
  const post = await prepararRobo(nome);
  return post({ request: new Request("https://interno/retentativa", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}" }) });
}
