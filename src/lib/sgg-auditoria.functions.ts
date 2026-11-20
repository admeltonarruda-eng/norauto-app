import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ItemAuditoriaLido } from "./sgg-auditoria";

const MODEL = "openai/gpt-6-astra" as const;
const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(250_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(10),
});
const str = { type: ["string", "null"] } as const;
const num = { type: ["number", "null"] } as const;
const ITEM_KEYS = ["categoria", "pergunta", "resultado", "peso", "obrigatorio", "referencia", "observacao", "acao_corretiva", "responsavel", "prazo", "prioridade", "codigo_acao", "situacao_acao"];
const TOP_KEYS = ["cliente", "cnpj", "data_auditoria", "auditor", "titulo", "nota_recebida", "escala_nota", "nota_texto", "resultado_texto", "itens"];
const SCHEMA = {
  type: "object", additionalProperties: false, required: TOP_KEYS,
  properties: {
    cliente: str, cnpj: str, data_auditoria: str, auditor: str, titulo: str,
    nota_recebida: num, escala_nota: num, nota_texto: str, resultado_texto: str,
    itens: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ITEM_KEYS,
        properties: {
          categoria: str, pergunta: { type: "string" },
          resultado: { type: ["string", "null"], enum: ["atendido", "regular", "nao_atendido", "nao_se_aplica", null] },
          peso: num, obrigatorio: { type: ["boolean", "null"] }, referencia: str, observacao: str,
          acao_corretiva: str, responsavel: str, prazo: str,
          prioridade: { type: ["string", "null"], enum: ["alta", "media", "baixa", null] },
          codigo_acao: str, situacao_acao: str,
        },
      },
    },
  },
};

export interface AuditoriaLida {
  cliente: string | null; cnpj: string | null; data_auditoria: string | null; auditor: string | null; titulo: string | null;
  nota_recebida: number | null; escala_nota: number | null; nota_texto: string | null; resultado_texto: string | null;
  itens: ItemAuditoriaLido[];
}

/** Lê o relatório de auditoria do cliente (todos os itens do checklist, resultado e nota). Não grava nada. */
export const lerAuditoriaSgg = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<AuditoriaLida> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "sgg", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `ARQUIVO "${data.fileName}":\n${data.text?.slice(0, 200_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Você lê o relatório de uma auditoria de segurança, saúde e meio ambiente feita por um cliente numa empresa de transporte (Norauto). " +
          "Devolva TODOS os itens do checklist, na ordem do documento — atendidos, não atendidos e não aplicáveis —, um por pergunta/requisito. " +
          "Não pule itens e não crie itens para cabeçalhos, totais, legendas ou assinaturas. " +
          "categoria: seção/grupo do checklist. pergunta: o requisito avaliado, como escrito. " +
          "resultado: atendido (conforme, sim, OK, C, Bom/B, 100%), regular (RE, Regular, parcialmente atendido, pontuação intermediária como 70%), " +
          "nao_atendido (não conforme, NC, não, Ruim/R, pontuação zero), " +
          "Em tabelas com colunas B / RE / R / N.A., o X pode ficar desalinhado: confie na pontuação do item (100% = atendido, 70% = regular, 0% = nao_atendido, '-' = nao_se_aplica). " +
          "nao_se_aplica (N/A, NA, não se aplica); null só se o documento não indicar. " +
          "peso: peso ou pontuação máxima do item, se houver; obrigatorio: true se o item é marcado crítico/eliminatório/obrigatório, senão null. " +
          "referencia: número do item (ex.: 1.1, 3.2) e, se houver, a norma citada. observacao inclui a evidência solicitada pelo auditor (texto azul/'Evidenciar...'). observacao: comentário/evidência do auditor sobre o item. " +
          "acao_corretiva: ação pedida no relatório para o item, senão null. responsavel e prazo (AAAA-MM-DD) só se o documento informar. " +
          "Se o relatório tiver um quadro de plano de ação separado, copie para o item correspondente (pelo número ou texto da pergunta) a ação/constatação, o prazo, o responsável, " +
          "codigo_acao (identificador da ação no sistema do cliente, ex.: ACT-0006024) e situacao_acao (como escrita: Em andamento, Nok, Aberta...). Sem ação no quadro: null. " +
          "prioridade: só se o documento indicar (crítica/alta, média, baixa). " +
          "nota_recebida: nota final informada no relatório (número); escala_nota: 100 se for porcentagem, 10 se for de 0 a 10, ou o máximo informado; " +
          "nota_texto: a nota exatamente como escrita; resultado_texto: classificação final escrita (ex.: Aprovado). " +
          "cliente: empresa cliente que fez a auditoria (logo/cabeçalho, gestor do contrato), nunca a Norauto, que é a auditada; " +
          "cnpj: só o CNPJ do cliente — o CNPJ da Norauto (empresa auditada) não vale, use null;  data_auditoria AAAA-MM-DD; auditor: nome de quem auditou. Nunca invente valores.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "sgg_auditoria", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      const r = JSON.parse(out) as AuditoriaLida;
      const mapa: Record<string, string> = { atendido: "atendido", regular: "regular", nao_atendido: "não atendido", nao_se_aplica: "não se aplica" };
      r.itens = r.itens.map((i) => ({ ...i, resultado: i.resultado ? mapa[i.resultado] ?? i.resultado : null }));
      return r;
    } catch (e) {
      console.error("lerAuditoriaSgg", e);
      throw new Error("Não foi possível ler a auditoria automaticamente. Confira se o arquivo está legível.");
    }
  });
