import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CAMPOS_IA, CAMPOS_IA_LISTA, MAX_ANTERIORES, limparTextoIa, montarContextoOs, type CampoIa, type DadosOsIa } from "./os-ia";

const MODEL = "openai/gpt-6-astra" as const;

const Input = z.object({
  osId: z.string().uuid(),
  campo: z.enum(CAMPOS_IA_LISTA as [CampoIa, ...CampoIa[]]),
  /** Texto já digitado no campo — a IA usa como base e não descarta o que foi informado. */
  atual: z.string().max(4000).default(""),
  /** Dados ainda não salvos na tela (peça do laudo, parecer escolhido, itens marcados no checklist…). */
  extra: z.string().max(6000).default(""),
});

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["texto", "conferir"],
  properties: {
    texto: { type: "string" },
    conferir: { type: "array", items: { type: "string" } },
  },
};

export type TextoIaOs = { texto: string; conferir: string[] };

/** Redige o texto de um campo da O.S. a partir do histórico já registrado. Não grava nada: o usuário revisa e salva. */
export const redigirTextoOs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<TextoIaOs> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "manutencao", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    const sb = context.supabase;
    const { data: os, error } = await sb.from("manut_os").select("*").eq("id", data.osId).maybeSingle();
    if (error || !os) throw new Error("O.S. não encontrada ou sem acesso.");
    const [veiculo, itens, checklists, laudos, compra, orcamentos, anteriores] = await Promise.all([
      sb.from("manut_veiculos").select("placa, modelo, montadora, ano_modelo, tipo, km_atual, tag_cliente").eq("id", os.veiculo_id).maybeSingle(),
      sb.from("manut_os_itens").select("codigo, descricao, resultado, medicao, observacao, ordem").eq("os_id", os.id).order("ordem"),
      sb.from("manut_os_checklists").select("momento, km, combustivel, responsavel, observacoes, itens").eq("os_id", os.id),
      sb.from("manut_os_laudo_itens").select("peca, avaria, justificativa, decisao, causa").eq("os_id", os.id),
      sb.from("manut_os_compra_itens").select("tipo, descricao, quantidade, valor_unitario, ordem").eq("os_id", os.id).order("ordem"),
      sb.from("manut_os_orcamentos").select("fornecedor, valor_total, prazo_dias, garantia_pecas_dias, garantia_servicos_dias, garantia_km, escolhido, itens").eq("os_id", os.id),
      sb.from("manut_os").select("id, numero, tipo, status, aberta_em, km_abertura, descricao, observacoes, categoria, causa")
        .eq("veiculo_id", os.veiculo_id).neq("id", os.id).order("aberta_em", { ascending: false }).limit(MAX_ANTERIORES),
    ]);
    const antIds = (anteriores.data ?? []).map((a) => a.id);
    const pecasAnt = antIds.length
      ? (await sb.from("manut_os_compra_itens").select("os_id, descricao").in("os_id", antIds).eq("tipo", "peca")).data ?? []
      : [];
    const dados: DadosOsIa = {
      os: os as unknown as DadosOsIa["os"],
      veiculo: veiculo.data,
      itens: itens.data ?? [],
      checklists: checklists.data ?? [],
      laudos: laudos.data ?? [],
      compra: (compra.data ?? []).map((c) => ({ ...c, quantidade: c.quantidade == null ? null : Number(c.quantidade), valor_unitario: c.valor_unitario == null ? null : Number(c.valor_unitario) })),
      orcamentos: (orcamentos.data ?? []).map((o) => ({ ...o, valor_total: o.valor_total == null ? null : Number(o.valor_total) })),
      anteriores: (anteriores.data ?? []).map((a) => ({ ...a, pecas: pecasAnt.filter((p) => p.os_id === a.id).map((p) => p.descricao).slice(0, 15) })),
    };
    const campo = CAMPOS_IA[data.campo];
    const pedido = [
      `CAMPO A PREENCHER: ${campo.rotulo} (até ${campo.max} caracteres).`,
      `TAREFA: ${campo.instrucao}`,
      data.extra.trim() ? `DADOS DA TELA AINDA NÃO SALVOS:\n${data.extra.trim()}` : "",
      data.atual.trim() ? `TEXTO JÁ DIGITADO PELO USUÁRIO (mantenha as informações dele e melhore a redação):\n${data.atual.trim()}` : "",
      `HISTÓRICO DA O.S. E DO VEÍCULO:\n${montarContextoOs(dados)}`,
    ].filter(Boolean).join("\n\n");
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Você é técnico de manutenção de frota da Norauto e redige textos de ordens de serviço em português do Brasil, linguagem técnica, objetiva e formal, sem markdown. " +
          "Use somente fatos presentes no histórico, nos dados da tela e no texto do usuário. Nunca invente medições, valores, datas, nomes, normas ou testes que não estejam registrados. " +
          "Quando faltar um dado importante (ex.: medição de pastilha/disco, teste de rodagem, torque), não o preencha: cite-o em 'conferir' para o usuário completar. " +
          "Considere o histórico do veículo para apontar reincidência quando a mesma peça/sistema aparecer em O.S. anteriores. " +
          "Em 'texto' devolva só o conteúdo do campo, pronto para colar; em 'conferir' liste até 5 pontos curtos que o usuário deve verificar.",
        input: [{ role: "user", content: [{ type: "input_text", text: pedido }] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "texto_os", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? [])
        .flatMap((i) => (i.type === "message" ? i.content : []))
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("");
      if (!out) throw new Error("empty");
      const r = JSON.parse(out) as TextoIaOs;
      const texto = limparTextoIa(r.texto ?? "", campo.max);
      if (!texto) throw new Error("empty");
      return { texto, conferir: (r.conferir ?? []).map((c) => c.trim()).filter(Boolean).slice(0, 5) };
    } catch (e) {
      console.error("redigirTextoOs", e);
      throw new Error("Não foi possível gerar o texto com IA agora. Tente de novo ou preencha à mão.");
    }
  });
