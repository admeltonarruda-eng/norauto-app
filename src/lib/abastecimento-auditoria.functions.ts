import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checarAbastecimentos, type Achado, type RegAbast } from "./abastecimento-auditoria";
import { compararCupom, type CupomPosto, type ItemComparacao } from "./alerta-abastecimento";

const MODEL = "openai/gpt-6-astra" as const;
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["achados", "resumo"],
  properties: {
    resumo: { type: "string" },
    achados: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "tipo", "severidade", "motivo"],
      properties: { id: { type: "string" }, tipo: { type: "string", enum: ["duplicidade", "valor", "litros", "km", "preco"] }, severidade: { type: "string", enum: ["alta", "media"] }, motivo: { type: "string" } } } },
  },
};

export type ResultadoAuditoria = { regras: Achado[]; ia: Achado[]; resumo: string; iaErro: string | null; salvarErro: string | null };

/** Analisa abastecimentos selecionados: regras objetivas + IA contra o histórico de 180 dias. Não altera nada. */
export const analisarAbastecimentos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }): Promise<ResultadoAuditoria> => {
    const sb = context.supabase;
    const cols = "id,placa,data,litros,valor_total,km,posto_id";
    const { data: sel, error } = await sb.from("frota_abastecimentos").select(cols).in("id", data.ids);
    if (error) throw new Error(error.message);
    const norm = (x: Record<string, unknown>): RegAbast => ({ id: String(x.id), placa: (x.placa as string) ?? null, data: String(x.data), litros: Number(x.litros), valor_total: Number(x.valor_total), km: x.km == null ? null : Number(x.km), posto_id: (x.posto_id as string) ?? null });
    const selec = (sel ?? []).map(norm);
    const placas = [...new Set(selec.map((s) => s.placa).filter(Boolean))] as string[];
    const min = selec.reduce((a, s) => (s.data < a ? s.data : a), selec[0]?.data ?? "2000-01-01");
    const desde = new Date(new Date(min + "T12:00").getTime() - 180 * 864e5).toISOString().slice(0, 10);
    const { data: h } = placas.length ? await sb.from("frota_abastecimentos").select(cols).in("placa", placas).gte("data", desde).limit(5000) : { data: [] };
    const historico = (h ?? []).map(norm);
    const regras = checarAbastecimentos(selec, historico.filter((x) => !data.ids.includes(x.id)));
    let ia: Achado[] = [], resumo = "", iaErro: string | null = null;
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: "Você audita abastecimentos de frota. Compare os SELECIONADOS com o HISTÓRICO do mesmo veículo e aponte apenas possíveis duplicidades (mesmo abastecimento lançado duas vezes, inclusive com pequenas diferenças) e valores inconsistentes (litros, preço por litro, km, intervalo entre abastecimentos). Use somente ids dos selecionados. Não repita os achados já encontrados pelas regras. Seja objetivo, em português. Resumo em até 3 frases.",
        input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify({ selecionados: selec, historico: historico.slice(0, 3000), achados_regras: regras }) }] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "auditoria_abastecimento", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      const parsed = JSON.parse(out) as { achados: Achado[]; resumo: string };
      ia = parsed.achados.filter((a) => data.ids.includes(a.id)); resumo = parsed.resumo;
    } catch (e) {
      console.error("analisarAbastecimentos", e);
      iaErro = "A análise por IA não respondeu agora; as checagens automáticas abaixo continuam válidas.";
    }
    // Cada achado vira um alerta acompanhável (um por lançamento × tipo × fonte; reanálise não duplica nem reabre).
    const rows = [...regras.map((a) => ({ ...a, fonte: "regra" })), ...ia.map((a) => ({ ...a, fonte: "ia" }))]
      .map((a) => ({ abastecimento_id: a.id, tipo: a.tipo, severidade: a.severidade, fonte: a.fonte, motivo: a.motivo.slice(0, 2000) }));
    let salvarErro: string | null = null;
    if (rows.length) {
      const { error: e2 } = await sb.from("abastecimento_alertas").upsert(rows, { onConflict: "abastecimento_id,tipo,fonte", ignoreDuplicates: true });
      if (e2) { console.error("salvar alertas", e2); salvarErro = "Os alertas não puderam ser salvos para acompanhamento."; }
    }
    return { regras, ia, resumo, iaErro, salvarErro };
  });

const EXPLICA_SCHEMA = {
  type: "object", additionalProperties: false, required: ["explicacao", "dados", "verificacao"],
  properties: {
    explicacao: { type: "string" },
    dados: { type: "array", items: { type: "string" } },
    verificacao: { type: "array", items: { type: "string" } },
  },
};
export type ExplicacaoAlerta = { explicacao: string; dados: string[]; verificacao: string[] };

