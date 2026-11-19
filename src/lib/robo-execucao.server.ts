// Fecha a rodada de um robô gravando status, erro e último sucesso em automation_locks.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ROBOS } from "./saude-robos";

type Db = SupabaseClient<Database>;

export async function finalizarRobo(db: Db, lock: string, status: "ok" | "parcial" | "erro" | "ignorado", erro: string | null, resultado: unknown) {
  const agora = new Date().toISOString();
  const patch: Record<string, unknown> = { locked_until: agora, last_run_at: agora, last_result: resultado as never, last_status: status, last_error: erro,
    intervalo_min: ROBOS.find((r) => r.nome === lock)?.intervaloMin ?? null };
  if (status === "ok" || status === "parcial") patch.last_ok_at = agora;
  if (status === "ignorado") { delete patch.last_status; delete patch.last_error; delete patch.last_result; delete patch.locked_until; delete patch.last_run_at; }
  const { error } = await db.from("automation_locks").update(patch as never).eq("name", lock);
  if (error) console.error(`finalizarRobo ${lock}`, error.message);
}

/** Erro em segundo plano (depois da resposta 202) também fica registrado. */
export async function registrarFalhaRobo(db: Db, lock: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`robô ${lock}`, e);
  await finalizarRobo(db, lock, "erro", msg, { erro: msg });
}
