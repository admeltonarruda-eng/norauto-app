import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checarAbastecimentos, type Achado, type RegAbast } from "./abastecimento-auditoria";
import { compararCupom, pontosDeConferencia, type CupomPosto, type ItemComparacao, type PontoConferencia } from "./alerta-abastecimento";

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
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    const sb = context.supabase;
    const cols = "id,placa,data,litros,valor_total,km,posto_id";
    const { data: sel, error } = await sb.from("frota_abastecimentos").select(cols).in("id", data.ids);
    if (error) throw new Error(error.message);
    const norm = (x: Record<string, unknown>): RegAbast => ({ id: String(x.id), placa: (x.placa as string) ?? null, data: String(x.data), litros: Number(x.litros), valor_total: Number(x.valor_total), km: x.km == null ? null : Number(x.km), posto_id: (x.posto_id as string) ?? null });
    const selec = (sel ?? []).map(norm);
    const placas = [...new Set(selec.map((s) => s.placa).filter(Boolean))] as string[];
    const min = selec.reduce((a, s) => (s.data < a ? s.data : a), selec[0]?.data ?? "2000-01-01");
    const desde = new Date(new Date(min + "T12:00").getTime() - 180 * 864e5).toISOString().slice(0, 10);
    const historico: RegAbast[] = [];
    for (let from = 0; placas.length && from < 10000; from += 1000) {
      const { data: h, error: hErr } = await sb.from("frota_abastecimentos").select(cols).in("placa", placas).gte("data", desde)
        .order("data", { ascending: false }).order("id").range(from, from + 999);
      if (hErr) throw new Error(`Não foi possível ler o histórico para comparação: ${hErr.message}`);
      historico.push(...(h ?? []).map(norm));
      if (!h || h.length < 1000) break;
    }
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
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    const sb = context.supabase;
    const cols = "id,placa,data,litros,valor_total,km,posto_id,posto,motorista,origem,combustivel";
    const { data: reg, error } = await sb.from("frota_abastecimentos").select(cols).eq("id", data.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!reg) throw new Error("Lançamento não encontrado ou sem acesso.");
    const desde = new Date(new Date(reg.data + "T12:00").getTime() - 180 * 864e5).toISOString().slice(0, 10);
    // Histórico completo dos 180 dias, em páginas de 1.000 (mesmo teto de 10.000 da análise em lote).
    const hist: NonNullable<typeof reg>[] = [];
    if (reg.placa) {
      for (let from = 0; from < 10000; from += 1000) {
        const { data: pag, error: eh } = await sb.from("frota_abastecimentos").select(cols).eq("placa", reg.placa).gte("data", desde)
          .neq("id", data.id).order("data").order("id").range(from, from + 999);
        if (eh) throw new Error(`Não foi possível ler o histórico do veículo: ${eh.message}`);
        hist.push(...(pag ?? []));
        if (!pag || pag.length < 1000) break;
      }
    }
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: "Você ajuda um analista de frota a entender um alerta de abastecimento. Em português e só com os dados fornecidos (nunca invente números): 'explicacao' = por que o lançamento é suspeito, em até 4 frases; 'dados' = 3 a 6 fatos concretos que sustentam a suspeita, citando datas, litros, valores, preço por litro, km e comparação com o histórico (mediana, anterior/posterior); 'verificacao' = 3 a 5 passos práticos para confirmar ou descartar (ex.: conferir cupom/NF do posto, hodômetro, motorista, capacidade do tanque, extrato do cartão). Se os dados não sustentarem bem o alerta, diga isso.",
        input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify({ alerta: { tipo: data.tipo, motivo: data.motivo }, lancamento: reg, historico_veiculo_180_dias: hist }) }] }],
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

