import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { createFileRoute } from "@tanstack/react-router";
import {
  convertToModelMessages,
  streamText,
  stepCountIs,
  tool,
  type UIMessage,
} from "ai";
import { z } from "zod";

type ChatRequestBody = { messages?: unknown };

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages } = (await request.json()) as ChatRequestBody;
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }

        const key = process.env.LOVABLE_API_KEY;
        if (!key) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        // Bearer do usuário → executa SQL via PostgREST respeitando RLS
        const auth = request.headers.get("authorization") ?? "";
        const url = process.env.SUPABASE_URL!;
        const anon = process.env.SUPABASE_PUBLISHABLE_KEY!;

        // Só usuário logado usa o assistente (evita gasto de IA por visitante)
        if (!/^Bearer\s+\S+/i.test(auth)) return new Response("Unauthorized", { status: 401 });
        const quem = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: auth } });
        if (!quem.ok) return new Response("Unauthorized", { status: 401 });

        const restGet = async (path: string) => {
          const r = await fetch(`${url}/rest/v1/${path}`, {
            headers: {
              apikey: anon,
              Authorization: auth,
              Accept: "application/json",
            },
          });
          if (!r.ok) throw new Error(`DB ${r.status}: ${await r.text()}`);
          return await r.json();
        };

        const tools = {
          search_contracts: tool({
            description:
              "Busca contratos por número, contratada ou status. Retorna até 10 resultados.",
            inputSchema: z.object({
              query: z.string().describe("Texto livre (número do contrato ou nome da contratada)"),
            }),
            execute: async ({ query }) => {
              const q = encodeURIComponent(`%${query}%`);
              const data = await restGet(
                `contracts?or=(numero_contrato.ilike.${q},contratada.ilike.${q})&select=id,numero_contrato,contratada,status,data_inicio,data_vencimento&limit=10`,
              );
              return { count: data.length, contracts: data };
            },
          }),

          get_contract: tool({
            description: "Retorna detalhes completos de um contrato pelo ID.",
            inputSchema: z.object({ contractId: z.string().uuid() }),
            execute: async ({ contractId }) => {
              const data = await restGet(
                `contracts?id=eq.${contractId}&select=*&limit=1`,
              );
              return data[0] ?? { error: "Não encontrado" };
            },
          }),

          list_measurements: tool({
            description:
              "Lista medições de um contrato (id, competência, status, valores).",
            inputSchema: z.object({
              contractId: z.string().uuid(),
              limit: z.number().int().min(1).max(50).optional(),
            }),
            execute: async ({ contractId, limit }) => {
              const n = limit ?? 12;
              return await restGet(
                `measurements?contract_id=eq.${contractId}&select=id,competencia,status,valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido,periodo_inicio,periodo_fim&order=periodo_fim.desc&limit=${n}`,
              );
            },
          }),

          contract_totals: tool({
            description:
              "Soma valores bruto, glosa e líquido de medições aprovadas de um contrato (opcional: ano).",
            inputSchema: z.object({
              contractId: z.string().uuid(),
              year: z.number().int().optional(),
            }),
            execute: async ({ contractId, year }) => {
              const yearFilter = year
                ? `&periodo_fim=gte.${year}-01-01&periodo_fim=lte.${year}-12-31`
                : "";
              const data = await restGet(
                `measurements?contract_id=eq.${contractId}&status=eq.aprovado&select=valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido${yearFilter}`,
              );
              const sum = (k: string) =>
                data.reduce((s: number, r: any) => s + Number(r[k] ?? 0), 0);
              return {
                ano: year ?? "todos",
                total_medicoes: data.length,
                bruto: sum("valor_bruto"),
                glosa: sum("valor_glosa"),
                glosa_sla: sum("valor_glosa_sla"),
                liquido: sum("valor_liquido"),
              };
            },
          }),

          expiring_contracts: tool({
            description: "Lista contratos ativos que vencem em N dias (padrão 60).",
            inputSchema: z.object({
              days: z.number().int().min(1).max(365).optional(),
            }),
            execute: async ({ days }) => {
              const d = days ?? 60;
              const limit = new Date();
              limit.setDate(limit.getDate() + d);
              const today = new Date().toISOString().slice(0, 10);
              const end = limit.toISOString().slice(0, 10);
              return await restGet(
                `contracts?status=eq.ativo&data_vencimento=gte.${today}&data_vencimento=lte.${end}&select=id,numero_contrato,contratada,data_vencimento&order=data_vencimento.asc&limit=30`,
              );
            },
          }),
        };

        const gateway = createLovableAiGatewayProvider(key);
        const result = streamText({
          model: gateway("google/gemini-3-flash-preview"),
          system:
            "Você é o assistente da Norauto Gestão (plataforma da Norauto Rent a Car). Responda em PT-BR de forma direta. Use as ferramentas para consultar dados reais — nunca invente números. Formate valores monetários em BRL (R$). Quando citar um contrato ou medição, inclua o id quando disponível para que o usuário possa abrir o detalhe.",
          messages: await convertToModelMessages(messages as UIMessage[]),
          tools,
          stopWhen: stepCountIs(50),
        });

        return result.toUIMessageStreamResponse({
          originalMessages: messages as UIMessage[],
        });
      },
    },
  },
});
