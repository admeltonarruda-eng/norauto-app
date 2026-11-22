// Assinatura da política de consequências da telemetria pelo link enviado ao motorista (WhatsApp).
// Endpoints públicos: o token aleatório de 64 caracteres, com prazo, é a autorização; só o link informado é lido.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);

function situacao(l: { assinado_em: string | null; revogado_em: string | null; expira_em: string }) {
  if (l.assinado_em) return "assinado" as const;
  if (l.revogado_em) return "cancelado" as const;
  if (new Date(l.expira_em).getTime() < Date.now()) return "expirado" as const;
  return "pendente" as const;
}

export const dadosPoliticaLink = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ token: TOKEN }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: l } = await db.from("telemetria_politica_links")
      .select("motorista_nome,versao,expira_em,revogado_em,assinado_em,assinado_nome").eq("token", data.token).maybeSingle();
    if (!l || l.revogado_em) return { encontrado: false as const };
    return { encontrado: true as const, situacao: situacao(l), nome: l.motorista_nome, versao: l.versao, expira_em: l.expira_em, assinado_em: l.assinado_em, assinado_nome: l.assinado_nome };
  });

export const assinarPoliticaLink = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({
    token: TOKEN,
    nome: z.string().trim().min(5).max(200),
    cpf: z.string().transform((s) => s.replace(/\D/g, "")).refine((s) => s.length === 11, "CPF inválido"),
    declaracao: z.literal(true),
  }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: l } = await db.from("telemetria_politica_links").select("id,expira_em,revogado_em,assinado_em").eq("token", data.token).maybeSingle();
    if (!l) throw new Error("Link não encontrado.");
    const s = situacao(l);
    if (s !== "pendente") throw new Error(s === "assinado" ? "Esta política já foi assinada." : s === "expirado" ? "Este link venceu. Peça um novo." : "Este link foi cancelado.");
    const h = getRequest()?.headers;
    const ip = h?.get("cf-connecting-ip") ?? h?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const agora = new Date().toISOString();
    const { error } = await db.from("telemetria_politica_links")
      .update({ assinado_em: agora, assinado_nome: data.nome, assinado_cpf: data.cpf, assinado_ip: ip })
      .eq("id", l.id).is("assinado_em", null);
    if (error) throw new Error("Não foi possível registrar a assinatura.");
    return { assinado_em: agora };
  });