export const CUPOM_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["data", "hora", "placa", "litros", "preco_litro", "valor_total", "km", "combustivel", "posto", "cnpj_posto", "numero_cupom", "chave_acesso", "forma_pagamento", "endereco", "bomba", "frentista", "itens", "legivel", "observacoes"],
  properties: {
    data: { type: ["string", "null"] }, hora: { type: ["string", "null"] }, placa: { type: ["string", "null"] },
    litros: { type: ["number", "null"] }, preco_litro: { type: ["number", "null"] }, valor_total: { type: ["number", "null"] },
    km: { type: ["number", "null"] }, combustivel: { type: ["string", "null"] }, posto: { type: ["string", "null"] },
    cnpj_posto: { type: ["string", "null"] }, numero_cupom: { type: ["string", "null"] },
    chave_acesso: { type: ["string", "null"] }, forma_pagamento: { type: ["string", "null"] }, endereco: { type: ["string", "null"] },
    bomba: { type: ["string", "null"] }, frentista: { type: ["string", "null"] },
    itens: { type: "array", items: { type: "object", additionalProperties: false, required: ["produto", "litros", "valor"],
      properties: { produto: { type: ["string", "null"] }, litros: { type: ["number", "null"] }, valor: { type: ["number", "null"] } } } },
    legivel: { type: "boolean" }, observacoes: { type: "array", items: { type: "string" } },
  },
};
const DIVERG_SCHEMA = {
  type: "object", additionalProperties: false, required: ["resumo", "itens"],
  properties: {
    resumo: { type: "string" },
    itens: { type: "array", items: { type: "object", additionalProperties: false, required: ["campo", "explicacao", "causas", "como_conferir"],
      properties: { campo: { type: "string" }, explicacao: { type: "string" }, causas: { type: "array", items: { type: "string" } }, como_conferir: { type: "string" } } } },
  },
};
export type ItemDivergencia = PontoConferencia & { explicacao: string; causas: string[]; como_conferir: string };
export type AnaliseCupom = { resumo: string; itens: ItemDivergencia[] };
export type ConferenciaCupom = {
  arquivo: string; cupom: CupomPosto; comparacao: ItemComparacao[]; divergencias: number; legivel: boolean; observacoes: string[]; conferido_em: string;
  /** Dados que precisam de conferência (regra) com a explicação da IA; null se a IA falhou. */
  analise?: AnaliseCupom | null; analiseErro?: string | null; salvo?: boolean;
};

/** Lê o cupom/comprovante do posto (foto ou PDF), compara com o lançamento, pede à IA a explicação das divergências e dos dados a conferir.
 *  Com alertaId grava a conferência no alerta (com histórico); só com abastecimentoId apenas consulta. Nunca altera o lançamento. */
