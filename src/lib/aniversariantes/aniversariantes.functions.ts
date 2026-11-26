import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aniversariantesDoMes, hojeNoFuso, type ColabEntrada } from "./regras";

async function exigirRh(supabase: any, userId: string) {
  const { data } = await supabase.rpc("e_rh", { _u: userId });
  if (!data) throw new Response("Sem permissão", { status: 403 });
}

/** Lista do mês: devolve só dia/mês e nome — nunca ano de nascimento nem idade. Respeita RLS de filial. */
export const listarAniversariantes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mes: number; ano: number }) => {
    const mes = Math.trunc(Number(d.mes)), ano = Math.trunc(Number(d.ano));
    if (!(mes >= 1 && mes <= 12 && ano >= 1900 && ano <= 2200)) throw new Error("Mês/ano inválido");
    return { mes, ano };
  })
  .handler(async ({ data, context }) => {
    await exigirRh(context.supabase, context.userId);
    const colabs: ColabEntrada[] = [];
    for (let de = 0; ; de += 1000) {
      const { data: r, error } = await context.supabase.from("sgg_colaboradores").select("id, nome, ativo, data_nascimento").eq("ativo", true).order("id").range(de, de + 999);
      if (error) throw new Error(error.message);
      colabs.push(...(r ?? []));
      if (!r || r.length < 1000) break;
    }
    await context.supabase.from("aniversariantes_consultas").insert({ user_id: context.userId, mes: data.mes, ano: data.ano });
    const hoje = hojeNoFuso("America/Sao_Paulo");
    return { ...aniversariantesDoMes(colabs, data.mes, data.ano, hoje), hoje };
  });

/** Reenvio manual de um lembrete com falha (RH). */
export const reenviarLembrete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(d.id)) throw new Error("id inválido");
    return d;
  })
  .handler(async ({ data, context }) => {
    await exigirRh(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { entregar, emailsDe } = await import("./lembretes.server");
    const { data: linha } = await supabaseAdmin.from("log_lembretes_aniversario").select("id, canal, status, colaborador_nome, dia_aniversario, chave_idempotencia").eq("id", data.id).maybeSingle();
    if (!linha || linha.status !== "falha") throw new Error("Só lembretes com falha podem ser reenviados");
    const { data: cfg } = await supabaseAdmin.from("config_lembretes_aniversario").select("destinatarios").order("criado_em").limit(1).maybeSingle();
    return { ok: await entregar(supabaseAdmin, { ...linha, chave_idempotencia: `${linha.chave_idempotencia}:reenvio:${Date.now()}` }, emailsDe(cfg?.destinatarios)) };
  });
