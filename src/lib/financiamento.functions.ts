import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  CAMPO_LABEL, CAMPOS_INTEIROS, CAMPOS_MOEDA, CAMPOS_PERCENTUAIS, camposVazios,
  type Campo, type CamposContrato, type Confianca, type LeituraDocumento,
} from "./financiamento-leitura";

const MODEL = "openai/gpt-6-astra" as const;

const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(16),
  tipo: z.enum(["contrato", "extrato", "auto"]),
  dicas: z.array(z.string().max(300)).max(20).default([]),
});

const conf = { type: "string", enum: ["alta", "media", "baixa"] } as const;
const campo = (t: "number" | "string") => ({
  type: "object", additionalProperties: false, required: ["valor", "trecho", "confianca"],
  properties: { valor: { type: [t, "null"] }, trecho: { type: ["string", "null"] }, confianca: conf },
});
const NUM = new Set<string>([...CAMPOS_MOEDA, ...CAMPOS_PERCENTUAIS, ...CAMPOS_INTEIROS]);
const CHAVES = Object.keys(CAMPO_LABEL) as (keyof CamposContrato)[];
const str = { type: ["string", "null"] } as const;
const num = { type: ["number", "null"] } as const;
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["tipo", "campos", "parcelas", "ativos", "garantias", "tarifas_extrato", "periodo_ref", "avisos"],
  properties: {
    tipo: { type: "string", enum: ["contrato", "extrato"] },
    campos: { type: "object", additionalProperties: false, required: CHAVES, properties: Object.fromEntries(CHAVES.map((k) => [k, campo(NUM.has(k) ? "number" : "string")])) },
    parcelas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["numero", "vencimento", "principal", "juros_agente", "juros_repasse", "juros", "total", "status", "data_pagamento", "valor_liquidado", "multiplas_amortizacoes"],
        properties: {
          numero: { type: "integer" }, vencimento: { type: "string" }, principal: num, juros_agente: num, juros_repasse: num, juros: num, total: num,
          status: { type: "string", enum: ["a_vencer", "paga", "vencida", "parcial", "renegociada"] }, data_pagamento: str, valor_liquidado: num, multiplas_amortizacoes: { type: "boolean" },
        },
      },
    },
    ativos: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["tipo", "descricao", "marca", "modelo", "ano_fabricacao", "ano_modelo", "chassi", "placa", "renavam", "nota_fiscal", "valor_unitario", "quantidade", "carroceria"],
        properties: {
          tipo: { type: ["string", "null"], enum: ["leve", "van", "onibus", null] }, descricao: str, marca: str, modelo: str, ano_fabricacao: str, ano_modelo: str, chassi: str, placa: str,
          renavam: str, nota_fiscal: str, valor_unitario: num, quantidade: { type: ["integer", "null"] }, carroceria: str,
        },
      },
    },
    garantias: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["tipo", "descricao", "nome", "documento"], properties: { tipo: { type: "string", enum: ["alienacao_fiduciaria", "aval", "coobrigado", "outra"] }, descricao: str, nome: str, documento: str } },
    },
    tarifas_extrato: num,
    periodo_ref: str,
    avisos: { type: "array", items: { type: "string" } },
  },
};

const INSTRUCOES = `Você lê contratos (CCB, cédulas, propostas) e extratos/fluxos de parcelas de financiamentos de veículos (leves, vans, ônibus) de bancos brasileiros (Itaú, Bradesco, Santander, BV, CNH/Iveco Capital, BNDES/FINAME).
Para cada campo devolva: valor, o trecho EXATO do documento de onde tirou (copie a frase/linha, até 200 caracteres) e a confiança (alta = valor escrito claramente; media = deduzido ou OCR duvidoso; baixa = incerto).
Regras:
- Datas no formato AAAA-MM-DD. Valores em reais como número (1.380.000,00 → 1380000). Percentuais como número em % (14,39% a.a. → 14.39); taxas sempre ANUAIS (se só houver a mensal, converta: (1+m)^12−1).
- Em BNDES/FINAME: "Remuneração do BNDES"/custo financeiro → taxa_repasse_aa; "Remuneração Banco"/spread do agente → taxa_agente_aa; "Taxa de Juros por Subcrédito"/taxa total → taxa_total_aa. Sem repasse: taxa contratada → taxa_agente_aa e taxa_repasse_aa = null.
- numero = nº da operação/contrato no banco. Se o documento só trouxer o "Nº Contrato BNDES" (ou outro nº de repasse), use-o e avise em avisos que pode diferir do nº da operação no extrato.
- programa = "BNDES/FINAME" (ou outro repasse) quando houver; linha = linha/programa do item (ex.: "VEIC, PO2020-01/ Média Empresa I").
- indexador só para operações pós-fixadas (TJLP, TLP, IPCA, SELIC, CDI, dólar); taxa fixa/prefixada (ex.: TFC) → indexador null e o texto vai em custo_financeiro.
- credor = banco que concede o crédito. cnpj_emitente = CNPJ do cliente/tomador (não do banco).
- sistema: "SAC" quando o principal é constante; "PRICE" quando a prestação é constante.
- primeiro_encargo = 1º vencimento só de juros na carência; primeira_amortizacao = 1º vencimento com principal.
- ativos: um item por modelo de bem com a quantidade; chassi/placa/NF só quando escritos no documento (nunca invente). tipo: onibus (ônibus, micro, carroceria), van ou leve.
- garantias: alienação fiduciária dos bens, avalistas e coobrigados com nome e CPF/CNPJ.
- parcelas: só se o documento traz a tabela (extrato/fluxo). Uma linha por parcela, sem repetir cabeçalhos; status paga/a_vencer/vencida; juros_repasse = juros BNDES quando houver.
- periodo_ref = data de geração/posição do extrato (ou emissão do contrato). saldo_banco/saldo_banco_em = saldo devedor informado e a data dele.
- Use null quando não existir. Nunca invente números.`;

