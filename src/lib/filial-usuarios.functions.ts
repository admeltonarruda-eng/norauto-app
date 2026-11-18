import { createServerFn } from "@tanstack/react-start";
import { traduzirErroAuth } from "@/lib/senha";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Perfis que podem ser convidados para uma filial (admin/gerente geral ficam fora: veem tudo). */
export const PERFIS_CONVITE = ["gestor", "fiscal", "analista", "motorista"] as const;

async function exigirAdmin(supabase: { from: (t: "user_roles") => any }, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: { role: string }) => r.role === "admin")) {
    throw new Error("Somente o administrador da matriz pode criar logins de filial.");
  }
}

function destinoSeguro(origem: string) {
  const u = new URL(origem);
  if (u.protocol !== "https:" && u.hostname !== "localhost") throw new Error("Endereço de retorno inválido.");
  return `${u.origin}/definir-senha`;
}

/**
 * Cria o login de um usuário de filial: envia convite por e-mail (ele define a própria senha),
 * define o perfil e libera somente as filiais escolhidas. Se o e-mail já tiver conta,
 * apenas ajusta perfil/filiais e reenvia o link de acesso se ele ainda não entrou.
 */
export const convidarUsuarioFilial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      email: z.string().trim().toLowerCase().email().max(254),
      nome: z.string().trim().min(2).max(120),
      perfil: z.enum(PERFIS_CONVITE),
      filialIds: z.array(z.string().uuid()).min(1).max(20),
      origem: z.string().url().max(300),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase, context.userId);
    const redirectTo = destinoSeguro(data.origem);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    const { data: filiais, error: fe } = await db.from("filiais").select("id,is_matriz,ativo").in("id", data.filialIds);
    if (fe) throw new Error(fe.message);
    if ((filiais ?? []).length !== data.filialIds.length || (filiais ?? []).some((f) => !f.ativo)) throw new Error("Filial inválida ou inativa.");

    const { data: existente } = await db.from("profiles").select("id").ilike("email", data.email).maybeSingle();
    let userId = existente?.id as string | undefined;
    let acao: "convidado" | "reenviado" | "atualizado" = "atualizado";

    if (userId) {
      const { data: roles } = await db.from("user_roles").select("role").eq("user_id", userId);
      const rs = (roles ?? []).map((r) => r.role as string);
      if (rs.includes("admin") || rs.includes("gerente_geral")) {
        throw new Error("Este e-mail é de um administrador/gerente geral, que já vê todas as filiais. Use outro e-mail para o gestor da filial.");
      }
      const { data: u } = await db.auth.admin.getUserById(userId);
      if (u?.user && !u.user.last_sign_in_at) {
        const { error } = await db.auth.resetPasswordForEmail(data.email, { redirectTo });
        if (error) throw new Error(`Não foi possível reenviar o acesso: ${traduzirErroAuth(error.message)}`);
        acao = "reenviado";
      }
    } else {
      const { data: inv, error } = await db.auth.admin.inviteUserByEmail(data.email, { data: { full_name: data.nome }, redirectTo });
      if (error || !inv.user) throw new Error(`Não foi possível enviar o convite: ${error ? traduzirErroAuth(error.message) : "erro desconhecido"}`);
      userId = inv.user.id;
      acao = "convidado";
    }

    await db.from("profiles").update({ full_name: data.nome }).eq("id", userId);
    const { error: de } = await db.from("user_roles").delete().eq("user_id", userId);
    if (de) throw new Error(de.message);
    const { error: re } = await db.from("user_roles").insert({ user_id: userId, role: data.perfil });
    if (re) throw new Error(re.message);
    const { error: ae } = await db.from("filial_acessos").delete().eq("user_id", userId);
    if (ae) throw new Error(ae.message);
    const { error: ie } = await db.from("filial_acessos").insert(data.filialIds.map((filial_id) => ({ user_id: userId!, filial_id })));
    if (ie) throw new Error(ie.message);

    return { userId, acao };
  });

/** Situação do login (convite pendente ou já acessou) dos usuários de filial. */
export const situacaoLogins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context.supabase, context.userId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw new Error(error.message);
    return data.users.map((u) => ({
      id: u.id,
      convidadoEm: u.invited_at ?? null,
      ultimoAcesso: u.last_sign_in_at ?? null,
    }));
  });
