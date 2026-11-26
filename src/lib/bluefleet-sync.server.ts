// Robô Blue Fleet: lê (somente GET) títulos, faturas, veículos, contratos e solicitações e espelha em bluefleet_registros.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { chamarApi } from "./bluefleet-api.server";
import { mapear, type TipoBF } from "./bluefleet-espelho";
import { confere } from "./saude-robos";
import { finalizarRobo } from "./robo-execucao.server";

export const BLUEFLEET_SYNC = "bluefleet-sync";
const POR_PAGINA = 100, MAX_PAGINAS = 20, PRAZO_MS = 25_000;
const dia = (off: number) => new Date(Date.now() + off * 864e5).toISOString().slice(0, 10);

const FONTES: { tipo: TipoBF; path: string; query: () => Record<string, string> }[] = [
  { tipo: "titulo", path: "/financial-entry", query: () => ({ StartDate: dia(-120), EndDate: dia(120) }) },
  { tipo: "fatura", path: "/financial-invoice", query: () => ({}) },
  { tipo: "veiculo", path: "/vehicle", query: () => ({}) },
  { tipo: "contrato_item", path: "/contract-item/search", query: () => ({}) },
  { tipo: "solicitacao", path: "/contract-item-request/search", query: () => ({ InitialDate: dia(-90), FinalDate: dia(1) }) },
];

export async function sincronizarBlueFleet(db: SupabaseClient<Database>, manual = false) {
  const agora = new Date();
  confere(await db.from("automation_locks").upsert({ name: BLUEFLEET_SYNC, locked_until: agora.toISOString() }, { onConflict: "name", ignoreDuplicates: true }), "Preparar robô Blue Fleet");
  let q = db.from("automation_locks").update({ locked_until: new Date(agora.getTime() + 120_000).toISOString() }).eq("name", BLUEFLEET_SYNC).lte("locked_until", agora.toISOString());
  if (!manual) q = q.or(`last_run_at.is.null,last_run_at.lt.${new Date(agora.getTime() - 60 * 60_000).toISOString()}`);
  const trava = confere(await q.select("name"), "Reservar robô Blue Fleet");
  if (!trava.data?.length) return { ignorado: true };
  const fim = Date.now() + PRAZO_MS;
  const contagem: Record<string, number> = {};
  const falhas: string[] = [];
  try {
    for (const f of FONTES) {
      contagem[f.tipo] = 0;
      for (let p = 0; p < MAX_PAGINAS && Date.now() < fim; p++) {
        const r = await chamarApi("GET", f.path, { ...f.query(), Offset: String(p * POR_PAGINA), Count: String(POR_PAGINA) });
        if (r.status >= 400) { falhas.push(`${f.tipo}: HTTP ${r.status}`); break; }
        const lista = ((r.json as { data?: unknown[] } | null)?.data ?? []) as Record<string, unknown>[];
        const linhas = lista.map((x) => mapear(f.tipo, x)).filter((x): x is NonNullable<typeof x> => !!x)
          .map((l) => ({ ...l, dados: l.dados as never, atualizado_em: new Date().toISOString() }));
        if (linhas.length) { confere(await db.from("bluefleet_registros").upsert(linhas, { onConflict: "tipo,externo_id" }), `Gravar ${f.tipo}`); contagem[f.tipo]! += linhas.length; }
        if (lista.length < POR_PAGINA) break;
      }
      if (Date.now() >= fim) { falhas.push("tempo esgotado; restante na próxima rodada"); break; }
    }
    const status = falhas.length ? (Object.values(contagem).some((c) => c > 0) ? "parcial" : "erro") : "ok";
    const resultado = { contagem, falhas };
    await finalizarRobo(db, BLUEFLEET_SYNC, status, falhas.join("; ") || null, resultado);
    return resultado;
  } catch (e) {
    const msg = (e as Error).message;
    await finalizarRobo(db, BLUEFLEET_SYNC, "erro", msg, { contagem, erro: msg });
    throw e;
  }
}