/** Leitura assistida (IA) de contrato ou extrato de financiamento. Não grava nada: o usuário revisa campo a campo. */
export const lerDocumentoFinanciamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<LeituraDocumento> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "financiamento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const dicas = data.dicas.length ? `\nAprendido em importações anteriores deste banco:\n- ${data.dicas.join("\n- ")}` : "";
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `Tipo esperado: ${data.tipo}. Arquivo "${data.fileName}".${dicas}\n\n${data.text?.slice(0, 160_000) ?? "(documento escaneado — ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    let out = "";
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: INSTRUCOES,
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "financiamento", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
    } catch (e) {
      console.error("lerDocumentoFinanciamento", e);
      throw new Error("Não foi possível ler o documento agora. Tente de novo em instantes ou envie o PDF original.");
    }
    type Bruto = Omit<LeituraDocumento, "campos" | "leitor" | "ativos"> & { campos: Record<string, Campo<unknown>>; ativos: (LeituraDocumento["ativos"][number] & { quantidade: number | null })[] };
    const b = JSON.parse(out) as Bruto;
    const campos = camposVazios();
    for (const k of CHAVES) {
      const c = b.campos[k];
      if (!c) continue;
      let valor = c.valor as unknown;
      if (CAMPOS_PERCENTUAIS.includes(k) && typeof valor === "number") valor = valor / 100;
      if (CAMPOS_INTEIROS.includes(k) && typeof valor === "number") valor = Math.round(valor);
      (campos[k] as Campo<unknown>) = { valor: valor ?? null, trecho: c.trecho, confianca: (valor == null ? "baixa" : c.confianca) as Confianca };
    }
    // Cada unidade financiada vira uma linha (recebe sua própria placa, chassi e NF).
    const ativos = b.ativos.flatMap(({ quantidade, ...a }) => Array.from({ length: Math.min(50, Math.max(1, quantidade ?? 1)) }, () => ({ ...a })));
    return {
      tipo: b.tipo, leitor: "ia", campos, ativos, garantias: b.garantias, tarifas_extrato: b.tarifas_extrato, periodo_ref: b.periodo_ref, avisos: b.avisos,
      parcelas: b.parcelas.map((p) => ({ ...p, principal: p.principal ?? 0, juros_agente: p.juros_agente ?? 0, juros_repasse: p.juros_repasse ?? 0, juros: p.juros ?? 0, total: p.total ?? 0, trecho: "" })),
    };
  });

const ResumoInput = z.object({ dados: z.string().min(2).max(40_000) });
/** Resumo executivo da carteira em linguagem natural, a partir dos números já calculados na tela. Não altera dados. */
export const resumoExecutivoFinanciamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ResumoInput.parse(input))
  .handler(async ({ data, context }): Promise<{ texto: string }> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "financiamento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Você é o analista financeiro da frota. Escreva em português do Brasil um resumo executivo curto (até 12 linhas, em tópicos) da carteira de financiamentos: posição da dívida, concentração por banco, custo médio, movimentações recentes, divergências abertas, próximos vencimentos relevantes e uma recomendação objetiva. Use apenas os números recebidos; não invente; valores em R$ no formato brasileiro.",
        input: [{ role: "user", content: [{ type: "input_text", text: data.dados }] }],
        reasoning: { effort: "low" },
      });
      const texto = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("").trim();
      if (!texto) throw new Error("empty");
      return { texto };
    } catch (e) {
      console.error("resumoExecutivoFinanciamento", e);
      throw new Error("Não foi possível gerar o resumo agora. Tente de novo em instantes.");
    }
  });
