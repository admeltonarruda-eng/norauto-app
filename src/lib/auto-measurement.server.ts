/**
 * Robô diário de medições: cria/preenche rascunhos a partir do último mês aprovado e envia
 * o fechamento por e-mail na data prevista (somente medições aprovadas e liberadas pelo gerente geral).
 * Recebe um cliente com privilégio de sistema — chamar apenas depois de verificar quem chamou.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hojeIso } from "./billing-status";
import { precoQqp } from "./bmm-historico";
import { apurarKm, kmPorPlaca, mesesEntre, type LeituraKm } from "./km-qqp";
import { competenciaDe, decidirEnvio, decidirGeracao, itensDoRascunho, medicaoDoCiclo, ultimoAprovado, type MedLike } from "./auto-measurement";
import { sendClosingEmail } from "./measurement-mailer.server";
import { statusRodada } from "./saude-robos";
import { finalizarRobo } from "./robo-execucao.server";
import { hashConteudo, lerDadosBm, montarConteudoBm } from "./bm-padrao";

const MAX_GERACOES = 30;
const MAX_ENVIOS = 20;
const LOCK = "medicoes-automaticas";

export interface AutomationResult {
  executado: boolean;
  motivo?: string;
  ciclosNovos: number;
  geradas: number;
  preenchidas: number;
  enviadas: number;
  retidas: number;
  semDestinatario: number;
  aguardandoEmail: number;
  aguardandoLiberacao: number;
  falhas: string[];
  bmsEmitidos: number;
}

/** Emite o BM no padrão vigente (uma vez por medição × versão); a cópia gravada em bm_emitidos é imutável. */
async function emitirBmRobo(db: SupabaseClient<Database>, padrao: { id: string; versao: string; layout: unknown } | null, med: { id: string; contract_id: string }): Promise<"emitido" | "ja_emitido" | "sem_padrao"> {
  if (!padrao) return "sem_padrao";
  const { data: ja } = await db.from("bm_emitidos").select("id").eq("measurement_id", med.id).eq("padrao_id", padrao.id).limit(1);
  if (ja?.length) return "ja_emitido";
  const c = montarConteudoBm(await lerDadosBm(db as never, med.id, padrao));
  const hash = await hashConteudo(c);
  const { error } = await db.from("bm_emitidos").insert({ measurement_id: med.id, contract_id: med.contract_id, padrao_id: padrao.id, conteudo: c as never, hash, origem: "robo", emitido_por: null });
  if (error && !/duplicate|23505/.test(error.message)) throw new Error(error.message);
  return "emitido";
}

const addMonths = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const fmt = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

type CicloEmail = { documento_tipo: string | null; nf_prevista: string | null; contracts: { contratada: string | null; numero_contrato: string | null } | null };
type MedEmail = { competencia: string | null; periodo_inicio: string; periodo_fim: string; valor_bruto: number | null; valor_glosa: number | null; valor_glosa_sla: number | null; valor_liquido: number | null };

/** Dados do e-mail de fechamento (mesmo conteúdo no robô e no "Enviar agora"). */
export function dadosFechamento(c: CicloEmail, frente: string | null, medicao: MedEmail) {
  return {
    cliente: c.contracts?.contratada ?? "",
    contrato: c.contracts?.numero_contrato ?? "",
    frente: frente ?? "",
    competencia: medicao.competencia ?? competenciaDe(medicao.periodo_fim),
    periodo: `${fmt(medicao.periodo_inicio)} a ${fmt(medicao.periodo_fim)}`,
    valorBruto: Number(medicao.valor_bruto) || 0,
    valorGlosa: Number(medicao.valor_glosa) || 0,
    valorSla: Number(medicao.valor_glosa_sla) || 0,
    valorLiquido: Number(medicao.valor_liquido) || 0,
    documento: c.documento_tipo,
    nfPrevista: c.nf_prevista ? fmt(c.nf_prevista) : null,
  };
}

