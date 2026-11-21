import { alertasConferencia, type BmIssue } from "@/lib/bm-ai-checks";
import { alertasEventoLote } from "@/lib/bm-lote";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, AlertTriangle, FileWarning, Clock, CheckCircle2, Receipt, Percent, Wallet, GraduationCap, Activity } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { situacaoLiberacao } from "@/lib/auto-measurement";
import { ALERTA_LABEL, precisaAtencao, saldosDaCarteira } from "@/lib/contract-balance";

const brlNotif = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
import { billingStatus, hojeIso } from "@/lib/billing-status";
import { fmtData } from "@/lib/panel-filters";
import { situacaoGuias } from "@/lib/guia-sistema";
import { proximosDoVencimento, ultimoAso } from "@/lib/sgg-aso";
import { ultimaConclusao, vencimentoDe } from "@/lib/treinamentos";
import { nomeCurto } from "@/lib/nome-colaborador";
import { alertasSaude } from "@/lib/robo/saude";
import { estadoSino } from "@/lib/sino-estado";
import { avisosCliente, JANELA_AVISOS_CLIENTE_DIAS, type AvisoCliente } from "@/lib/avisos-cliente";
import { useNotificacoesControladoria, NotificacoesControladoria } from '@/components/controladoria/Notificacoes';

const PENDING_STATUSES = ["enviado_fornecedor", "em_validacao_fiscal", "em_rateio_analista", "aprovacao_gestor"] as const;

type Item = { id: string; title: string; sub: string; to: string; params?: Record<string, string>; search?: Record<string, string> };