/** Explica um alerta de abastecimento com os dados do lançamento e do histórico do veículo e sugere como verificar. Não altera nada. */
export const explicarAlertaAbastecimento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid(),
    tipo: z.enum(["duplicidade", "valor", "litros", "km", "preco"]),
    motivo: z.string().min(1).max(1000),
  }).parse(i))
  .handler(async ({ data, context }): Promise<ExplicacaoAlerta> => {
    const sb = context.supabase;
    const cols = "id,placa,data,litros,valor_total,km,posto_id,posto,motorista,origem,combustivel";
    const { data: reg, error } = await sb.from("frota_abastecimentos").select(cols).eq("id", data.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!reg) throw new Error("Lançamento não encontrado ou sem acesso.");
    const desde = new Date(new Date(reg.data + "T12:00").getTime() - 180 * 864e5).toISOString().slice(0, 10);
    const { data: hist } = reg.placa
      ? await sb.from("frota_abastecimentos").select(cols).eq("placa", reg.placa).gte("data", desde).neq("id", data.id).order("data").limit(500)
      : { data: [] };
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: "Você ajuda um analista de frota a entender um alerta de abastecimento. Em português e só com os dados fornecidos (nunca invente números): 'explicacao' = por que o lançamento é suspeito, em até 4 frases; 'dados' = 3 a 6 fatos concretos que sustentam a suspeita, citando datas, litros, valores, preço por litro, km e comparação com o histórico (mediana, anterior/posterior); 'verificacao' = 3 a 5 passos práticos para confirmar ou descartar (ex.: conferir cupom/NF do posto, hodômetro, motorista, capacidade do tanque, extrato do cartão). Se os dados não sustentarem bem o alerta, diga isso.",
        input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify({ alerta: { tipo: data.tipo, motivo: data.motivo }, lancamento: reg, historico_veiculo_180_dias: hist ?? [] }) }] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "explicacao_alerta", strict: true, schema: EXPLICA_SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as ExplicacaoAlerta;
    } catch (e) {
      console.error("explicarAlertaAbastecimento", e);
      throw new Error("A IA não conseguiu explicar o alerta agora. Tente novamente em instantes.");
    }
  });

const CUPOM_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["data", "hora", "placa", "litros", "preco_litro", "valor_total", "km", "combustivel", "posto", "cnpj_posto", "numero_cupom", "legivel", "observacoes"],
  properties: {
    data: { type: ["string", "null"] }, hora: { type: ["string", "null"] }, placa: { type: ["string", "null"] },
    litros: { type: ["number", "null"] }, preco_litro: { type: ["number", "null"] }, valor_total: { type: ["number", "null"] },
    km: { type: ["number", "null"] }, combustivel: { type: ["string", "null"] }, posto: { type: ["string", "null"] },
    cnpj_posto: { type: ["string", "null"] }, numero_cupom: { type: ["string", "null"] },
    legivel: { type: "boolean" }, observacoes: { type: "array", items: { type: "string" } },
  },
};
export type ConferenciaCupom = { arquivo: string; cupom: CupomPosto; comparacao: ItemComparacao[]; divergencias: number; legivel: boolean; observacoes: string[]; conferido_em: string };

/** Lê o cupom/comprovante do posto (foto ou PDF), compara com o lançamento do alerta e grava a conferência no alerta (com histórico). Não altera o lançamento. */
export const conferirCupomAbastecimento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    alertaId: z.string().uuid(),
    fileName: z.string().min(1).max(255),
    text: z.string().max(100_000).nullable(),
    images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
  }).parse(i))
  .handler(async ({ data, context }): Promise<ConferenciaCupom> => {
    const sb = context.supabase;
    if (!data.text?.trim() && !data.images.length) throw new Error("O arquivo não tem conteúdo legível.");
    const { data: al, error } = await sb.from("abastecimento_alertas").select("id,abastecimento_id").eq("id", data.alertaId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!al) throw new Error("Alerta não encontrado ou sem acesso.");
    const { data: reg } = await sb.from("frota_abastecimentos").select("data,placa,litros,valor_total,km,combustivel,posto,posto_id").eq("id", al.abastecimento_id).maybeSingle();
    if (!reg) throw new Error("Lançamento não encontrado ou sem acesso.");
    let posto = reg.posto;
    if (!posto && reg.posto_id) posto = (await sb.from("frota_postos").select("nome").eq("id", reg.posto_id).maybeSingle()).data?.nome ?? null;

    let lido: CupomPosto & { legivel: boolean; observacoes: string[] };
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: "Extraia fielmente os dados de um cupom fiscal/comprovante de abastecimento de posto de combustível: data (AAAA-MM-DD), hora (HH:MM), placa do veículo, litros, preço por litro, valor total em reais, km/hodômetro, combustível, nome e CNPJ do posto, número do cupom/NFC-e. Use null para o que não aparecer; nunca invente nem complete. 'legivel' = false se o documento estiver ilegível ou não for um cupom de abastecimento. 'observacoes' = sinais de rasura, emenda, valores escritos à mão, data/placa ilegível ou outro ponto de atenção (lista vazia se nada).",
        input: [{ role: "user", content: [
          { type: "input_text", text: `CUPOM DO POSTO — arquivo "${data.fileName}":\n${data.text?.slice(0, 50_000) ?? "(ver imagens)"}` },
          ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
        ] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "cupom_posto", strict: true, schema: CUPOM_SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      lido = JSON.parse(out);
    } catch (e) {
      console.error("conferirCupomAbastecimento", e);
      throw new Error("Não foi possível ler o cupom agora. Tente uma foto mais nítida ou mais tarde.");
    }
    const { legivel, observacoes, ...cupom } = lido;
    const comparacao = compararCupom(cupom, { data: reg.data, placa: reg.placa, litros: Number(reg.litros), valor_total: Number(reg.valor_total), km: reg.km, combustivel: reg.combustivel, posto });
    if (posto || cupom.posto) comparacao.push({ campo: "Posto", cupom: cupom.posto ?? "—", lancamento: posto ?? "—", status: "sem_dado", detalhe: "conferir visualmente" });
    const conf: ConferenciaCupom = { arquivo: data.fileName, cupom, comparacao, divergencias: comparacao.filter((c) => c.status === "divergente").length, legivel, observacoes, conferido_em: new Date().toISOString() };
    const { error: e3 } = await sb.rpc("alerta_abastecimento_cupom", { _alerta: data.alertaId, _conferencia: conf as unknown as Json });
    if (e3) throw new Error(e3.message);
    return conf;
  });
