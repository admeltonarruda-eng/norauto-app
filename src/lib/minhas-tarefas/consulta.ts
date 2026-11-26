import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STATUS_LABEL as ROT_MEDICAO } from "@/lib/measurement-flow";
import { STATUS_FINAIS, STATUS_PAUSA } from "@/lib/chamados";
import { avaliacoesPendentes, etapasMedicaoDaPessoa } from "@/lib/minhas-tarefas/regras";
import { fmtData } from "@/lib/panel-filters";
import { buscarTodas } from "@/lib/buscar-todas";
import { podeAutorizarExclusao } from "@/lib/conferencia-acoes";

export type Tarefa = { id: string; titulo: string; detalhe: string; quando?: string | null; to?: string };
export type Grupo = { chave: string; nome: string; to: string; total: number; itens: Tarefa[] };
export const chk = <T,>(r: { data: T | null; error: unknown }) => { if (r.error) throw r.error; return r.data; };

/** Pendências da pessoa (mesma consulta para Minhas tarefas e o início). Só lê, sob a RLS do usuário. */
export const minhasTarefasQuery = (uid: string | undefined, roles: string[], pronto = true) => queryOptions({
  queryKey: ["minhas-tarefas", uid, roles.join(",")],
  enabled: !!uid && pronto,
  staleTime: 60_000,
  refetchInterval: 30_000,
  queryFn: async (): Promise<Grupo[]> => {
    const id = uid ?? "";
      
      const etapas = etapasMedicaoDaPessoa(roles);
      const desde90 = new Date(Date.now() - 90 * 864e5).toISOString();
      const [med, just, devol, atend, solic, epi, rp] = await Promise.all([
        etapas.length
          ? supabase.from("measurements").select("id,status,competencia,updated_at,contracts(contratada)").in("status", etapas as never).order("updated_at").limit(200)
          : Promise.resolve({ data: [], error: null }),
        supabase.from("rh_ponto_justificativas").select("id,status,data,colab_nome,created_at").in("status", ["aguardando_gestor", "aguardando_rh"]).order("created_at").limit(200),
        supabase.from("rh_ponto_justificativas").select("id,data,gestor_motivo,created_at").eq("usuario_id", id).eq("status", "devolvida").limit(50),
        supabase.from("chamados").select("id,numero,titulo,status,prazo_solucao").eq("atendente_id", id).not("status", "in", `(${[...STATUS_FINAIS, ...STATUS_PAUSA].join(",")})`).order("prazo_solucao").limit(200),
        supabase.from("chamados").select("id,numero,titulo,updated_at").eq("solicitante_id", id).eq("status", "aguardando_solicitante").limit(50),
        supabase.from("epi_solicitacoes").select("id,created_at").eq("status", "pendente").order("created_at").limit(200),
        supabase.from("rp_avaliacoes").select("id,decisao,created_at").in("decisao", ["retido", "bloqueado"]).gte("created_at", desde90).order("created_at").limit(1000),
      ]);
      const rpRows = (chk(rp) ?? []) as { id: string; decisao: string; created_at: string }[];
      const decididas: string[] = [];
      const lotes: string[][] = [];
      for (let i = 0; i < rpRows.length; i += 300) lotes.push(rpRows.slice(i, i + 300).map((r) => r.id));
      const respostas = await Promise.all(lotes.map((ids) => supabase.from("rp_decisoes_humanas").select("avaliacao_id").in("avaliacao_id", ids)));
      for (const r of respostas) decididas.push(...(chk(r) ?? []).map((x) => x.avaliacao_id as string));
      const rpPend = avaliacoesPendentes(rpRows, decididas);
      const medRows = (chk(med) ?? []) as { id: string; status: string; competencia: string | null; updated_at: string; contracts: { contratada?: string } | null }[];
      const jRows = chk(just) ?? [];
      const dRows = chk(devol) ?? [];
      const aRows = chk(atend) ?? [];
      const sRows = chk(solic) ?? [];
      const eRows = chk(epi) ?? [];
      const pedidos = podeAutorizarExclusao(roles) ? await buscarTodas((de, ate) => supabase.from("abastecimento_exclusao_pedidos").select("id,fatura_id,motivo,solicitado_nome,solicitado_em,dados_originais").eq("status", "pendente").order("solicitado_em").range(de, ate)) : [];
      const telemetria=await buscarTodas((de,ate)=>supabase.from("telemetria_ocorrencias").select("id,placa,motorista,responsavel,prazo_em,created_at").in("status",["aberta","em_tratativa"]).order("created_at").range(de,ate));
      const grupos: Grupo[] = [
        {chave:"telemetria",nome:"Telemetria aguardando tratativa",to:"/operacoes/telemetria",total:telemetria.length,itens:telemetria.map((o)=>({id:o.id,titulo:`${o.placa} · ${o.motorista}`,detalhe:`${o.responsavel??"Responsável a definir"}${o.prazo_em?` · prazo ${fmtData(o.prazo_em)}`:""}`,quando:o.created_at}))},
        { chave: "exclusao-abastecimento", nome: "Exclusões de abastecimento aguardando autorização", to: pedidos[0] ? `/abastecimento?aba=aprovacao&fatura=${pedidos[0].fatura_id}` : "/abastecimento?aba=aprovacao", total: pedidos.length,
          itens: pedidos.map((p) => ({ id: p.id, titulo: `Excluir ${(p.dados_originais as Record<string, unknown>)["placa"] ?? "abastecimento"}`, detalhe: `${p.solicitado_nome} · ${p.motivo}`, quando: p.solicitado_em, to: `/abastecimento?aba=aprovacao&fatura=${p.fatura_id}` })) },
        { chave: "med", nome: "Medições na sua etapa", to: "/medicoes", total: medRows.length,
          itens: medRows.map((m) => ({ id: m.id, titulo: m.contracts?.contratada ?? "Contrato", detalhe: `${ROT_MEDICAO[m.status] ?? m.status} · ${m.competencia ?? "—"}`, quando: m.updated_at })) },
        { chave: "ponto", nome: "Justificativas de ponto para assinar ou validar", to: "/folha/justificativas", total: jRows.length,
          itens: jRows.map((j) => ({ id: j.id, titulo: j.colab_nome ?? "Colaborador", detalhe: `${j.status === "aguardando_rh" ? "Aguardando RH" : "Aguardando gestor"} · dia ${fmtData(j.data)}`, quando: j.created_at })) },
        { chave: "devol", nome: "Suas justificativas devolvidas", to: "/colaborador", total: dRows.length,
          itens: dRows.map((j) => ({ id: j.id, titulo: `Dia ${fmtData(j.data)}`, detalhe: j.gestor_motivo ?? "Devolvida pelo gestor", quando: j.created_at })) },
        { chave: "cham", nome: "Chamados com você", to: "/chamados", total: aRows.length,
          itens: aRows.map((c) => ({ id: c.id, titulo: `#${c.numero} ${c.titulo}`, detalhe: c.prazo_solucao ? `Prazo ${fmtData(c.prazo_solucao)}` : "Sem prazo", quando: null })) },
        { chave: "resp", nome: "Chamados aguardando sua resposta", to: "/chamados", total: sRows.length,
          itens: sRows.map((c) => ({ id: c.id, titulo: `#${c.numero} ${c.titulo}`, detalhe: "Aguardando você", quando: c.updated_at })) },
        { chave: "epi", nome: "Pedidos de EPI para aprovar", to: "/epi", total: eRows.length,
          itens: eRows.map((e) => ({ id: e.id, titulo: "Pedido de EPI", detalhe: "Aguardando decisão", quando: e.created_at })) },
        { chave: "rp", nome: "Abastecimentos retidos na conferência de preço", to: "/revisao-preco/fila", total: rpPend.length,
          itens: rpPend.map((r) => ({ id: r.id, titulo: r.decisao === "bloqueado" ? "Bloqueado" : "Retido", detalhe: "Aguardando conferência", quando: r.created_at })) },
      ];
      return grupos.filter((g) => g.total > 0);
  },
});