/** Central de pendências: contagem real carregada ao abrir o sistema (atualiza a cada 5 minutos). */
export function NotificationCenter() {
  const { isAnyRole, hasRole, user } = useAuth();
  const [open, setOpen] = useState(false);
  const ctrl = useNotificacoesControladoria(user?.id, open);
  const hoje = hojeIso();

  const principal = useQuery({
    queryKey: ["notif-counts", user?.id],
    enabled: !!user,
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    queryFn: async () => {
      const d = new Date();
      const desde = new Date(d.getFullYear(), d.getMonth() - 4, 1).toISOString().slice(0, 10);
      const em30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

      const [cyc, ctr, pend, aprov, libs] = await Promise.all([
        supabase
          .from("billing_cycles")
          .select("id,competencia,bmm_previsto,bmm_enviado_em,nf_prevista,nf_emitida_em,vencimento,pago_em,atraso_cliente,valor_faturado,billing_fronts(nome,contracts(contratada))")
          .gte("competencia", desde)
          .is("pago_em", null)
          .limit(2000),
        supabase
          .from("contracts")
          .select("id,numero_contrato,contratada,data_vencimento,proximo_reajuste,situacao_reajuste,status,prazo_indeterminado")
          .eq("status", "ativo"),
        isAnyRole(["admin", "gestor", "fiscal", "analista"])
          ? supabase
              .from("measurements")
              .select("id,competencia,status,contracts(numero_contrato,contratada)", { count: "exact" })
              .in("status", [...PENDING_STATUSES])
              .order("updated_at", { ascending: false })
              .limit(8)
          : Promise.resolve({ data: [], count: 0, error: null }),
        hasRole("gerente_geral")
          ? supabase.from("measurements").select("id,competencia,valor_liquido,contracts(contratada)").eq("status", "aprovado").order("updated_at", { ascending: false }).limit(200)
          : Promise.resolve({ data: [], error: null }),
        hasRole("gerente_geral")
          ? supabase.from("bm_send_approvals").select("measurement_id,decisao,valor_liquido_aprovado").limit(2000)
          : Promise.resolve({ data: [], error: null }),
      ]);
      const err = cyc.error ?? ctr.error ?? pend.error ?? aprov.error ?? libs.error;
      if (err) throw err;

      const emitir: Item[] = [], atrasos: Item[] = [], vencidos: Item[] = [];
      for (const c of (cyc.data ?? []) as any[]) {
        const st = billingStatus(c, hoje);
        const nome = c.billing_fronts?.contracts?.contratada ?? c.billing_fronts?.nome ?? "Frente";
        const base = { id: c.id, to: "/faturamento", search: { competencia: String(c.competencia).slice(0, 7) } };
        if (!c.nf_emitida_em && st.dias !== null && st.dias >= 0 && st.dias <= 1 && st.stage === "nf") emitir.push({ ...base, title: nome, sub: `${st.label} · ${c.billing_fronts?.nome ?? ""}` });
        else if (st.tone === "danger" && st.stage !== "recebimento") atrasos.push({ ...base, title: nome, sub: st.label });
        else if (st.vencidoDias) vencidos.push({ ...base, title: nome, sub: st.label });
      }
      const contratos = (ctr.data ?? []) as any[];
      const vencendo: Item[] = contratos
        .filter((c) => !c.prazo_indeterminado && c.data_vencimento >= hoje && c.data_vencimento <= em30)
        .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
        .map((c) => ({ id: c.id, title: c.contratada, sub: `${c.numero_contrato} · vence ${fmtData(c.data_vencimento)}`, to: "/contratos/$id", params: { id: c.id } }));
      const reajustes: Item[] = contratos
        .filter((c) => c.proximo_reajuste && c.proximo_reajuste < hoje && !String(c.situacao_reajuste ?? "").toUpperCase().includes("SEM REAJUSTE"))
        .map((c) => ({ id: c.id, title: c.contratada, sub: `Reajuste previsto em ${fmtData(c.proximo_reajuste)}`, to: "/contratos/$id", params: { id: c.id } }));
      const medicoes: Item[] = ((pend.data ?? []) as any[]).map((m) => ({ id: m.id, title: `${m.contracts?.contratada ?? "Contrato"} · ${m.competencia}`, sub: String(m.status).replace(/_/g, " "), to: "/medicoes/$id", params: { id: m.id } }));
      const libPorMed = new Map(((libs.data ?? []) as any[]).map((l) => [l.measurement_id, l]));
      const liberar: Item[] = ((aprov.data ?? []) as any[])
        .filter((m) => {
          const l = libPorMed.get(m.id);
          return !l || (l.decisao === "aprovado" && !situacaoLiberacao(m, l).liberado);
        })
        .map((m) => ({ id: m.id, title: `${m.contracts?.contratada ?? "Contrato"} · ${m.competencia}`, sub: "Aprovar envio do BM por e-mail", to: "/medicoes/$id", params: { id: m.id } }));
      return {
        emitir, atrasos, vencidos, vencendo, reajustes, medicoes, liberar,
        medicoesTotal: pend.count ?? medicoes.length,
      };
    },
  });

  // Saldo da carteira: leitura pesada (contratos, frentes, QQP, medições, aditivos) — atualiza a cada 30 min.
  const { data, isError } = principal;
  const podeSaldo = isAnyRole(["admin", "gestor"]);
  const saldoQ = useQuery({
    queryKey: ["notif-saldo", user?.id],
    enabled: !!user && podeSaldo,
    refetchInterval: 30 * 60_000,
    staleTime: 15 * 60_000,
    queryFn: async (): Promise<Item[]> => {
      const cart = await Promise.all([
              supabase.from("contracts").select("id,numero_contrato,contratada,status,data_inicio,data_vencimento,termino_aditivo_vigente,prazo_indeterminado,vigencia_meses"),
              supabase.from("billing_fronts").select("contract_id,ativo,valor_mensal_medio,valor_contratual"),
              supabase.from("qqp_items").select("contract_id,quantidade_contratada,quantidade_aditivo,preco_unitario,preco_unitario_aditivo").limit(10000),
              supabase.from("measurements").select("contract_id,status,valor_liquido,valor_bruto").limit(10000),
              supabase.from("contract_amendments").select("contract_id,valor_acrescimo"),
            ]).then(([a, b, c, m, e]) => ({
              error: a.error ?? b.error ?? c.error ?? m.error ?? e.error,
              data: { contracts: a.data ?? [], fronts: b.data ?? [], qqp: c.data ?? [], meds: m.data ?? [], aditivos: e.data ?? [] },
            }));
      if (cart.error) throw cart.error;
      return saldosDaCarteira(cart.data, hoje)
        .filter((x) => precisaAtencao(x.saldo.alerta))
        .sort((a, b) => (a.saldo.folga ?? a.saldo.disponivel) - (b.saldo.folga ?? b.saldo.disponivel))
        .map((x) => ({ id: x.contrato.id, title: x.contrato.contratada, sub: `${ALERTA_LABEL[x.saldo.alerta]} · disponível ${brlNotif(x.saldo.disponivel)}`, to: "/contratos/$id", params: { id: x.contrato.id } }));
    },
  });

  const saldoBaixo = saldoQ.data ?? [];
  // Treinamentos do Guia do sistema: pendentes e guias com nova versão para refazer.
  const guiasQ = useQuery({
    queryKey: ["guia-meus", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("guia_treinamentos").select("guia,versao,concluido_em").eq("user_id", user!.id);
      if (error) throw error; return data ?? [];
    },
  });
  const guias = guiasQ.data;
  const sitGuias = situacaoGuias(guias ?? []);
  const itemGuia = (sub: string) => (g: { chave: string; titulo: string }): Item => ({ id: `guia-${g.chave}`, title: g.titulo, sub, to: "/guia", search: { g: g.chave } });
  const gruposGuia = guias ? [
    { key: "guia-refazer", title: "Guias atualizados: refazer treinamento", icon: GraduationCap, items: sitGuias.refazer.slice(0, 6).map(itemGuia("Nova versão do guia")), total: sitGuias.refazer.length },
    { key: "guia-pendente", title: "Treinamentos pendentes", icon: GraduationCap, items: sitGuias.pendentes.slice(0, 6).map(itemGuia("Ainda não concluído")), total: sitGuias.pendentes.length },
  ].filter((g) => g.total > 0) : [];

  const groupsBase = data
    ? [
        { key: "emitir", title: "NF a emitir hoje ou amanhã", icon: Receipt, items: data.emitir, total: data.emitir.length },
        { key: "atrasos", title: "BMM ou NF atrasados", icon: AlertTriangle, items: data.atrasos, total: data.atrasos.length },
        { key: "vencidos", title: "Pagamentos vencidos", icon: Wallet, items: data.vencidos, total: data.vencidos.length },
        { key: "vencendo", title: "Contratos vencendo em 30 dias", icon: Clock, items: data.vencendo, total: data.vencendo.length },
        { key: "reajustes", title: "Reajustes atrasados", icon: Percent, items: data.reajustes, total: data.reajustes.length },
        { key: "saldo", title: "Saldo do contrato não cobre o prazo", icon: Wallet, items: saldoBaixo.slice(0, 8), total: saldoBaixo.length },
        { key: "liberar", title: "BMs aguardando sua aprovação para envio", icon: FileWarning, items: data.liberar.slice(0, 8), total: data.liberar.length },
        { key: "medicoes", title: "Medições aguardando ação", icon: FileWarning, items: data.medicoes, total: data.medicoesTotal },
      ].filter((g) => g.total > 0)
    : [];
  // SGG: ASOs e treinamentos que vencem em até 30 dias. Só quem pode ver o SGG recebe linhas (RLS).
  const sggQ = useQuery({
    queryKey: ["notif-sgg-venc", user?.id, hoje],
    enabled: !!user && isAnyRole(["admin", "gerente_geral", "gestor", "fiscal", "analista"]),
    staleTime: 15 * 60_000,
    queryFn: async () => {
      const [c, d, p, t] = await Promise.all([
        supabase.from("sgg_colaboradores").select("id,nome").eq("ativo", true),
        supabase.from("sgg_documentos").select("colaborador_id,tipo,emissao,validade,resultado,created_at").eq("tipo", "aso").not("colaborador_id", "is", null),
        supabase.from("sgg_treinamento_participacoes").select("colaborador_id,treinamento_id,data_conclusao,presenca,validade_manual"),
        supabase.from("sgg_treinamentos").select("id,nome,validade_meses"),
      ]);
      for (const r of [c, d, p, t]) if (r.error) throw r.error;
      const nome = new Map((c.data ?? []).map((x) => [x.id, x.nome]));
      const asos = [...nome.keys()].map((id) => ({ id, u: ultimoAso((d.data ?? []).filter((x) => x.colaborador_id === id)) }))
        .filter((x) => x.u && !/inapto/i.test(x.u.resultado ?? "")).map((x) => ({ id: x.id, validade: x.u!.validade }));
      const treino = new Map((t.data ?? []).map((x) => [x.id, x]));
      const grupos = new Map<string, NonNullable<typeof p.data>>();
      for (const x of p.data ?? []) if (nome.has(x.colaborador_id)) { const k = `${x.colaborador_id}|${x.treinamento_id}`; grupos.set(k, [...(grupos.get(k) ?? []), x]); }
      const treinos: { id: string; colab: string; nomeT: string; validade: string | null }[] = [];
      for (const [k, ps] of grupos) { const [colab, tid] = k.split("|") as [string, string]; const tr = treino.get(tid); const u = ultimaConclusao(ps); if (tr && u) treinos.push({ id: k, colab, nomeT: tr.nome, validade: vencimentoDe(u, tr) }); }
      return {
        aso: proximosDoVencimento(asos, hoje).map((x): Item => ({ id: `aso-${x.id}`, title: nomeCurto(nome.get(x.id) ?? ""), sub: `ASO vence ${x.dias === 0 ? "hoje" : `em ${x.dias} dia(s)`} · ${fmtData(x.validade!)}`, to: "/sgg/aso" })),
        treino: proximosDoVencimento(treinos, hoje).map((x): Item => ({ id: `tr-${x.id}`, title: nomeCurto(nome.get(x.colab) ?? ""), sub: `${x.nomeT} vence ${x.dias === 0 ? "hoje" : `em ${x.dias} dia(s)`} · ${fmtData(x.validade!)}`, to: "/sgg/treinamentos" })),
      };
    },
  });
  const sgg = sggQ.data;
  const gruposSgg = sgg ? [
    { key: "sgg-aso", title: "ASOs vencendo em 30 dias", icon: Clock, items: sgg.aso.slice(0, 8), total: sgg.aso.length },
    { key: "sgg-treino", title: "Treinamentos SGG vencendo em 30 dias", icon: GraduationCap, items: sgg.treino.slice(0, 8), total: sgg.treino.length },
  ].filter((g) => g.total > 0) : [];
  // Robô Avaliador: funcionalidades com saúde vermelha ou queda significativa (só administradores).
  const saudeQ = useQuery({
    queryKey: ["notif-robo-saude"],
    enabled: !!user && hasRole("admin"),
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10);
      const [h, r] = await Promise.all([
        supabase.from("robo_feature_health_daily").select("feature_id,dia,health_score").gte("dia", desde).limit(10000),
        supabase.from("robo_feature_registry").select("id,nome"),
      ]);
      if (h.error) throw h.error;
      if (r.error) throw r.error;
      const nome = new Map((r.data ?? []).map((x) => [x.id, x.nome]));
      const ontem = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
      return alertasSaude((h.data ?? []) as never).filter((a) => a.dia >= ontem).map((a): Item => ({
        id: `robo-${a.feature_id}`, title: nome.get(a.feature_id) ?? "Funcionalidade",
        sub: a.motivo === "vermelha" ? `Saúde vermelha: ${a.score}` : `Queda de saúde: ${a.score} (média 7 dias ${a.media})`, to: "/admin/robo-avaliador",
      }));
    },
  });
  const saude = saudeQ.data ?? [];
  const podeOsCliente = isAnyRole(["admin", "gerente_geral", "gestor", "fiscal", "analista"]);
  const clienteQ = useQuery({
    queryKey: ["notif-cliente-os", user?.id],
    enabled: !!user && podeOsCliente,
    staleTime: 5 * 60_000, refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - JANELA_AVISOS_CLIENTE_DIAS * 864e5).toISOString();
      const sel = "manut_os(numero,manut_veiculos(placa))";
      const [c, a, z] = await Promise.all([
        supabase.from("manut_os_pedidos_copia").select(`id,created_at,atendido_em,email,${sel}`).is("atendido_em", null).order("created_at", { ascending: false }).limit(200),
        supabase.from("manut_os_avaliacoes_cliente").select(`id,created_at,nota,comentario,${sel}`).gte("created_at", desde).limit(200),
        supabase.from("manut_os_autorizacoes_cliente").select(`id,created_at,decisao,motivo,email,${sel}`).gte("created_at", desde).limit(200),
      ]);
      for (const r of [c, a, z]) if (r.error) throw r.error;
      return avisosCliente({ copias: (c.data ?? []) as never, avaliacoes: (a.data ?? []) as never, autorizacoes: (z.data ?? []) as never });
    },
  });
  const satQ = useQuery({
    queryKey: ["notif-satisfacao", user?.id],
    enabled: !!user && podeOsCliente,
    staleTime: 5 * 60_000, refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_cliente_satisfacao").select("id,created_at,nps,media,sugestao,sugestao_status,contracts(contratada)").eq("sugestao_status", "nova").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []).map((x): Item => ({ id: `sat-${x.id}`, title: `Sugestão de cliente: ${(x.contracts as { contratada?: string } | null)?.contratada ?? "Contrato"}`,
        sub: `Recomendação ${x.nps}/10 · média ${Number(x.media).toLocaleString("pt-BR")} — ${String(x.sugestao ?? "").slice(0, 80)}`, to: "/manutencao/satisfacao" }));
    },
  });
  const podeNadaConsta = isAnyRole(["admin", "gerente_geral"]);
  const ncQ = useQuery({
    queryKey: ["notif-nada-consta", user?.id],
    enabled: !!user && podeNadaConsta,
    staleTime: 5 * 60_000, refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("nada_consta_bloqueios").select("id,created_at,competencia,etapa,pendencias,contracts(contratada,numero_contrato)").is("resolvido_em", null).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []).map((x): Item => {
        const c = x.contracts as { contratada?: string; numero_contrato?: string } | null;
        const n = Array.isArray(x.pendencias) ? x.pendencias.length : 0;
        return { id: `nc-${x.id}`, title: `Nada consta bloqueado: ${c?.contratada ?? "Contrato"} · ${x.competencia}`,
          sub: `${x.etapa === "quitacao" ? "Assinatura da quitação" : "Emissão da declaração"} — ${n} nota(s) do mês anterior pendente(s)`, to: "/medicoes/nada-consta" };
      });
    },
  });
  // Conferência de BM: preço divergente, saldo excedido ou nº duplicado ainda sem tratativa → fiscal/gestor/admin (RLS do contrato).
  const podeBmIa = isAnyRole(["admin", "gestor", "fiscal"]);
  const bmIaQ = useQuery({
    queryKey: ["notif-bm-ia", user?.id],
    enabled: !!user && podeBmIa,
    staleTime: 5 * 60_000, refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("bm_ai_reviews").select("id,file_name,competencia,issues,contracts(contratada,numero_contrato)").eq("status", "pendente").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const ROT = { preco: "preço divergente", saldo: "saldo excedido", duplicado: "nº de BM duplicado" } as const;
      return (data ?? []).flatMap((x): Item[] => {
        const tipos = alertasConferencia((x.issues ?? []) as unknown as BmIssue[]);
        if (!tipos.length) return [];
        const c = x.contracts as { contratada?: string; numero_contrato?: string } | null;
        return [{ id: `bmia-${x.id}`, title: `BM com ${tipos.map((t) => ROT[t]).join(", ")}: ${c?.contratada ?? "Contrato"} · ${x.competencia ?? "—"}`, sub: x.file_name, to: "/medicoes/conferencia-ia" }];
      });
    },
  });
  // Leitor de BMM: mesmos destinatários e RLS; resolve com tratativa registrada no evento (ou nova conferência/lançamento do mesmo arquivo).
  const bmmQ = useQuery({
    queryKey: ["notif-bmm-lote", user?.id],
    enabled: !!user && podeBmIa,
    staleTime: 5 * 60_000, refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const { data, error } = await supabase.from("bm_lote_eventos").select("id,created_at,acao,arquivo_nome,arquivo_sha256,competencia,detalhe,divergencias,contracts(contratada)").eq("tipo_documento", "bmm_pdf").gte("created_at", desde).order("created_at", { ascending: false }).limit(1000);
      if (error) throw error;
      const ultimo = new Map<string, (typeof data)[number]>();
      for (const e of data ?? []) if (!ultimo.has(e.arquivo_sha256)) ultimo.set(e.arquivo_sha256, e);
      const cand = [...ultimo.values()].filter((e) => alertasEventoLote({ acao: e.acao, detalhe: e.detalhe, divergencias: e.divergencias as never }).length);
      if (!cand.length) return [];
      const tr = await supabase.from("bm_lote_tratativas").select("evento_id").in("evento_id", cand.map((e) => e.id));
      if (tr.error) throw tr.error;
      const tratados = new Set((tr.data ?? []).map((t) => t.evento_id));
      const ROT = { preco: "preço divergente", saldo: "saldo excedido", duplicado: "duplicidade" } as const;
      return cand.filter((e) => !tratados.has(e.id)).map((e): Item => {
        const tipos = alertasEventoLote({ acao: e.acao, detalhe: e.detalhe, divergencias: e.divergencias as never });
        return { id: `bmm-${e.id}`, title: `BMM com ${tipos.map((t) => ROT[t]).join(", ")}: ${(e.contracts as { contratada?: string } | null)?.contratada ?? "Contrato"} · ${e.competencia ?? "—"}`, sub: e.arquivo_nome, to: "/medicoes/painel-lotes" };
      });
    },
  });
  const bmAvisos = [...(bmIaQ.data ?? []), ...(bmmQ.data ?? [])];
  const gruposBmIa = bmAvisos.length ? [{ key: "bm-ia", title: "Conferência de BM: preço, saldo ou duplicidade", icon: FileWarning, items: bmAvisos.slice(0, 8), total: bmAvisos.length }] : [];
  const avCli = clienteQ.data ?? [];
  const itemCli = (x: AvisoCliente): Item => ({ id: x.id, title: x.title, sub: x.sub, to: "/manutencao/os" });
  const gruposCliente = [
    { key: "cli-copia", title: "Clientes pedindo cópia de O.S.", icon: FileWarning, items: avCli.filter((x) => x.tipo === "copia").slice(0, 8).map(itemCli), total: avCli.filter((x) => x.tipo === "copia").length },
    { key: "cli-aut", title: "Autorizações de O.S. pelo cliente (7 dias)", icon: CheckCircle2, items: avCli.filter((x) => x.tipo === "autorizacao").slice(0, 8).map(itemCli), total: avCli.filter((x) => x.tipo === "autorizacao").length },
    { key: "cli-aval", title: "Avaliações de clientes (7 dias)", icon: Activity, items: avCli.filter((x) => x.tipo === "avaliacao").slice(0, 8).map(itemCli), total: avCli.filter((x) => x.tipo === "avaliacao").length },
    { key: "cli-sat", title: "Sugestões de clientes a tratar", icon: Activity, items: (satQ.data ?? []).slice(0, 8), total: (satQ.data ?? []).length },
  ].filter((g) => g.total > 0);
  const gruposNc = (ncQ.data ?? []).length ? [{ key: "nada-consta", title: "Nada consta bloqueado por notas pendentes", icon: FileWarning, items: (ncQ.data ?? []).slice(0, 8), total: (ncQ.data ?? []).length }] : [];
  const gruposRobo = saude.length ? [{ key: "robo-saude", title: "Saúde das funcionalidades", icon: Activity, items: saude.slice(0, 8), total: saude.length }] : [];
  const groups = [...groupsBase, ...gruposBmIa, ...gruposNc, ...gruposCliente, ...gruposSgg, ...gruposRobo, ...gruposGuia];
  const total = groups.reduce((s, g) => s + g.total, 0) + (ctrl.data?.[0]?.total ?? 0);
  const q = (chave: string, rotulo: string, x: { isPending: boolean; isError: boolean; fetchStatus: string }, habilitada: boolean) =>
    ({ chave, rotulo, habilitada, pendente: x.isPending && x.fetchStatus !== "idle", erro: x.isError });
  const consultas = [
    q("principal", "Pendências de contratos e medições", principal, !!user),
    q("saldo", "Saldo dos contratos", saldoQ, !!user && podeSaldo),
    q("guias", "Treinamentos do guia", guiasQ, !!user),
    q("sgg", "Vencimentos do SGG", sggQ, !!user && isAnyRole(["admin", "gerente_geral", "gestor", "fiscal", "analista"])),
    q("robo", "Saúde das funcionalidades", saudeQ, !!user && hasRole("admin")),
    q("cliente", "Avisos de clientes", clienteQ, !!user && podeOsCliente),
    q("satisfacao", "Sugestões de clientes", satQ, !!user && podeOsCliente),
    q("bm-ia", "Conferência de BM", bmIaQ, !!user && podeBmIa),
    q("bmm-lote", "Leitor de BMM", bmmQ, !!user && podeBmIa),
    q("nada-consta", "Bloqueios do nada consta", ncQ, !!user && podeNadaConsta),
    q("ctrl", "Avisos da Controladoria", ctrl as never, !!user && open),
  ];
  const estado = estadoSino(consultas, total);
  const tentarDeNovo = () => { for (const x of [principal, saldoQ, guiasQ, sggQ, saudeQ, clienteQ, satQ, ncQ, bmIaQ, bmmQ]) if (x.isError) void x.refetch(); (ctrl as { refetch?: () => unknown }).refetch?.(); };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label={`Pendências (${total})`}
        >
          <Bell className="h-4 w-4" />
          {total > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-3xs font-semibold text-destructive-foreground">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="font-display text-sm font-semibold">Pendências</div>
          <Badge variant="outline" className="text-3xs">{total} {total === 1 ? "item" : "itens"}</Badge>
        </div>
        <div className="max-h-[65vh] overflow-y-auto">
          {estado.falhas.length > 0 && (
            <div role="alert" className="border-b px-4 py-3 text-sm text-destructive">
              Não foi possível carregar: {estado.falhas.map((f) => f.rotulo).join(", ")}. Os demais avisos abaixo estão atualizados.
              <button type="button" onClick={tentarDeNovo} className="ml-1 font-medium underline">Tentar de novo</button>
            </div>
          )}
          {estado.carregando && <div role="status" className="px-4 py-3 text-xs text-muted-foreground">Carregando avisos…</div>}
          <NotificacoesControladoria avisos={ctrl.data ?? []} userId={user?.id} onNavigate={() => setOpen(false)}/>
          {estado.tudoEmDia && (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
              <CheckCircle2 className="h-6 w-6 text-success" />
              Tudo em dia.
            </div>
          )}
          {groups.map((g) => (
            <div key={g.key}>
              <div className="flex items-center gap-2 bg-muted/40 px-4 py-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                <g.icon className="h-3.5 w-3.5" />{g.title}<span className="ml-auto">{g.total}</span>
              </div>
              {g.items.slice(0, 6).map((it) => (
                <Link
                  key={`${g.key}-${it.id}`}
                  to={it.to as never}
                  params={it.params as never}
                  search={it.search as never}
                  onClick={() => setOpen(false)}
                  className="block border-b px-4 py-2 text-xs hover:bg-muted/50"
                >
                  <div className="truncate font-medium">{it.title}</div>
                  <div className="line-clamp-2 text-muted-foreground">{it.sub}</div>
                </Link>
              ))}
              {g.items.length > 6 && <div className="border-b px-4 py-1.5 text-2xs text-muted-foreground">+ {g.total - 6} outros</div>}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
