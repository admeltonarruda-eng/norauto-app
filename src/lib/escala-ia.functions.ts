import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Item = z.object({ motorista: z.string().max(120), padrao: z.string().max(20), sexo: z.string().max(2).nullable(), jornada: z.string().max(60), situacao: z.string().max(30), alertas: z.array(z.string().max(400)).max(20) });

/** Parecer da IA sobre as escalas já checadas pelas regras (não altera nada). */
export const analisarEscalasIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ contrato: z.string().max(200), itens: z.array(Item).min(1).max(120) }).parse(i))
  .handler(async ({ data, context }): Promise<{ texto: string }> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "escalas", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const r = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: "Você é especialista em legislação trabalhista brasileira de motoristas (CLT arts. 58, 59, 66, 67, 71, 235-A a 235-H, 386; Lei 13.103/2015; CTB art. 67-C; Lei 10.101/2000 art. 6º; STF ADI 5322; TST OJ 410; Súmula 437) e no acordo coletivo da empresa (Cl. 8ª: pegadas ≥2h, até 12h efetivas, 5x2 até 8h48, 6x1 7h20, 12x36/1x1/2x2 12h, 44h/semana, domingos autorizados). Regras da empresa: no 6x1 o homem folga no mínimo 1 domingo por mês e a mulher 2; na nova 5x2 todos folgam no mínimo 2 fins de semana (sábado+domingo) por mês. Recebe as escalas com os alertas já calculados pelo sistema (eles são fatos; não os contradiga). Escreva em português simples, em markdown curto: 1) Resumo geral (atende / não atende, riscos de passivo trabalhista); 2) Principais problemas agrupados, citando a lei; 3) Sugestões práticas de adequação por motorista ou grupo; 4) Pontos a confirmar com RH/jurídico (ex.: sexo não informado). Não invente dados que não foram enviados.",
        input: [{ role: "user", content: [{ type: "input_text", text: `Contrato: ${data.contrato}\n${JSON.stringify(data.itens)}` }] }],
        reasoning: { effort: "low" },
      });
      const texto = (r.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("").trim();
      if (!texto) throw new Error("vazio");
      return { texto };
    } catch (e) {
      console.error("analisarEscalasIA", e);
      throw new Error("A análise com IA não respondeu agora. Tente de novo em instantes.");
    }
  });
