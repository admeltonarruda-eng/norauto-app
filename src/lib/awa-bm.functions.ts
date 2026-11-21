// Lança na medição do mês o valor dos BMs Alcoa (modelo AWA): mesmas travas do BMM Norauto — perfil fiscal/gestor/admin,
// medição ainda editável e sem itens/rateio/corridas, conferências refeitas no servidor; críticas bloqueiam.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const EDITAVEIS = ["rascunho", "enviado_fornecedor", "em_validacao_fiscal"];
const num = z.number().finite().nullable();
const doc = z.object({
  tipo: z.enum(["bm", "release", "fatura", "nf", "declaracao"]), oc: z.string().max(20).nullable(), release: z.string().max(30).nullable(),
  numero: z.string().max(40).nullable(), sufixo: z.enum(["A", "B"]).nullable(), periodoInicio: z.string().max(10).nullable(), periodoFim: z.string().max(10).nullable(),
  data: z.string().max(10).nullable(), valor: num, valorOc: num.optional(), anterior: num.optional(), atual: num.optional(), saldo: num.optional(),
});

export const aplicarAwaNaMedicao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ measurementId: z.string().uuid(), arquivos: z.array(z.string().max(255)).max(30), docs: z.array(doc).min(1).max(30) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { deduzirSufixosAwa, conferirBmAwa, conferirMesAwa, competenciaAwa, valorMesAwa } = await import("@/lib/awa-bm");
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const rs = new Set((roles ?? []).map((r) => r.role as string));
    if (!["admin", "gestor", "fiscal"].some((r) => rs.has(r))) throw new Error("Seu perfil não pode lançar valores na medição.");
    const { data: med } = await supabase.from("measurements").select("id,contract_id,status,competencia,valor_glosa,valor_glosa_sla").eq("id", data.measurementId).maybeSingle();
    if (!med) throw new Error("Medição não encontrada.");
    if (!EDITAVEIS.includes(med.status)) throw new Error(`A medição ${med.competencia} já passou da validação do fiscal. Reabra-a pelo fluxo de aprovação para alterar o valor.`);
    const [items, allocs, rides] = await Promise.all([
      supabase.from("measurement_items").select("id", { count: "exact", head: true }).eq("measurement_id", med.id),
      supabase.from("allocations").select("id", { count: "exact", head: true }).eq("measurement_id", med.id),
      supabase.from("ride_records").select("id", { count: "exact", head: true }).eq("measurement_id", med.id),
    ]);
    if ((items.count ?? 0) + (allocs.count ?? 0) + (rides.count ?? 0) > 0) throw new Error("Esta medição já tem itens, rateio ou corridas lançados; o valor vem desses lançamentos.");
    const { data: contrato } = await supabase.from("contracts").select("numero_contrato").eq("id", med.contract_id).maybeSingle();
    const todos = deduzirSufixosAwa(data.docs as never) as typeof data.docs;
    const bms = todos.filter((d) => d.tipo === "bm");
    if (!bms.length) throw new Error("Nenhum boletim AWA para lançar.");
    for (const b of bms) if (competenciaAwa(b)?.toUpperCase() !== (med.competencia ?? "").toUpperCase()) throw new Error(`${b.numero} é de ${competenciaAwa(b)}, não de ${med.competencia}.`);
    const sufixos = bms.map((b) => b.sufixo);
    if (new Set(sufixos).size !== sufixos.length) throw new Error("Há dois boletins com a mesma letra (A/B) no mesmo mês.");
    const achados = [...bms.flatMap((b) => conferirBmAwa(b as never, contrato?.numero_contrato).map((a) => ({ ...a, mensagem: `${b.numero}: ${a.mensagem}` }))), ...conferirMesAwa(todos as never)];
    const criticas = achados.filter((a) => a.severidade === "critica");
    if (criticas.length) throw new Error(criticas.map((c) => c.mensagem).join(" "));
    const valor = valorMesAwa(data.docs as never);
    if (!(valor > 0)) throw new Error("Os boletins não têm valor a lançar.");
    const { error: rErr } = await supabase.from("bm_ai_reviews").insert({
      contract_id: med.contract_id, measurement_id: med.id, file_name: data.arquivos.join(", ").slice(0, 250), competencia: med.competencia,
      status: achados.some((a) => a.severidade === "alerta") ? "pendente" : "resolvido",
      summary: `BM AWA ${bms.map((b) => b.numero).join(" + ")} lançado: total R$ ${valor.toFixed(2)}.`,
      extracted: data.docs as never,
      issues: achados.map((a, i) => ({ id: `awa${i + 1}`, origem: "regra", severidade: a.severidade, categoria: "valor", titulo: a.mensagem.slice(0, 90), detalhe: a.mensagem, esperado: null, encontrado: null, acao: null, responsavel: "fiscal", resolvido: a.severidade === "info" })) as never,
      ai_model: null, created_by: userId,
    });
    if (rErr) throw new Error(rErr.message);
    const glosa = Number(med.valor_glosa) || 0, sla = Number(med.valor_glosa_sla) || 0;
    const { error } = await supabase.from("measurements").update({ valor_bruto: valor, valor_liquido: Math.round((valor - glosa - sla) * 100) / 100, origem: "importado",
      origem_detalhe: `BM AWA ${bms.map((b) => b.numero).join(" + ")} importado em lote` }).eq("id", med.id);
    if (error) throw new Error(error.message);
    return { valor, alertas: achados.length };
  });