export const conferirCupomAbastecimento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    alertaId: z.string().uuid().optional(),
    abastecimentoId: z.string().uuid().optional(),
    fileName: z.string().min(1).max(255),
    text: z.string().max(100_000).nullable(),
    images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
  }).refine((v) => !!v.alertaId || !!v.abastecimentoId, "Informe o alerta ou o abastecimento.").parse(i))
  .handler(async ({ data, context }): Promise<ConferenciaCupom> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    const sb = context.supabase;
    if (!data.text?.trim() && !data.images.length) throw new Error("O arquivo não tem conteúdo legível.");
    let abastId = data.abastecimentoId ?? null;
    let alerta: { tipo: string; motivo: string } | null = null;
    if (data.alertaId) {
      const { data: al, error } = await sb.from("abastecimento_alertas").select("id,abastecimento_id,tipo,motivo").eq("id", data.alertaId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!al) throw new Error("Alerta não encontrado ou sem acesso.");
      abastId = al.abastecimento_id; alerta = { tipo: al.tipo, motivo: al.motivo };
    }
    const { data: reg } = await sb.from("frota_abastecimentos").select("id,data,placa,litros,valor_total,km,combustivel,posto,posto_id,motorista").eq("id", abastId!).maybeSingle();
    if (!reg) throw new Error("Lançamento não encontrado ou sem acesso.");
    let posto = reg.posto;
    if (!posto && reg.posto_id) posto = (await sb.from("frota_postos").select("nome").eq("id", reg.posto_id).maybeSingle()).data?.nome ?? null;

    const { generateResponse } = await import("@lovable.dev/ai-gateway");
    const textoSaida = (r: { output?: unknown[] | null }) => ((r.output ?? []) as { type: string; content?: { type: string; text?: string }[] }[])
      .flatMap((i) => (i.type === "message" ? i.content ?? [] : [])).map((c) => (c.type === "output_text" ? c.text ?? "" : "")).join("");

    let lido: CupomPosto & { legivel: boolean; observacoes: string[] };
    try {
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
      const out = textoSaida(response);
      if (!out) throw new Error("empty");
      lido = JSON.parse(out);
    } catch (e) {
      console.error("conferirCupomAbastecimento", e);
      throw new Error("Não foi possível ler o cupom agora. Tente uma foto mais nítida ou mais tarde.");
    }
    const { legivel, observacoes, ...cupom } = lido;
    const comparacao = compararCupom(cupom, { data: reg.data, placa: reg.placa, litros: Number(reg.litros), valor_total: Number(reg.valor_total), km: reg.km, combustivel: reg.combustivel, posto });
    if (posto || cupom.posto) comparacao.push({ campo: "Posto", cupom: cupom.posto ?? "—", lancamento: posto ?? "—", status: "sem_dado", detalhe: "conferir visualmente" });
    const pontos = pontosDeConferencia(comparacao, legivel);

    // Explicação das divergências: a lista de campos é a regra; a IA só explica cada um e diz como conferir.
    let analise: AnaliseCupom | null = null;
    let analiseErro: string | null = null;
    if (pontos.length || observacoes.length) {
      const vizinhos = reg.placa
        ? (await sb.from("frota_abastecimentos").select("data,litros,valor_total,km,posto").eq("placa", reg.placa).neq("id", reg.id)
            .gte("data", new Date(new Date(reg.data + "T12:00").getTime() - 60 * 864e5).toISOString().slice(0, 10))
            .lte("data", new Date(new Date(reg.data + "T12:00").getTime() + 30 * 864e5).toISOString().slice(0, 10)).order("data").limit(20)).data ?? []
        : [];
      try {
        const response = await generateResponse({
          model: MODEL,
          instructions: "Você ajuda um analista de frota a conferir um cupom de posto contra o lançamento de abastecimento. Em português, só com os dados fornecidos (nunca invente números). Para CADA campo em 'pontos_de_conferencia', na mesma ordem e com o mesmo nome de campo: 'explicacao' = o que diverge ou falta, citando os valores do cupom e do lançamento, em 1 a 2 frases; 'causas' = 1 a 3 causas prováveis (ex.: erro de digitação, cupom de outro veículo, abastecimento parcial lançado como total, hodômetro anotado errado, preço de outra bomba, cupom duplicado); 'como_conferir' = o passo prático para confirmar (ex.: conferir NFC-e na SEFAZ pelo número do cupom, foto do hodômetro, extrato do cartão frota, falar com o motorista, encerrante da bomba). Use os abastecimentos próximos do mesmo veículo para avaliar o km e os litros. 'resumo' = em até 3 frases, se o cupom sustenta ou não o lançamento e o que é mais urgente conferir. Considere também as observações de leitura (rasura, ilegível).",
          input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify({ lancamento: { ...reg, posto }, cupom, legivel, observacoes_de_leitura: observacoes, comparacao, pontos_de_conferencia: pontos, alerta, abastecimentos_proximos_do_veiculo: vizinhos }) }] }],
          reasoning: { effort: "low" },
          text: { format: { type: "json_schema", name: "divergencias_cupom", strict: true, schema: DIVERG_SCHEMA as unknown as Record<string, unknown> } },
        });
        const out = textoSaida(response);
        if (!out) throw new Error("empty");
        const r = JSON.parse(out) as { resumo: string; itens: { campo: string; explicacao: string; causas: string[]; como_conferir: string }[] };
        const porCampo = new Map(r.itens.map((x) => [x.campo, x]));
        analise = {
          resumo: r.resumo,
          itens: pontos.map((p) => { const x = porCampo.get(p.campo); return { ...p, explicacao: x?.explicacao ?? p.motivo, causas: x?.causas ?? [], como_conferir: x?.como_conferir ?? "" }; }),
        };
      } catch (e) {
        console.error("explicar divergencias cupom", e);
        analiseErro = "A IA não conseguiu explicar as divergências agora; a comparação abaixo continua válida.";
        analise = { resumo: "", itens: pontos.map((p) => ({ ...p, explicacao: p.motivo, causas: [], como_conferir: "" })) };
      }
    } else {
      analise = { resumo: "O cupom confere com o lançamento em todos os campos lidos.", itens: [] };
    }

    const conf: ConferenciaCupom = { arquivo: data.fileName, cupom, comparacao, divergencias: comparacao.filter((c) => c.status === "divergente").length, legivel, observacoes, conferido_em: new Date().toISOString(), analise, analiseErro, salvo: false };
    if (data.alertaId) {
      conf.salvo = true;
      const { error: e3 } = await sb.rpc("alerta_abastecimento_cupom", { _alerta: data.alertaId, _conferencia: conf as unknown as Json });
      if (e3) throw new Error(e3.message);
    }
    return conf;
  });
