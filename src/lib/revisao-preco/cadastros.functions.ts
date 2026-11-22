import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { contratoSchema, contratosSobrepostos, faixasSobrepostas, limiteSchema, motoristaSchema, postoSchema, primeiroErro, regraSchema, veiculoSchema } from "./cadastros";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient; userId: string };

function validar<S extends z.ZodType>(schema: S, d: unknown): z.output<S> {
  const r = schema.safeParse(d);
  if (!r.success) throw new Error(primeiroErro(r.error));
  return r.data;
}
async function exigirGestor({ supabase, userId }: Ctx) {
  const [a, g] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "gerente_geral" }),
  ]);
  if (!a.data && !g.data) throw new Error("Somente admin ou gerente geral altera os cadastros da Revisão de Preço.");
}
function falha(e: { code?: string; message: string } | null) {
  if (!e) return;
  if (e.code === "23P01") throw new Error("Já existe registro ativo com período ou faixa sobreposta.");
  if (e.code === "23505") throw new Error("Registro duplicado.");
  throw new Error(e.message);
}

export const salvarVeiculoRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(veiculoSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { data: v, error } = await context.supabase.from("manut_veiculos").select("filial_id").eq("id", data.veiculo_id).maybeSingle();
    falha(error); if (!v) throw new Error("Veículo não encontrado ou fora das suas filiais.");
    falha((await context.supabase.from("rp_veiculo_parametros").upsert({ ...data, filial_id: v.filial_id }, { onConflict: "veiculo_id" })).error);
    return { ok: true };
  });

export const salvarMotoristaRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(motoristaSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { id, ...valores } = data;
    falha((id ? await context.supabase.from("rp_motoristas").update(valores).eq("id", id) : await context.supabase.from("rp_motoristas").insert(valores)).error);
    return { ok: true };
  });

export const salvarPostoRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(postoSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { cnpj, ...dados } = data;
    const { data: p, error } = await context.supabase.from("frota_postos").select("filial_id,cnpj").eq("id", data.posto_id).maybeSingle();
    falha(error); if (!p) throw new Error("Posto não encontrado ou fora das suas filiais.");
    if ((p.cnpj ?? "").replace(/\D/g, "") !== cnpj) falha((await context.supabase.rpc("rp_posto_definir_cnpj", { _posto: data.posto_id, _cnpj: cnpj })).error);
    falha((await context.supabase.from("rp_posto_dados").upsert({ ...dados, lat: dados.lat ?? null, lng: dados.lng ?? null, filial_id: p.filial_id }, { onConflict: "posto_id" })).error);
    return { ok: true };
  });

export const salvarContratoRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(contratoSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { data: p, error } = await context.supabase.from("frota_postos").select("filial_id").eq("id", data.posto_id).maybeSingle();
    falha(error); if (!p) throw new Error("Posto não encontrado ou fora das suas filiais.");
    const { data: ex, error: e2 } = await context.supabase.from("rp_contratos_preco").select("id,posto_id,produto,vigencia_inicio,vigencia_fim,ativo").eq("posto_id", data.posto_id);
    falha(e2);
    const choque = contratosSobrepostos({ ...data, vigencia_fim: data.vigencia_fim ?? null }, ex ?? []);
    if (choque.length) throw new Error(`Já existe contrato ativo de ${data.produto} neste posto com vigência sobreposta (desde ${choque[0]!.vigencia_inicio}).`);
    const { id, ...valores } = { ...data, vigencia_fim: data.vigencia_fim ?? null, filial_id: p.filial_id };
    falha((id ? await context.supabase.from("rp_contratos_preco").update(valores).eq("id", id) : await context.supabase.from("rp_contratos_preco").insert(valores)).error);
    return { ok: true };
  });

export const salvarLimiteRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(limiteSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const { data: ex, error } = await context.supabase.from("rp_limites_aprovacao").select("id,filial_id,perfil_aprovador,valor_min,valor_max");
    falha(error);
    if (faixasSobrepostas({ ...data, valor_max: data.valor_max ?? null }, ex ?? []).length) throw new Error("Já existe faixa deste perfil que cruza estes valores.");
    const { id, ...valores } = { ...data, valor_max: data.valor_max ?? null };
    falha((id ? await context.supabase.from("rp_limites_aprovacao").update(valores).eq("id", id) : await context.supabase.from("rp_limites_aprovacao").insert(valores)).error);
    return { ok: true };
  });

export const novaVersaoRegraRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(regraSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    falha((await context.supabase.rpc("rp_regra_nova_versao", { _filial: data.filial_id as string, _chave: data.chave, _valor: data.valor as never, _inicio: data.vigencia_inicio })).error);
    return { ok: true };
  });

const excluirSchema = z.object({ tabela: z.enum(["rp_motoristas", "rp_contratos_preco", "rp_limites_aprovacao"]), id: z.string().uuid() });
export const excluirCadastroRp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => validar(excluirSchema, d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    falha((await context.supabase.from(data.tabela).delete().eq("id", data.id)).error);
    return { ok: true };
  });
