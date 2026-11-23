// Portal do colaborador: leitura somente dos dados da própria pessoa (EPI, ASO, escala, ponto).
// O vínculo login ↔ cadastro é lido com a sessão do usuário (RLS); só depois o servidor busca os dados dele.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const meuPortal = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const l = await context.supabase.from("rh_ponto_vinculos").select("colaborador_id").eq("usuario_id", context.userId).maybeSingle();
  if (l.error) throw new Error("Não foi possível ler o vínculo.");
  if (!l.data) return { vinculado: false as const };
  const id = l.data.colaborador_id;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const hoje = new Date().toISOString().slice(0, 10);
  const [c, ent, ass, aso, esc, imp] = await Promise.all([
    db.from("sgg_colaboradores").select("nome,funcao,matricula").eq("id", id).maybeSingle(),
    db.from("epi_entregas").select("id,item_nome,categoria,ca_numero,quantidade,tamanho,entregue_em,troca_prevista,origem").eq("colaborador_id", id).is("devolvido_em", null).is("anulada_em", null).order("entregue_em", { ascending: false }).limit(200),
    db.from("epi_assinaturas").select("entregas,token,expira_em,assinado_em,revogado_em").eq("colaborador_id", id).limit(200),
    db.from("sgg_documentos").select("tipo,emissao,validade,resultado,aso_tipo,restricoes,created_at").eq("colaborador_id", id).eq("tipo", "aso").limit(50),
    db.from("escalas").select("id,padrao,data_base,folgas_semana,horarios,convencao_coletiva,inicio,fim,ativo,rota,placa,veiculo,funcao,modelo_nome").eq("colaborador_id", id).eq("ativo", true).limit(10),
    db.from("rh_ponto_importacoes").select("id,inicio,fim,dias,criado_em").eq("colaborador_id", id).order("criado_em", { ascending: false }).limit(1),
  ]);
  const escalas = esc.data ?? [];
  const ate = new Date(Date.now() + 8 * 864e5).toISOString().slice(0, 10);
  const aj = escalas.length ? await db.from("escala_ajustes").select("escala_id,data,tipo,observacao,horarios").in("escala_id", escalas.map((e) => e.id)).gte("data", hoje).lte("data", ate) : { data: [] };
  const agora = new Date().toISOString();
  const pendLinks = (ass.data ?? []).filter((a) => !a.assinado_em && !a.revogado_em && a.expira_em > agora).map((a) => ({ token: a.token, entregas: a.entregas.length }));
  const assinadas = new Set((ass.data ?? []).filter((a) => a.assinado_em && !a.revogado_em).flatMap((a) => a.entregas));
  return {
    vinculado: true as const,
    nome: c.data?.nome ?? "", funcao: c.data?.funcao ?? null,
    epi: (ent.data ?? []).map((e) => ({ ...e, assinada: e.origem === "ficha_papel" || assinadas.has(e.id) })),
    linksEpi: pendLinks,
    aso: aso.data ?? [],
    escalas: escalas as unknown as Array<{ id: string; padrao: string; data_base: string; folgas_semana: number[]; horarios: { inicio: string; fim: string }[]; convencao_coletiva: boolean; inicio: string | null; fim: string | null; rota: string | null; placa: string | null; veiculo: string | null; funcao: string | null; modelo_nome: string | null }>,
    ajustes: (aj.data ?? []) as unknown as Array<{ escala_id: string; data: string; tipo: string; observacao: string | null; horarios: { inicio: string; fim: string }[] | null }>,
    ponto: imp.data?.[0] ? { inicio: imp.data[0].inicio as string, fim: imp.data[0].fim as string, dias: (imp.data[0].dias ?? []) as unknown as Array<{ data: string; batidas: string[]; previsto: { inicio: string; fim: string }[]; status: string | null; achados: string[] }> } : null,
  };
});
