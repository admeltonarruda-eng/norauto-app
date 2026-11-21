import { comManualEAjustes } from "@/lib/manut-manuais";
// Assinatura da O.S. pelo link enviado (mecânico executor e responsável Norauto). Endpoints públicos:
// o próprio link (token aleatório de 64 caracteres, com prazo) é a autorização; nada além da O.S. do link é lido.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { conteudoAssinado, situacaoAssinatura, type PapelAssinatura } from "@/lib/os-assinatura";
import { identificacaoAtivo } from "@/lib/os-conformidade";
import { gruposOrdemCompra, type ItemOrcamento } from "@/lib/os-compra";
import type { ItemChecklist } from "@/lib/os-corretiva";
import { itensAtestado, type ItemAtestado } from "@/lib/os-documentos";
import { planoDoVeiculo, proximaPreventivaDaOs, type Agendamento, type Plano, type VeiculoManut } from "@/lib/manutencao";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);

async function sha256Hex(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function carregar(token: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: a } = await db.from("manut_os_assinaturas")
    .select("id,os_id,papel,nome,expira_em,assinado_em,assinado_nome,revogado_em,conteudo_hash").eq("token", token).maybeSingle();
  if (!a) return null;
  const { data: os } = await db.from("manut_os")
    .select("id,numero,tipo,status,planos,categoria,causa,prioridade,descricao,observacoes,aberta_em,concluida_em,data_agendada,km_abertura,km_fechamento,mecanico,lider,fornecedor,fornecedor_telefone,tag_cliente,oc_numero,oc_emitida_em,orcamento_justificativa,oc_desconto,oc_frete,veiculo_id,contract_id,proximas,sinistro,sinistro_bo,sinistro_data,sinistro_local,sinistro_condutor,sinistro_terceiros,sinistro_seguradora,sinistro_numero,sinistro_relato,locacao_contrato,centro_custo,responsavel_locacao,natureza_despesa,responsavel_pagamento,base_contratual,local_execucao,autorizacao_por,autorizacao_em,aceite_parecer,aceite_obs,aceite_por,aceite_em")
    .eq("id", a.os_id).maybeSingle();
  if (!os) return null;
  const [{ data: v }, { data: itens }, { data: compra }, { data: orcs }, { data: fotos }, { data: c }, { data: fiscal }, { data: at }] = await Promise.all([
    db.from("manut_veiculos").select("placa,modelo,tipo,tag_cliente,montadora,ano_modelo,chassi,renavam,cor,proprietario,locacao_contrato,locacao_cliente_nome,locacao_contrato_comercial,filial_id,km_inicial,km_atual,zero_km,cambio,acessibilidade,padrao_cattani,data_entrada,intervalo_meses,manual_id").eq("id", os.veiculo_id).maybeSingle(),
    db.from("manut_os_itens").select("plano_codigo,ordem,codigo,descricao,acao,feito,resultado,medicao").eq("os_id", os.id).order("ordem"),
    db.from("manut_os_compra_itens").select("id,orcamento_id,tipo,codigo,descricao,quantidade,unidade,valor_unitario,ordem,numero_serie,lote").eq("os_id", os.id).order("ordem"),
    db.from("manut_os_orcamentos")
      .select("id,fornecedor,cnpj,telefone,numero,data_orcamento,prazo_dias,valor_pecas,valor_servicos,valor_desconto,valor_frete,valor_total,escolhido,itens,itens_aprovados,oc_numero,oc_desconto,oc_frete,arquivo_path,arquivo_nome,created_at")
      .eq("os_id", os.id).order("created_at"),
    db.from("manut_os_fotos").select("id,compra_item_id,momento,legenda,arquivo_path,created_at").eq("os_id", os.id).order("created_at"),
    os.contract_id ? db.from("contracts").select("contratada,numero_contrato,cnpj,empresa_norauto,unidade_negocio,responsavel_faturamento").eq("id", os.contract_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("manut_os_fiscal").select("orcamento_id,fornecedor,oc_numero,nf_numero,nf_serie,nf_emissao,nf_valor,nf2_numero,nf2_valor,pagamento_condicao,pagamento_vencimento,pagamento_data").eq("os_id", os.id),
    db.from("manut_os_atestados").select("itens,km,inspecao_em,responsavel,funcao,observacoes").eq("os_id", os.id).maybeSingle(),
  ]);
  const atestado = at ? { ...at, itens: itensAtestado((Array.isArray(at.itens) ? at.itens : []) as unknown as ItemAtestado[]) } : null;
  const raiz = String(c?.cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  const { data: logo } = raiz.length === 8 ? await db.from("cliente_logos").select("logo_url").eq("cnpj_raiz", raiz).maybeSingle() : { data: null };
  return { db, a, os, v, itens: itens ?? [], compra: compra ?? [], orcs: orcs ?? [], fotos: fotos ?? [], c, logo: logo?.logo_url ?? null, fiscal: fiscal ?? [], atestado };
}

/** Corretiva: sinistro, documentos anexados (só nomes), checklists de entrada/saída e justificativas por peça. */
async function dadosCorretiva(r: NonNullable<Awaited<ReturnType<typeof carregar>>>) {
  const { db, os } = r;
  if (os.tipo !== "corretiva") return null;
  const [{ data: docs }, { data: cks }, { data: laudos }] = await Promise.all([
    db.from("manut_os_documentos").select("tipo,arquivo_nome,created_at").eq("os_id", os.id).order("created_at"),
    db.from("manut_os_checklists").select("momento,itens,km,combustivel,responsavel,observacoes,realizado_em").eq("os_id", os.id),
    db.from("manut_os_laudo_itens").select("compra_item_id,peca,avaria,causa,decisao,justificativa").eq("os_id", os.id),
  ]);
  const ck = (m: string) => {
    const c = (cks ?? []).find((x) => x.momento === m);
    return c ? { ...c, momento: m as "entrada" | "saida", itens: (Array.isArray(c.itens) ? c.itens : []) as unknown as ItemChecklist[] } : null;
  };
  return {
    sinistro: os.sinistro ? { bo: os.sinistro_bo, data: os.sinistro_data, local: os.sinistro_local, condutor: os.sinistro_condutor, terceiros: !!os.sinistro_terceiros,
      seguradora: os.sinistro_seguradora, numero: os.sinistro_numero, relato: os.sinistro_relato } : null,
    documentos: (docs ?? []).map((d) => ({ tipo: d.tipo, nome: d.arquivo_nome })),
    entrada: ck("entrada"), saida: ck("saida"),
    laudos: (laudos ?? []).map((l) => ({ ...l, decisao: l.decisao as "troca" | "reparo" })),
  };
}

/** Plano de manutenção do veículo e próxima preventiva (mesmos itens desta O.S.) — a mesma regra da tela e do PDF. */
async function planoEProxima(r: NonNullable<Awaited<ReturnType<typeof carregar>>>) {
  const { db, os, v } = r;
  if (os.tipo !== "preventiva" || os.status === "cancelada" || !v) return null;
  const [{ data: planos }, { data: hist }, { data: manuais }, { data: ajustes }] = await Promise.all([
    db.from("manut_planos").select("codigo,nome,intervalo_km,intervalo_meses,intervalo_dias,unica_vez,condicao,abre_junto_com,ativo,ordem,grupos,modelos,manual_id,substituido_por_manual").order("ordem"),
    db.from("manut_os").select("km_fechamento,concluida_em,planos,status").eq("veiculo_id", os.veiculo_id).eq("status", "concluida").neq("id", os.id),
    db.from("manut_manuais").select("id,codigo,nome,modelos,status,substitui_gerais,link_url,arquivo_path"),
    db.from("manut_veiculo_planos").select("plano_codigo,acao,intervalo_km,intervalo_meses,removido_em").eq("veiculo_id", os.veiculo_id).is("removido_em", null),
  ]);
  const ps = (planos ?? []) as unknown as Plano[];
  const veicBase: VeiculoManut = {
    km_inicial: Number(v.km_inicial ?? 0), km_atual: Number(v.km_atual ?? 0), zero_km: !!v.zero_km, cambio: (v.cambio ?? "outro") as VeiculoManut["cambio"],
    acessibilidade: !!v.acessibilidade, padrao_cattani: !!v.padrao_cattani, data_entrada: v.data_entrada ?? null, intervalo_meses: v.intervalo_meses ?? null,
    tipo: v.tipo ?? null, modelo: v.modelo ?? null, montadora: v.montadora ?? null,
  };
  // Mesmo manual e mesmos ajustes da placa que a tela usa.
  const veic = comManualEAjustes({ ...veicBase, manual_id: v.manual_id ?? null }, (manuais ?? []) as Parameters<typeof comManualEAjustes>[1], (ajustes ?? []) as Parameters<typeof comManualEAjustes>[2]);
  const historico = (hist ?? []).map((h) => ({ ...h, planos: h.planos ?? [] }));
  const itens = r.itens.map((i) => ({ plano_codigo: i.plano_codigo, ordem: i.ordem, codigo: i.codigo, descricao: i.descricao, acao: i.acao }));
  const proxima = proximaPreventivaDaOs(ps, veic, historico, { ...os, planos: os.planos ?? [], proximas: (os.proximas as unknown as Agendamento[] | null) ?? null }, itens);
  if (!proxima) return null;
  const kmBase = Math.max(os.km_fechamento ?? 0, os.km_abertura ?? 0);
  const linhas = planoDoVeiculo(ps, veic, historico, { planos: os.planos ?? [], km: kmBase, data: (os.concluida_em ?? new Date().toISOString()).slice(0, 10) }, proxima.agendamentos);
  return { proxima, linhas };
}

/** Total da(s) ordem(ns) de compra, pela mesma regra do PDF oficial (peças + serviços − descontos + fretes). */
function totalOs(r: NonNullable<Awaited<ReturnType<typeof carregar>>>) {
  const orcs = r.orcs.map((o) => ({
    id: o.id, fornecedor: o.fornecedor, valor_total: Number(o.valor_total ?? 0), valor_pecas: Number(o.valor_pecas ?? 0), valor_servicos: Number(o.valor_servicos ?? 0),
    escolhido: !!o.escolhido, itens: (Array.isArray(o.itens) ? o.itens : []) as unknown as ItemOrcamento[], itens_aprovados: (o.itens_aprovados as number[] | null) ?? null,
    oc_numero: o.oc_numero, oc_desconto: Number(o.oc_desconto ?? 0), oc_frete: Number(o.oc_frete ?? 0),
  }));
  const itens = r.compra.map((i) => ({ tipo: i.tipo as "peca" | "servico", quantidade: Number(i.quantidade), valor_unitario: Number(i.valor_unitario ?? 0), orcamento_id: i.orcamento_id }));
  return gruposOrdemCompra(itens, orcs, { desconto: Number(r.os.oc_desconto ?? 0), frete: Number(r.os.oc_frete ?? 0) }).totais.total;
}

export const dadosAssinaturaOs = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: TOKEN }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    // Link cancelado não mostra mais nada da O.S. nem gera links de arquivos.
    if (!r || r.a.revogado_em) return { encontrado: false as const };
    const { db, a, os, v, itens, compra, orcs, fotos, c, logo, fiscal } = r;
    const { data: filial } = v?.filial_id ? await db.from("filiais").select("nome").eq("id", v.filial_id).maybeSingle() : { data: null };
    // Fotos e orçamentos originais: links temporários (4 h) só dos arquivos desta O.S.; o caminho no armazenamento não sai do servidor.
    const caminhos = [...fotos.map((f) => f.arquivo_path), ...orcs.map((o) => o.arquivo_path).filter((p): p is string => !!p)];
    const urls = new Map<string, string>();
    if (caminhos.length) {
      const { data: assinadas } = await db.storage.from("manut-os-anexos").createSignedUrls(caminhos, 60 * 60 * 4);
      for (const u of assinadas ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
    }
    const n = (x: unknown) => Number(x ?? 0) || 0;
    const [plano, corretiva] = await Promise.all([planoEProxima(r), dadosCorretiva(r)]);
    return {
      plano, corretiva, atestado: r.atestado,
      encontrado: true as const,
      situacao: situacaoAssinatura(a),
      papel: a.papel as PapelAssinatura, nome: a.nome, expira_em: a.expira_em,
      assinado_em: a.assinado_em, assinado_nome: a.assinado_nome, conteudo_hash: a.conteudo_hash,
      os: {
        numero: os.numero, tipo: os.tipo, status: os.status, planos: os.planos ?? [], categoria: os.categoria, causa: os.causa, prioridade: os.prioridade,
        descricao: os.descricao, observacoes: os.observacoes, aberta_em: os.aberta_em, concluida_em: os.concluida_em, data_agendada: os.data_agendada,
        km_abertura: os.km_abertura, km_fechamento: os.km_fechamento, mecanico: os.mecanico, lider: os.lider,
        fornecedor: os.fornecedor, fornecedor_telefone: os.fornecedor_telefone,
        oc_numero: os.oc_numero, oc_emitida_em: os.oc_emitida_em, orcamento_justificativa: os.orcamento_justificativa,
        oc_desconto: n(os.oc_desconto), oc_frete: n(os.oc_frete),
      },
      veiculo: v ? { placa: v.placa, modelo: v.modelo, tag: os.tag_cliente ?? v.tag_cliente ?? null } : null,
      contrato: c ? { contratada: c.contratada, numero_contrato: c.numero_contrato, logo } : null,
      itens: itens.map((i) => ({ plano_codigo: i.plano_codigo, codigo: i.codigo, descricao: i.descricao, feito: i.feito, resultado: i.resultado, medicao: i.medicao })),
      identificacao: identificacaoAtivo(os, v ? { ...v, placa: v.placa } : null, c ? { ...c, gestor_nome: null } : null, filial?.nome ?? null),
      responsabilidade: { natureza: os.natureza_despesa, pagador: os.responsavel_pagamento, base: os.base_contratual, local: os.local_execucao, autorizacao_por: os.autorizacao_por, autorizacao_em: os.autorizacao_em },
      aceite: os.aceite_parecer ? { parecer: os.aceite_parecer, obs: os.aceite_obs, por: os.aceite_por, em: os.aceite_em } : null,
      fiscal: fiscal.map((f) => ({ ...f, nf_valor: f.nf_valor == null ? null : n(f.nf_valor), nf2_valor: f.nf2_valor == null ? null : n(f.nf2_valor) })),
      compra: compra.map((i) => ({
        id: i.id, orcamento_id: i.orcamento_id, tipo: i.tipo as "peca" | "servico", codigo: i.codigo, descricao: i.descricao,
        quantidade: n(i.quantidade), unidade: i.unidade, valor_unitario: n(i.valor_unitario), numero_serie: i.numero_serie, lote: i.lote,
      })),
      orcamentos: orcs.map((o) => ({
        id: o.id, fornecedor: o.fornecedor, cnpj: o.cnpj, telefone: o.telefone, numero: o.numero, data_orcamento: o.data_orcamento, prazo_dias: o.prazo_dias,
        valor_pecas: n(o.valor_pecas), valor_servicos: n(o.valor_servicos), valor_desconto: n(o.valor_desconto), valor_frete: n(o.valor_frete), valor_total: n(o.valor_total),
        escolhido: !!o.escolhido, itens: (Array.isArray(o.itens) ? o.itens : []) as unknown as ItemOrcamento[], itens_aprovados: (o.itens_aprovados as number[] | null) ?? null,
        oc_numero: o.oc_numero, oc_desconto: n(o.oc_desconto), oc_frete: n(o.oc_frete),
        arquivo_nome: o.arquivo_nome, arquivo_url: o.arquivo_path ? urls.get(o.arquivo_path) ?? null : null,
      })),
      fotos: fotos.map((f) => ({ id: f.id, compra_item_id: f.compra_item_id, momento: f.momento as "antes" | "depois", legenda: f.legenda, url: urls.get(f.arquivo_path) ?? null })),
    };
  });