export async function runMeasurementAutomation(db: SupabaseClient<Database>, hoje: string = hojeIso()): Promise<AutomationResult> {
  const res: AutomationResult = { executado: false, ciclosNovos: 0, geradas: 0, preenchidas: 0, enviadas: 0, retidas: 0, semDestinatario: 0, aguardandoEmail: 0, aguardandoLiberacao: 0, falhas: [], bmsEmitidos: 0 };

  const { data: got, error: lockErr } = await db.rpc("try_automation_lock", { _name: LOCK, _minutes: 10 });
  if (lockErr) throw new Error(lockErr.message);
  if (!got) return { ...res, motivo: "Outra execução já está em andamento" };
  res.executado = true;
  let fatal: string | null = null;

  try {
    for (const comp of [addMonths(hoje, 0), addMonths(hoje, 1)]) {
      const { data: n, error } = await db.rpc("generate_billing_cycles_system", { _competencia: comp });
      if (error) res.falhas.push(`Ciclos ${comp.slice(0, 7)}: ${error.message}`);
      else res.ciclosNovos += n ?? 0;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cycles: any[] = [];
    for (let de = 0; ; de += 1000) {
    const { data: pag, error: cErr } = await db
      .from("billing_cycles")
      .select("id,contract_id,front_id,periodo_inicio,periodo_fim,bmm_previsto,bmm_enviado_em,nf_prevista,documento_tipo,measurement_id,billing_fronts(nome,ativo,envio_automatico,envio_automatico_desde,email_cliente,email_copia_interna),contracts(numero_contrato,contratada)")
      .is("bmm_enviado_em", null)
      .gte("bmm_previsto", addDays(hoje, -60))
      .lte("bmm_previsto", addDays(hoje, 5))
      .order("bmm_previsto").order("id")
      .range(de, de + 999);
    if (cErr) throw new Error(`Ciclos de faturamento: ${cErr.message}`);
    cycles.push(...(pag ?? []));
    if (!pag || pag.length < 1000) break;
    }
    const lista = (cycles ?? []).filter((c) => c.billing_fronts?.ativo);
    const contractIds = [...new Set(lista.map((c) => c.contract_id))];
    if (!contractIds.length) return res;

    const [{ data: medsRaw, error: mErr }, { data: frontsAtivas, error: fErr }, { data: dispatches, error: dErr }, { data: liberacoes, error: lErr }] = await Promise.all([
      db.from("measurements").select("id,contract_id,status,periodo_inicio,periodo_fim,valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido,competencia,origem").in("contract_id", contractIds),
      db.from("billing_fronts").select("contract_id").in("contract_id", contractIds).eq("ativo", true),
      db.from("measurement_dispatches").select("billing_cycle_id,status,tentativas").in("billing_cycle_id", lista.map((c) => c.id)),
      db.from("bm_send_approvals").select("measurement_id,decisao,valor_liquido_aprovado,motivo").in("contract_id", contractIds),
    ]);
    if (mErr) throw new Error(`Medições: ${mErr.message}`);
    if (fErr) throw new Error(`Frentes ativas: ${fErr.message}`);
    if (dErr) throw new Error(`Histórico de envios: ${dErr.message}`);
    // Sem conseguir ler as liberações, nada é enviado nesta rodada.
    if (lErr) throw new Error(`Liberações do gerente geral: ${lErr.message}`);
    const liberacaoPorMedicao = new Map((liberacoes ?? []).map((l) => [l.measurement_id, l]));
    type Med = NonNullable<typeof medsRaw>[number];
    const medsPorContrato = new Map<string, Med[]>();
    for (const m of medsRaw ?? []) medsPorContrato.set(m.contract_id, [...(medsPorContrato.get(m.contract_id) ?? []), m]);
    const frentesPorContrato = new Map<string, number>();
    for (const f of frontsAtivas ?? []) frentesPorContrato.set(f.contract_id, (frentesPorContrato.get(f.contract_id) ?? 0) + 1);
    const dispPorCiclo = new Map((dispatches ?? []).map((d) => [d.billing_cycle_id, d]));

    /** Copia os itens da base (quantidades × preço vigente). Falha aqui não desfaz o rascunho: fica o valor bruto repetido. */
    /** Linhas de km rodado: substitui a quantidade copiada pelo excedente apurado (frota somada; mensal ou acumulado global). */
    const apurarLinhasKm = async (contractId: string, destinoId: string, inicio: string, fim: string, qqp: { id: string; km_modo: string | null; km_franquia_veiculo: number | null }[]) => {
      const linhas = qqp.filter((q) => q.km_modo && q.km_franquia_veiculo != null);
      const out = new Map<string, { quantidade: number; detalhe: string }>();
      if (!linhas.length) return out;
      const [{ data: ct }, { data: veics, error: ev }] = await Promise.all([
        db.from("contracts").select("data_inicio").eq("id", contractId).maybeSingle(),
        db.from("manut_veiculos").select("id,placa,km_atual,km_atualizado_em").eq("contract_id", contractId).eq("ativo", true),
      ]);
      if (ev) { res.falhas.push(`Km do contrato: ${ev.message}`); return out; }
      const vs = veics ?? [];
      const ids = vs.map((v) => v.id);
      const placaDe = new Map(vs.map((v) => [v.id, v.placa]));
      const desde = ct?.data_inicio && ct.data_inicio < inicio ? ct.data_inicio : inicio;
      const leituras: LeituraKm[] = [];
      if (vs.length) {
        const { data: loc, error: el0 } = await db.from("frota_locacao_km_leituras").select("placa,data_leitura,km").in("placa", vs.map((v) => v.placa)).lte("data_leitura", fim).limit(20000);
        if (el0) { res.falhas.push(`Km da locação: ${el0.message}`); return out; }
        for (const l of loc ?? []) leituras.push({ placa: l.placa, data: l.data_leitura, km: l.km, fonte: "locação" });
      }
      if (ids.length) {
        const [{ data: ab, error: ea }, { data: os, error: eo }] = await Promise.all([
          db.from("frota_abastecimentos").select("veiculo_id,data,km").in("veiculo_id", ids).eq("km_suspeito", false).lte("data", fim).not("km", "is", null).limit(20000),
          db.from("manut_os").select("veiculo_id,created_at,km_abertura,km_fechamento").in("veiculo_id", ids).lte("created_at", `${fim}T23:59:59`).limit(20000),
        ]);
        if (ea || eo) { res.falhas.push(`Km do contrato: ${(ea ?? eo)!.message}`); return out; }
        for (const a of ab ?? []) leituras.push({ placa: placaDe.get(a.veiculo_id!) ?? "", data: a.data, km: a.km!, fonte: "abastecimento" });
        for (const o of os ?? []) { const km = Math.max(o.km_abertura ?? 0, o.km_fechamento ?? 0); if (km) leituras.push({ placa: placaDe.get(o.veiculo_id!) ?? "", data: o.created_at.slice(0, 10), km, fonte: "O.S." }); }
      }
      for (const q of linhas) {
        const global = q.km_modo === "global";
        let jaCobrado = 0;
        if (global) {
          const { data: ant } = await db.from("measurement_items").select("quantidade,measurement_id,measurements!inner(contract_id,periodo_fim)").eq("qqp_item_id", q.id).neq("measurement_id", destinoId).lt("measurements.periodo_fim", inicio);
          jaCobrado = (ant ?? []).reduce((s, r) => s + (Number(r.quantidade) || 0), 0);
        }
        const de = global ? desde : inicio;
        const placas = kmPorPlaca(vs.map((v) => v.placa), leituras, de, fim);
        const ap = apurarKm({ modo: global ? "global" : "mensal", franquiaVeiculo: Number(q.km_franquia_veiculo), placas, meses: mesesEntre(de, fim), jaCobrado });
        const idDe = new Map(vs.map((v) => [v.placa, v.id]));
        const { error: el } = await db.from("measurement_km_leituras").insert(placas.map((p) => ({
          measurement_id: destinoId, qqp_item_id: q.id, contract_id: contractId, veiculo_id: idDe.get(p.placa) ?? null, placa: p.placa,
          competencia: competenciaDe(fim), periodo_inicio: de, periodo_fim: fim, modo: global ? "global" : "mensal",
          km_abastecimento: p.porFonte?.["abastecimento"] ?? null, km_os: p.porFonte?.["O.S."] ?? null, km_locacao: p.porFonte?.["locação"] ?? null,
          km_anterior: p.de, km_maior: p.ate, fonte_maior: p.fonte, km_rodado: p.km,
        })));
        if (el) res.falhas.push(`Leituras de km (${competenciaDe(fim)}): ${el.message}`);
        out.set(q.id, { quantidade: ap.quantidade, detalhe: ap.detalhe });
      }
      return out;
    };

    const copiarItens = async (destinoId: string, contractId: string, competencia: string, meds: MedLike[], inicio?: string | null, fim?: string | null) => {
      const ref = ultimoAprovado(meds);
      if (!ref) return 0;
      const [{ data: baseItens, error: e1 }, { data: qqp, error: e2 }, { count: jaTem, error: e3 }] = await Promise.all([
        db.from("measurement_items").select("qqp_item_id,quantidade").eq("measurement_id", ref.id),
        db.from("qqp_items").select("id,linha,descricao,preco_unitario,preco_unitario_aditivo,vigencia_competencia,km_modo,km_franquia_veiculo").eq("contract_id", contractId),
        db.from("measurement_items").select("id", { count: "exact", head: true }).eq("measurement_id", destinoId),
      ]);
      if (e1 || e2 || e3) { res.falhas.push(`Itens da base (${competencia}): ${(e1 ?? e2 ?? e3)!.message}`); return 0; }
      if ((jaTem ?? 0) > 0 || !baseItens?.length) return 0;
      const itens = itensDoRascunho(baseItens, qqp ?? [], competencia);
      if (!itens.length) return 0;
      const km = fim ? await apurarLinhasKm(contractId, destinoId, inicio ?? fim.slice(0, 8) + "01", fim, qqp ?? []) : new Map<string, { quantidade: number; detalhe: string }>();
      for (const id of km.keys()) if (!itens.some((i) => i.qqp_item_id === id)) itens.push({ qqp_item_id: id, quantidade: 0, valor: 0 });
      const { error } = await db.from("measurement_items").insert(itens.map((i) => {
        const k = km.get(i.qqp_item_id);
        if (!k) return { ...i, measurement_id: destinoId, observacao: `Copiado de ${ref.competencia ?? competenciaDe(ref.periodo_fim)} com preço vigente` };
        const q = (qqp ?? []).find((x) => x.id === i.qqp_item_id)!;
        const unit = precoQqp(q);
        return { qqp_item_id: i.qqp_item_id, quantidade: k.quantidade, valor: Math.round(k.quantidade * unit * 100) / 100, measurement_id: destinoId, observacao: `Km apurado automaticamente — ${k.detalhe}` };
      }));
      if (error) { res.falhas.push(`Itens da base (${competencia}): ${error.message}`); return 0; }
      return itens.length;
    };

    // 1) Geração dos rascunhos (um por contrato e período)
    for (const c of lista) {
      if (res.geradas + res.preenchidas >= MAX_GERACOES) break;
      const meds = medsPorContrato.get(c.contract_id) ?? [];
      const dec = decidirGeracao(c, meds as MedLike[], hoje);
      if (dec.acao === "nada" || dec.valor == null) continue;
      const detalhe = `Gerada automaticamente em ${fmt(hoje)} — ${dec.motivo}`;
      if (dec.acao === "criar") {
        const { data: nova, error } = await db.from("measurements").insert({
          contract_id: c.contract_id,
          competencia: competenciaDe(c.periodo_fim!),
          periodo_inicio: c.periodo_inicio ?? addDays(c.periodo_fim!, -30),
          periodo_fim: c.periodo_fim!,
          status: "rascunho",
          valor_bruto: dec.valor, valor_glosa: 0, valor_glosa_sla: 0, valor_liquido: dec.valor,
          origem: "automatico", origem_detalhe: detalhe,
          observacoes: `${detalhe}. Revise e siga o fluxo de aprovação até o fechamento.`,
        }).select("id,contract_id,status,periodo_inicio,periodo_fim,valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido,competencia,origem").single();
        if (error) { res.falhas.push(`${c.contracts?.numero_contrato}: ${error.message}`); continue; }
        if (await copiarItens(nova.id, c.contract_id, nova.competencia, meds as MedLike[], nova.periodo_inicio, nova.periodo_fim)) {
          const { data: atual } = await db.from("measurements").select("valor_bruto,valor_liquido").eq("id", nova.id).maybeSingle();
          if (atual) Object.assign(nova, atual);
        }
        meds.push(nova);
        medsPorContrato.set(c.contract_id, meds);
        res.geradas++;
      } else {
        const alvo = medicaoDoCiclo(c, meds as MedLike[]);
        if (!alvo) continue;
        const { error } = await db.from("measurements")
          .update({ valor_bruto: dec.valor, valor_liquido: dec.valor, valor_glosa: 0, valor_glosa_sla: 0, origem: "automatico", origem_detalhe: detalhe })
          .eq("id", alvo.id).eq("status", "rascunho");
        if (error) { res.falhas.push(`${c.contracts?.numero_contrato}: ${error.message}`); continue; }
        const m = meds.find((x) => x.id === alvo.id);
        if (m) Object.assign(m, { valor_bruto: dec.valor, valor_liquido: dec.valor, origem: "automatico" });
        if (m && await copiarItens(alvo.id, c.contract_id, alvo.competencia ?? competenciaDe(alvo.periodo_fim), meds as MedLike[], alvo.periodo_inicio, alvo.periodo_fim)) {
          const { data: atual } = await db.from("measurements").select("valor_bruto,valor_liquido").eq("id", alvo.id).maybeSingle();
          if (atual) Object.assign(m, atual);
        }
        res.preenchidas++;
      }
    }

    // 2) Envio no fechamento
    let pararEnvios = false;
    const { data: padraoVigente } = await db.from("bm_padroes").select("id,versao,layout").eq("status", "validado").maybeSingle();
    let avisouSemPadrao = false;
    for (const c of lista) {
      const f = c.billing_fronts!;
      const meds = medsPorContrato.get(c.contract_id) ?? [];
      const medicao = medicaoDoCiclo(c, meds as MedLike[]) as Med | null;
      const liberacao = medicao ? liberacaoPorMedicao.get(medicao.id) ?? null : null;
      const dec = decidirEnvio({ cycle: c, front: f, medicao, liberacao, frentesAtivasNoContrato: frentesPorContrato.get(c.contract_id) ?? 1, hoje });
      const prev = dispPorCiclo.get(c.id);
      const registrar = async (status: string, motivo: string, extra: Record<string, unknown> = {}) => {
        if (prev?.status === "enviado") return;
        const { error: rErr } = await db.from("measurement_dispatches").upsert({
          billing_cycle_id: c.id, contract_id: c.contract_id, measurement_id: medicao?.id ?? null,
          status, motivo, destinatarios: dec.destinatarios, tentativas: (prev?.tentativas ?? 0) + 1, ...extra,
        }, { onConflict: "billing_cycle_id" });
        if (rErr) res.falhas.push(`${c.contracts?.numero_contrato}: histórico do envio não gravado (${rErr.message})`);
      };

      if (dec.acao === "reter") { res.retidas++; await registrar("retido", dec.motivo); continue; }
      if (dec.acao === "aguardando_liberacao") { res.aguardandoLiberacao++; await registrar("aguardando_liberacao", dec.motivo); continue; }
      if (dec.acao === "sem_destinatario") { res.semDestinatario++; await registrar("sem_destinatario", dec.motivo); continue; }
      if (dec.acao !== "enviar" || !medicao) continue;
      if (pararEnvios || res.enviadas >= MAX_ENVIOS) continue;

      const data = dadosFechamento(c, f.nome, medicao);
      try {
        const r = await emitirBmRobo(db, padraoVigente ?? null, { id: medicao.id, contract_id: c.contract_id });
        if (r === "emitido") res.bmsEmitidos++;
        if (r === "sem_padrao" && !avisouSemPadrao) { avisouSemPadrao = true; res.falhas.push("BM não emitido: não há versão do padrão de BM validada."); }
      } catch (e) {
        res.falhas.push(`${data.contrato}: falha ao emitir o BM no padrão vigente (${e instanceof Error ? e.message : String(e)})`);
      }
      try {
        let naoConfigurado = false;
        let entregues = 0;
        for (const to of dec.destinatarios) {
          const r = await sendClosingEmail(to, data, `bmm-${c.id}-${to}`);
          if (r.sent) entregues++;
          else if (r.reason === "email_nao_configurado") { naoConfigurado = true; break; }
        }
        if (naoConfigurado) {
          res.aguardandoEmail++;
          await registrar("aguardando_email", "Medição aprovada — envio aguardando a configuração do e-mail");
          continue;
        }
        if (entregues === 0) { await registrar("falhou", "Nenhum destinatário aceitou o e-mail (descadastrado ou bloqueado)"); continue; }
        const { error: bErr } = await db.from("billing_cycles").update({ bmm_enviado_em: hoje, measurement_id: medicao.id }).eq("id", c.id).is("bmm_enviado_em", null);
        if (bErr) res.falhas.push(`${data.contrato}: e-mail enviado, mas o ciclo não foi marcado (${bErr.message})`);
        await registrar("enviado", `Enviado para ${entregues} destinatário(s)`, { enviado_em: new Date().toISOString() });
        res.enviadas++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        res.falhas.push(`${data.contrato}: ${msg}`);
        await registrar("falhou", `Falha no envio: ${msg}`);
        pararEnvios = true; // interrompe os envios desta rodada (limite, domínio ou e-mails desativados)
      }
    }
    return res;
  } catch (e) {
    fatal = e instanceof Error ? e.message : String(e);
    res.falhas.push(`Execução interrompida: ${fatal}`);
    throw e;
  } finally {
    const st = statusRodada(fatal, res.falhas);
    await finalizarRobo(db, LOCK, st, fatal ?? (res.falhas.length ? res.falhas.slice(0, 3).join(" · ") : null), res);
  }
}
