// Fecha a rodada de um robô gravando status, erro e último sucesso em automation_locks.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ROBOS, confere } from "./saude-robos";

type Db = SupabaseClient<Database>;

export async function finalizarRobo(db: Db, lock: string, status: "ok" | "parcial" | "erro" | "ignorado", erro: string | null, resultado: unknown) {
  const agora = new Date().toISOString();
  const patch: Record<string, unknown> = { locked_until: agora, last_run_at: agora, last_result: resultado as never, last_status: status, last_error: erro,
    intervalo_min: ROBOS.find((r) => r.nome === lock)?.intervaloMin ?? null };
  if (status === "ok" || status === "parcial") patch.last_ok_at = agora;
  if (status === "ignorado") { delete patch.last_status; delete patch.last_error; delete patch.last_result; delete patch.locked_until; delete patch.last_run_at; }
  const { data } = confere(await db.from("automation_locks").update(patch as never).eq("name", lock).select("name"), `Registrar resultado de ${lock}`);
  if (!data?.length) throw new Error(`Registrar resultado de ${lock}: registro da automação ausente.`);
}

/** Erro em segundo plano (depois da resposta 202) também fica registrado. */
export async function registrarFalhaRobo(db: Db, lock: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`robô ${lock}`, e);
  await finalizarRobo(db, lock, "erro", msg, { erro: msg });
}

/** Progresso por etapa gravado na linha da execução (etapa atual + tempo de cada uma): uma execução cortada mostra onde parou. */
export function registroEtapas(db: Db, tabela: "abastecimento_sync_execucoes" | "fin_sync_execucoes", id: string | null | undefined) {
  const etapas: { etapa: string; ms: number | null; inicio: string }[] = [];
  let t0 = Date.now();
  const gravar = async (etapa: string) => {
    if (!id) return;
    const { error } = await db.from(tabela).update({ etapa, etapas: etapas as never }).eq("id", id);
    if (error) console.error(`${tabela} etapa`, error.message);
  };
  const fechar = () => { const u = etapas[etapas.length - 1]; if (u && u.ms == null) u.ms = Date.now() - t0; };
  return {
    etapas,
    async etapa(nome: string) { fechar(); t0 = Date.now(); etapas.push({ etapa: nome, ms: null, inicio: new Date().toISOString() }); await gravar(nome); },
    /** Fecha a última etapa; o chamador grava `etapas` junto com o resultado final. */
    fim() { fechar(); return etapas; },
  };
}

/** Robôs sem trava própria: garante a linha em automation_locks e grava a rodada, para aparecerem na saúde das automações. */
export async function registrarRodadaRobo(db: Db, lock: string, status: "ok" | "parcial" | "erro", erro: string | null, resultado: unknown) {
  confere(await db.from("automation_locks").upsert({ name: lock, locked_until: new Date().toISOString() }, { onConflict: "name", ignoreDuplicates: true }), `Preparar registro de ${lock}`);
  await finalizarRobo(db, lock, status, erro, resultado);
}
