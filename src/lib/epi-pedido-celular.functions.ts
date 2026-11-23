// Pedido de EPI pelo celular: público; token da filial (64 hex) + CPF do colaborador ativo da filial autorizam.
// O pedido entra pendente (origem "celular") e segue a mesma aprovação de sempre.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { cpfIgual } from "@/lib/sst-cipa-dds";
import { validarPedido } from "@/lib/epi-solicitacao";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);
const MOTIVO = z.enum(["primeira", "troca_prazo", "desgaste", "dano", "perda", "tamanho", "outro"]);

async function filialDoToken(token: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: l } = await db.from("epi_pedido_links").select("filial_id,ativo").eq("token", token).maybeSingle();
  return { db, filial: l?.ativo ? l.filial_id : null };
}

export const dadosPedidoCelular = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ token: TOKEN }).parse(i))
  .handler(async ({ data }) => {
    const { db, filial } = await filialDoToken(data.token);
    if (!filial) return { encontrado: false as const };
    const [{ data: f }, { data: itens }] = await Promise.all([
      db.from("filiais").select("nome").eq("id", filial).maybeSingle(),
      db.from("epi_itens").select("id,nome,categoria,ca_numero").eq("ativo", true).order("nome").limit(500),
    ]);
    return { encontrado: true as const, filial: f?.nome ?? "", itens: (itens ?? []).map((i) => ({ id: i.id, nome: i.nome, categoria: i.categoria as string, ca: i.ca_numero as string | null })) };
  });

export const enviarPedidoCelular = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({
    token: TOKEN, cpf: z.string().min(11).max(14), motivo: MOTIVO, justificativa: z.string().max(1000),
    itens: z.array(z.object({ item_id: z.string().uuid(), quantidade: z.number().int().min(1).max(50), tamanho: z.string().max(20) })).min(1).max(30),
  }).parse(i))
  .handler(async ({ data }) => {
    const { db, filial } = await filialDoToken(data.token);
    if (!filial) return { ok: false as const, erro: "Link inválido ou desativado." };
    const { data: cs } = await db.from("sgg_colaboradores").select("id,nome,cpf").eq("filial_id", filial).eq("ativo", true).not("cpf", "is", null);
    const c = (cs ?? []).find((x) => cpfIgual(x.cpf, data.cpf.replace(/\D/g, "")));
    if (!c) return { ok: false as const, erro: "CPF não encontrado nesta filial. Procure o seu gestor." };
    const erros = validarPedido({ colaborador_id: c.id, motivo: data.motivo, justificativa: data.justificativa, itens: data.itens });
    if (erros.length) return { ok: false as const, erro: erros[0]! };
    const { data: validos } = await db.from("epi_itens").select("id").eq("ativo", true).in("id", data.itens.map((i) => i.item_id));
    if ((validos ?? []).length !== new Set(data.itens.map((i) => i.item_id)).size) return { ok: false as const, erro: "Algum equipamento não está mais disponível." };
    const { data: pend } = await db.from("epi_solicitacoes").select("id").eq("colaborador_id", c.id).eq("status", "pendente").limit(3);
    if ((pend ?? []).length >= 3) return { ok: false as const, erro: "Você já tem pedidos aguardando aprovação." };
    const { error } = await db.from("epi_solicitacoes").insert({ colaborador_id: c.id, motivo: data.motivo, justificativa: data.justificativa.trim(), itens: data.itens, origem: "celular" });
    if (error) return { ok: false as const, erro: "Não foi possível enviar agora. Tente de novo." };
    return { ok: true as const, nome: String(c.nome).split(" ")[0] };
  });
