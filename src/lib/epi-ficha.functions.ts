import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FichaLida } from "./epi-ficha-importada";

const MODEL = "openai/gpt-6-astra" as const;
const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(6),
});
const str = { type: ["string", "null"] } as const;
const LINHA_KEYS = ["data", "item", "ca", "quantidade", "tamanho", "categoria", "motivo", "devolucao", "assinada", "observacao", "responsavel"];
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["nome", "cpf", "matricula", "funcao", "admissao", "empresa", "data_ficha", "linhas"],
  properties: {
    nome: str, cpf: str, matricula: str, funcao: str, admissao: str, empresa: str, data_ficha: str,
    linhas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: LINHA_KEYS,
        properties: {
          data: str, item: { type: "string" }, ca: str, quantidade: { type: ["number", "null"] }, tamanho: str,
          categoria: { type: ["string", "null"], enum: ["epi", "uniforme", null] },
          motivo: str, devolucao: str, assinada: { type: ["boolean", "null"] }, observacao: str, responsavel: str,
        },
      },
    },
  },
};

/** Lê uma ficha antiga de entrega de EPI/uniforme (PDF digitado, escaneado ou foto, inclusive manuscrita). Não grava nada. */
export const lerFichaEpiAntiga = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data }): Promise<FichaLida> => {
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `ARQUIVO "${data.fileName}":\n${data.text?.slice(0, 150_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Você transcreve uma FICHA DE CONTROLE DE ENTREGA DE EPI / UNIFORME antiga (NR-6), preenchida no papel ou digitada, para um sistema novo. " +
          "Cabeçalho: nome do colaborador, CPF, matrícula/registro, função/cargo, admissão (AAAA-MM-DD), empresa e data da ficha (AAAA-MM-DD) — null se não houver. " +
          "linhas: UMA por linha preenchida da tabela de entregas, na ordem do documento, inclusive as manuscritas. Ignore linhas em branco, cabeçalhos, termo de responsabilidade e totais. " +
          "data: data da entrega AAAA-MM-DD escrita na linha (datas brasileiras são DD/MM/AAAA; ano com 2 dígitos = 20xx), ou null se a coluna estiver em branco. data_ficha: data por extenso junto da assinatura (ex.: 'Belém (PA), 10 de Setembro de 2026'). item: descrição do EPI/uniforme como escrita. " +
          "ca: número do Certificado de Aprovação só com os dígitos, ou null. quantidade: número, ou null. tamanho: como escrito (ex.: 41, G, M), ou null. " +
          "categoria: 'uniforme' para camisa, calça, jaqueta, boné, colete de identificação e roupas sem CA; 'epi' para itens de proteção (botina, luva, óculos, protetor auricular, capacete, máscara, creme). " +
          "motivo: motivo da entrega/troca escrito na linha, ou null. devolucao: data da devolução AAAA-MM-DD, ou null. " +
          "assinada: true se a linha tem assinatura/rubrica do colaborador, false se o campo está vazio, null se não houver campo. observacao: o que mais estiver escrito na linha, ou null. responsavel: nome de quem entregou (responsável/almoxarife/técnico de segurança) escrito na linha ou no rodapé da ficha, ou null. " +
          "Se algo estiver ilegível, use null — nunca invente datas, CA ou quantidades.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "epi_ficha_antiga", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as FichaLida;
    } catch (e) {
      console.error("lerFichaEpiAntiga", e);
      throw new Error("Não foi possível ler a ficha automaticamente. Confira se o arquivo está legível ou lance as entregas à mão.");
    }
  });
