import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";

type ChatRequestBody = { messages?: unknown; conversaId?: unknown };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SISTEMA = `Você é a Nora, atendente de IA da operação de manutenção da Norauto. Responda sempre em PT-BR, de forma direta e cordial.

Regras obrigatórias:
- Você só age usando as ferramentas disponíveis. Você não escreve nem executa SQL e nunca inventa números: use os dados das ferramentas.
- Se o pedido não couber em nenhuma ferramenta, diga claramente: "Não posso fazer essa ação." e liste o que você pode fazer.
- Para agendar preventiva, abrir corretiva ou registrar lançamento, use as ferramentas "propor_*". Elas NÃO alteram dados: criam uma proposta que aparece na tela com os botões Confirmar e Cancelar.
- Nunca diga que a ação foi feita. Diga que a proposta está na tela aguardando o clique em "Confirmar". Não aceite "sim", "confirmo" ou similares no chat como confirmação: oriente a pessoa a clicar no botão.
- Os dados retornados já respeitam as permissões e filiais do usuário. Se vier "sem_permissao", explique que o usuário não tem acesso àquela informação.
- Valores em R$ com 2 casas; datas no formato dd/mm/aaaa. Placas sem hífen.
- Use markdown simples (listas e tabelas curtas).`;

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as ChatRequestBody;
        const { messages } = body;
        if (!Array.isArray(messages)) return new Response("Messages are required", { status: 400 });
        const conversaId = typeof body.conversaId === "string" && UUID.test(body.conversaId) ? body.conversaId : null;

        const key = process.env.LOVABLE_API_KEY;
        if (!key) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        const auth = request.headers.get("authorization") ?? "";
        const url = process.env.SUPABASE_URL!;
        const anon = process.env.SUPABASE_PUBLISHABLE_KEY!;
        if (!/^Bearer\s+\S+/i.test(auth)) return new Response("Unauthorized", { status: 401 });
        const quem = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: auth } });
        if (!quem.ok) return new Response("Unauthorized", { status: 401 });

        const headers = { apikey: anon, Authorization: auth, Accept: "application/json" };
        // Toda leitura usa a sessão do usuário: RLS decide o que ele pode ver.
        const ler = async (path: string): Promise<any[] | { sem_permissao: true }> => {
          const r = await fetch(`${url}/rest/v1/${path}`, { headers });
          if (r.status === 401 || r.status === 403) return { sem_permissao: true };
          if (!r.ok) throw new Error(`Consulta indisponível (${r.status})`);
          return await r.json();
        };
        const lista = (x: any[] | { sem_permissao: true }) => (Array.isArray(x) ? x : []);
        const enc = (s: string) => encodeURIComponent(s);
        const placaNorm = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");

        const propor = async (ferramenta: string, parametros: Record<string, unknown>, resumo: string) => {
          const r = await fetch(`${url}/rest/v1/nora_acoes`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify({ ferramenta, parametros, resumo, conversa_id: conversaId }),
          });
          if (!r.ok) return { erro: "Não consegui registrar a proposta agora." };
          const [row] = await r.json();
          return { acao_id: row.id as string, resumo, situacao: "aguardando clique em Confirmar na tela" };
        };

        const acharVeiculo = async (placa: string) => {
          const rows = lista(await ler(`manut_veiculos?placa=ilike.${enc(placaNorm(placa))}&select=id,placa,modelo,filial_id,km_atual,ativo&limit=1`));
          return rows[0] ?? null;
        };

        const tools = {
          resumo_diario: tool({
            description: "Resumo da operação de hoje: solicitações abertas por tipo e etapa, abertas hoje, preventivas agendadas nos próximos 7 dias, robôs físicos por status, robôs do sistema com falha e lançamentos de hoje.",
            inputSchema: z.object({}),
            execute: async () => {
              const hoje = new Date().toISOString().slice(0, 10);
              const em7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
              const [sol, robos, autom, lanc] = await Promise.all([
                ler(`manut_solicitacoes?select=categoria,data_agendada,created_at,placa,manut_etapas(nome,tipo)&order=created_at.desc&limit=1000`),
                ler(`manut_robos?ativo=eq.true&select=codigo,nome,status`),
                ler(`automation_locks?select=name,last_status,last_ok_at,last_error`),
                ler(`manut_lancamentos?data=eq.${hoje}&select=tipo,valor`),
              ]);
              const abertas = lista(sol).filter((s) => !["final", "cancelada"].includes(s.manut_etapas?.tipo));
              const conta = (arr: any[], f: (x: any) => string) => arr.reduce((m: Record<string, number>, x) => ((m[f(x) || "—"] = (m[f(x) || "—"] ?? 0) + 1), m), {});
              return {
                data: hoje,
                solicitacoes_abertas: abertas.length,
                por_tipo: conta(abertas, (s) => s.categoria),
                por_etapa: conta(abertas, (s) => s.manut_etapas?.nome),
                abertas_hoje: abertas.filter((s) => String(s.created_at).slice(0, 10) === hoje).length,
                preventivas_proximos_7_dias: abertas.filter((s) => s.categoria === "Preventiva" && s.data_agendada && s.data_agendada >= hoje && s.data_agendada <= em7).map((s) => ({ placa: s.placa, data: s.data_agendada })),
                robos_fisicos: Array.isArray(robos) ? conta(robos, (r) => r.status) : robos,
                robos_sistema_com_falha: Array.isArray(autom) ? autom.filter((a) => a.last_status && a.last_status !== "ok").map((a) => ({ robo: a.name, status: a.last_status, ultimo_ok: a.last_ok_at })) : autom,
                lancamentos_hoje: Array.isArray(lanc) ? lanc.length : lanc,
              };
            },
          }),

          buscar_ativos: tool({
            description: "Procura ativos (veículos por placa/modelo e robôs físicos por código/nome).",
            inputSchema: z.object({ texto: z.string().min(1).max(60) }),
            execute: async ({ texto }) => {
              const q = enc(`%${texto.replace(/[,()*]/g, " ")}%`);
              const qp = enc(`%${placaNorm(texto) || texto}%`);
              const [veic, robos] = await Promise.all([
                ler(`manut_veiculos?or=(placa.ilike.${qp},modelo.ilike.${q})&select=placa,modelo,tipo,km_atual,ativo&limit=10`),
                ler(`manut_robos?or=(codigo.ilike.${q},nome.ilike.${q})&select=codigo,nome,local,status,ultima_leitura_em&limit=10`),
              ]);
              return { veiculos: veic, robos };
            },
          }),

          listar_solicitacoes: tool({
            description: "Lista solicitações de manutenção (preventivas e corretivas) com etapa atual. Filtros opcionais: placa, tipo e só abertas.",
            inputSchema: z.object({
              placa: z.string().max(10).optional(),
              tipo: z.enum(["Preventiva", "Corretiva"]).optional(),
              so_abertas: z.boolean().optional(),
            }),
            execute: async ({ placa, tipo, so_abertas }) => {
              let f = "";
              if (placa) f += `&placa=ilike.${enc(placaNorm(placa))}`;
              if (tipo) f += `&categoria=eq.${tipo}`;
              const rows = await ler(`manut_solicitacoes?select=protocolo,numero,placa,categoria,descricao,prioridade,data_agendada,created_at,manut_etapas(nome,tipo)${f}&order=created_at.desc&limit=40`);
              if (!Array.isArray(rows)) return rows;
              const r = so_abertas ? rows.filter((s) => !["final", "cancelada"].includes(s.manut_etapas?.tipo)) : rows;
              return r.slice(0, 20).map((s) => ({ ...s, etapa: s.manut_etapas?.nome, manut_etapas: undefined }));
            },
          }),

          status_robos: tool({
            description: "Status dos robôs físicos (equipamentos) e dos robôs automáticos do sistema (importações, medições, rotinas).",
            inputSchema: z.object({}),
            execute: async () => {
              const [fisicos, sistema] = await Promise.all([
                ler(`manut_robos?ativo=eq.true&select=codigo,nome,local,status,ultima_leitura_em,observacao&order=codigo`),
                ler(`automation_locks?select=name,last_status,last_run_at,last_ok_at,last_error&order=name`),
              ]);
              return { robos_fisicos: fisicos, robos_sistema: sistema };
            },
          }),

          listar_lancamentos: tool({
            description: "Lista os lançamentos de manutenção mais recentes (ocorrências, horas, custos, leituras).",
            inputSchema: z.object({ dias: z.number().int().min(1).max(90).optional() }),
            execute: async ({ dias }) => {
              const desde = new Date(Date.now() - (dias ?? 7) * 864e5).toISOString().slice(0, 10);
              return await ler(`manut_lancamentos?data=gte.${desde}&select=data,tipo,descricao,valor,origem,manut_robos(codigo)&order=data.desc&limit=30`);
            },
          }),

          propor_agendar_preventiva: tool({
            description: "Prepara o agendamento de uma preventiva para um veículo. Não altera dados: mostra botões de confirmação ao usuário.",
            inputSchema: z.object({
              placa: z.string().min(5).max(10),
              data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Data agendada AAAA-MM-DD"),
              descricao: z.string().max(500).optional(),
              prioridade: z.enum(["baixa", "media", "alta"]).optional(),
            }),
            execute: async (i) => {
              const v = await acharVeiculo(i.placa);
              if (!v) return { erro: `Não encontrei o veículo ${placaNorm(i.placa)} entre os que você pode ver.` };
              const [a, m, d] = i.data.split("-");
              return propor("agendar_preventiva", { ...i, placa: v.placa }, `Agendar preventiva do veículo ${v.placa}${v.modelo ? ` (${v.modelo})` : ""} para ${d}/${m}/${a}${i.descricao ? ` — ${i.descricao}` : ""}`);
            },
          }),

          propor_abrir_corretiva: tool({
            description: "Prepara a abertura de uma corretiva para um veículo. Não altera dados: mostra botões de confirmação ao usuário.",
            inputSchema: z.object({
              placa: z.string().min(5).max(10),
              descricao: z.string().min(3).max(500),
              prioridade: z.enum(["baixa", "media", "alta"]).optional(),
            }),
            execute: async (i) => {
              const v = await acharVeiculo(i.placa);
              if (!v) return { erro: `Não encontrei o veículo ${placaNorm(i.placa)} entre os que você pode ver.` };
              return propor("abrir_corretiva", { ...i, placa: v.placa }, `Abrir corretiva do veículo ${v.placa}: ${i.descricao}${i.prioridade ? ` (prioridade ${i.prioridade})` : ""}`);
            },
          }),

          propor_lancamento: tool({
            description: "Prepara um lançamento de manutenção num ativo (veículo pela placa ou robô pelo código). Não altera dados: mostra botões de confirmação.",
            inputSchema: z.object({
              placa: z.string().max(10).optional(),
              robo: z.string().max(40).optional(),
              tipo: z.enum(["ocorrencia", "horas", "custo", "leitura", "observacao"]),
              descricao: z.string().min(3).max(500),
              valor: z.number().optional(),
              data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
            }),
            execute: async (i) => {
              let alvo: string;
              if (i.placa) {
                const v = await acharVeiculo(i.placa);
                if (!v) return { erro: `Não encontrei o veículo ${placaNorm(i.placa)} entre os que você pode ver.` };
                alvo = `veículo ${v.placa}`;
                i = { ...i, placa: v.placa };
              } else if (i.robo) {
                const r = lista(await ler(`manut_robos?codigo=ilike.${enc(i.robo)}&select=codigo&limit=1`))[0];
                if (!r) return { erro: `Não encontrei o robô ${i.robo} entre os que você pode ver.` };
                alvo = `robô ${r.codigo}`;
              } else return { erro: "Informe a placa do veículo ou o código do robô." };
              const valor = i.valor != null ? ` · valor ${i.tipo === "custo" ? `R$ ${i.valor.toFixed(2).replace(".", ",")}` : i.valor}` : "";
              return propor("registrar_lancamento", i, `Registrar ${i.tipo} no ${alvo}: ${i.descricao}${valor}`);
            },
          }),
        };

        // Aprendizado: instruções do admin, orientações revisadas e preferências do próprio usuário (tudo via RLS).
        const meuId = String(((await quem.clone().json()) as { id?: string }).id ?? "");
        const corta = (t: unknown, n: number) => String(t ?? "").slice(0, n);
        const [instr, orient, pref] = await Promise.all([
          ler("nora_instrucoes?ativo=eq.true&select=titulo,texto&order=created_at.asc&limit=30").catch(() => []),
          ler("nora_avaliacoes?orientacao_ativa=eq.true&select=orientacao&order=revisado_em.desc&limit=30").catch(() => []),
          ler(`nora_preferencias?aprovada=eq.true&user_id=eq.${enc(meuId)}&select=filial,placas,formato,outras&limit=1`).catch(() => []),
        ]);
        let contexto = "";
        const li = lista(instr as any);
        if (li.length) contexto += `\n\nInstruções da operação (definidas pelo administrador; seguem as regras obrigatórias acima):\n${li.map((x) => `- ${corta(x.titulo, 80)}: ${corta(x.texto, 600)}`).join("\n")}`;
        const lo = lista(orient as any).filter((x) => x.orientacao);
        if (lo.length) contexto += `\n\nOrientações aprendidas com avaliações revisadas:\n${lo.map((x) => `- ${corta(x.orientacao, 400)}`).join("\n")}`;
        const p0 = lista(pref as any)[0];
        if (p0) {
          const itens = [p0.filial && `filial preferida: ${corta(p0.filial, 80)}`, p0.placas && `placas que acompanha: ${corta(p0.placas, 200)}`, p0.formato && `formato de resposta: ${corta(p0.formato, 200)}`, p0.outras && `outras: ${corta(p0.outras, 300)}`].filter(Boolean);
          if (itens.length) contexto += `\n\nPreferências deste usuário (use como padrão quando ele não especificar; não amplia permissões):\n- ${itens.join("\n- ")}`;
        }

        const gateway = createLovableAiGatewayProvider(key);
        const result = streamText({
          model: gateway("google/gemini-3-flash-preview"),
          system: `${SISTEMA}\nHoje é ${new Date().toISOString().slice(0, 10)}.${contexto}`,
          messages: await convertToModelMessages(messages as UIMessage[]),
          tools,
          stopWhen: stepCountIs(12),
        });
        return result.toUIMessageStreamResponse({ originalMessages: messages as UIMessage[] });
      },
    },
  },
});