export const assinarOs = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    token: TOKEN,
    nome: z.string().trim().min(3).max(120),
    documento: z.string().trim().max(40).optional(),
    assinatura: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(300_000),
    declaracao: z.literal(true),
  }).parse(input))
  .handler(async ({ data }) => {
    const r = await carregar(data.token);
    if (!r) throw new Error("Link de assinatura não encontrado.");
    const sit = situacaoAssinatura(r.a);
    if (sit === "assinado") throw new Error("Esta O.S. já foi assinada por este link.");
    if (sit === "cancelado") throw new Error("Este link foi cancelado. Peça um novo link à Norauto.");
    if (sit === "expirado") throw new Error("Este link venceu. Peça um novo link à Norauto.");
    if (r.os.status === "cancelada") throw new Error("Esta O.S. foi cancelada.");
    const papel = r.a.papel as PapelAssinatura;
    const conteudo = conteudoAssinado({
      numero: r.os.numero, placa: r.v?.placa ?? null, tipo: r.os.tipo, km_fechamento: r.os.km_fechamento, mecanico: r.os.mecanico,
      itens: r.itens, compra: r.compra.map((i) => ({ tipo: i.tipo, descricao: i.descricao, quantidade: Number(i.quantidade), valor_unitario: Number(i.valor_unitario ?? 0) })),
      total: totalOs(r), fotos: r.fotos.length,
      freio: r.atestado?.itens.map((i) => [i.descricao, i.estado ?? "", (i.obs ?? "").trim()] as [string, string, string]),
    }, papel, data.nome);
    const hash = await sha256Hex(`${conteudo}|${data.assinatura}`);
    const { getRequestIP, getRequestHeader } = await import("@tanstack/react-start/server");
    const agora = new Date().toISOString();
    const { data: upd, error } = await r.db.from("manut_os_assinaturas").update({
      assinado_em: agora, assinado_nome: data.nome, assinado_documento: data.documento || null, assinatura_png: data.assinatura,
      conteudo_hash: hash, ip: getRequestIP({ xForwardedFor: true }) ?? null, user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null,
    }).eq("id", r.a.id).is("assinado_em", null).is("revogado_em", null).gt("expira_em", agora).select("id");
    if (error) { console.error("assinarOs", error); throw new Error("Não foi possível registrar a assinatura. Tente de novo."); }
    if (!upd?.length) throw new Error("Este link não está mais disponível para assinatura.");
    return { ok: true, assinado_em: agora, conteudo_hash: hash };
  });
