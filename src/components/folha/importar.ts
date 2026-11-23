import { supabase } from "@/integrations/supabase/client";
import { readPdfPagesCells } from "@/lib/bm-file-reader";
import { classePadrao, conciliar, funcsDoComprovante, conferirFolha, lerComprovantesItau, lerFolhaNasajon, motivoNaoLido, chaveComprovante, normNomeFolha, type Comprovante, type Empresa, type FolhaLida, type Pendencia } from "@/lib/folha-tomador";

export async function sha256(file: Blob) {
  const h = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function lerArquivoFolha(file: File) {
  const paginas = await readPdfPagesCells(file);
  const folha = lerFolhaNasajon(paginas.flat());
  return { folha, conferencia: conferirFolha(folha) };
}
export async function motivoArquivoNaoLido(file: File) {
  try { return motivoNaoLido(await readPdfPagesCells(file)); }
  catch { return { motivo: "Não foi possível abrir o PDF (arquivo protegido por senha ou corrompido).", corrigir: "Baixe o arquivo de novo no banco, sem senha, e reenvie." }; }
}
export async function lerArquivoComprovantes(file: File) {
  return lerComprovantesItau(await readPdfPagesCells(file));
}

/** Competência da empresa no mês (cria se não existir; o banco recusa se a anterior não estiver encerrada). */
export async function garantirCompetencia(empresa: Empresa, mes: string) {
  const comp = `${mes}-01`;
  const { data } = await supabase.from("folha_competencias").select("id,etapa").eq("empresa", empresa).eq("competencia", comp).maybeSingle();
  if (data) return data;
  const r = await supabase.from("folha_competencias").insert({ empresa, competencia: comp }).select("id,etapa").single();
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const chunk = <T,>(a: T[], n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Grava a folha lida: tomadores pela lotação, colaboradores (sem repetir matrícula já importada no mês), rubricas e lançamentos. */
export async function gravarFolha(file: File, f0: FolhaLida, padrao?: { empresa?: Empresa | null; competencia?: string | null }) {
  // Envio único: quando o PDF não traz empresa/competência, usa a decisão confirmada na tela.
  const f: FolhaLida = { ...f0, empresa: f0.empresa ?? padrao?.empresa ?? null, competencia: f0.competencia ?? padrao?.competencia ?? null };
  if (!f.empresa || !f.competencia) throw new Error("Não foi possível identificar a empresa (NRT/LOG) ou a competência no arquivo.");
  const comp = await garantirCompetencia(f.empresa, f.competencia);
  if (["comprovantes", "distribuicao", "encerrada"].includes(comp.etapa)) throw new Error("Competência já fechada.");
  const hash = await sha256(file);
  const path = `${f.empresa}/${f.competencia}/folha-${hash.slice(0, 16)}.pdf`;
  const up = await supabase.storage.from("folha-documentos").upload(path, file, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(`Arquivo não guardado: ${up.error.message}`);
  const conf = conferirFolha(f);
  const imp = await supabase.from("folha_importacoes").insert({ competencia_id: comp.id, tipo: "folha", arquivo_nome: file.name, arquivo_path: path, sha256: hash, total_lido: conf.liquido, total_esperado: f.geral.liquido, registros: f.funcionarios.length }).select("id").single();
  if (imp.error) throw new Error(imp.error.code === "23505" ? "Este arquivo já foi importado nesta competência." : imp.error.message);

  // Tomadores (só quando a folha vem por lotação)
  const tomId = new Map<string, string>();
  if (f.agrupamento === "lotacao") {
    const { data: tomadores } = await supabase.from("folha_tomadores").select("id,lotacao_codigo,lotacao_nome").eq("empresa", f.empresa);
    const { data: contratos } = await supabase.from("contracts").select("id,contratada,cnpj");
    for (const l of f.lotacoes) {
      let t = (tomadores ?? []).find((x) => x.lotacao_codigo === l.codigo && x.lotacao_nome === l.nome);
      if (!t) {
        const n = normNomeFolha(l.nome);
        const ct = (contratos ?? []).find((c) => { const cn = normNomeFolha(c.contratada ?? ""); return cn && (cn.startsWith(n.slice(0, 20)) || n.startsWith(cn.slice(0, 20))); });
        const r = await supabase.from("folha_tomadores").insert({ empresa: f.empresa, lotacao_codigo: l.codigo, lotacao_nome: l.nome, nome: l.nome, interno: n.includes("NORAUTO"), contract_id: ct?.id ?? null, cnpj: ct?.cnpj ?? null }).select("id,lotacao_codigo,lotacao_nome").single();
        if (r.error) throw new Error(r.error.message);
        t = r.data;
      }
      tomId.set(`${l.codigo}|${l.nome}`, t.id);
    }
  }
  // Colaboradores do cadastro (vínculo pelo nome)
  const { data: colabs } = await supabase.from("sgg_colaboradores").select("id,nome").eq("ativo", true);
  const porNome = new Map<string, string[]>();
  for (const c of colabs ?? []) { const k = normNomeFolha(c.nome); porNome.set(k, [...(porNome.get(k) ?? []), c.id]); }
  const { data: jaTem } = await supabase.from("folha_funcionarios").select("matricula").eq("competencia_id", comp.id);
  const ja = new Set((jaTem ?? []).map((x) => x.matricula));
  const novos = f.funcionarios.filter((x) => !ja.has(x.matricula));
  const linhas = novos.map((x) => {
    const c = porNome.get(normNomeFolha(x.nome));
    return {
      competencia_id: comp.id, importacao_id: imp.data.id, tomador_id: tomId.get(`${x.lotacaoCodigo}|${x.lotacaoNome}`) ?? null, colaborador_id: c?.length === 1 ? c[0] : null,
      matricula: x.matricula, nome: x.nome, cargo: x.cargo, admissao: x.admissao, situacao: x.situacao, salario_contratual: x.salarioContratual,
      rendimentos: x.rendimentos, descontos: x.descontos, liquido: x.liquido, base_inss: x.baseInss, base_inss_patronal: x.baseInssPatronal, base_irrf: x.baseIrrf, base_fgts: x.baseFgts, fgts: x.fgts, lotacao_nome: x.lotacaoNome,
    };
  });
  const ids = new Map<string, string>();
  for (const parte of chunk(linhas)) {
    const r = await supabase.from("folha_funcionarios").insert(parte).select("id,matricula");
    if (r.error) throw new Error(r.error.message);
    for (const x of r.data) ids.set(x.matricula, x.id);
  }
  const lanc = novos.flatMap((x) => x.lancamentos.map((l) => ({ funcionario_id: ids.get(x.matricula)!, competencia_id: comp.id, rubrica: l.rubrica, tipo: l.tipo, valor: l.valor, referencia: l.referencia })));
  for (const parte of chunk(lanc, 1000)) { const r = await supabase.from("folha_lancamentos").insert(parte); if (r.error) throw new Error(r.error.message); }
  // Rubricas: catálogo aprendido (não sobrescreve a classificação já feita)
  const rub = new Map<string, { empresa: Empresa; codigo: string | null; descricao: string; tipo: "rendimento" | "desconto"; classe: string }>();
  for (const l of lanc) rub.set(`${l.tipo}|${l.rubrica}`, { empresa: f.empresa, codigo: null, descricao: l.rubrica, tipo: l.tipo, classe: classePadrao(l.rubrica, l.tipo) });
  for (const r of f.rubricas) { const k = `${r.tipo}|${r.descricao}`; const v = rub.get(k); if (v) v.codigo = r.codigo; }
  if (rub.size) await supabase.from("folha_rubricas").upsert([...rub.values()], { onConflict: "empresa,descricao,tipo", ignoreDuplicates: true });
  if (comp.etapa === "preparacao") await supabase.rpc("folha_mudar_etapa", { _competencia: comp.id, _etapa: "importacao" });
  return { competenciaId: comp.id, gravados: novos.length, repetidos: f.funcionarios.length - novos.length, semTomador: linhas.filter((l) => !l.tomador_id).length };
}

/** Comprovantes já importados: mesma autenticação, ou mesmo favorecido + valor + dia. Só consulta. */
export async function comprovantesJaImportados(comps: Comprovante[]) {
  const auts = new Set<string>(); const chaves = new Set<string>();
  for (const parte of chunk(comps.map((c) => c.autenticacao).filter(Boolean) as string[], 200)) { const { data } = await supabase.from("folha_comprovantes").select("autenticacao").in("autenticacao", parte); for (const d of data ?? []) auts.add(d.autenticacao!); }
  const datas = comps.map((c) => c.pagoEm?.slice(0, 10)).filter(Boolean).sort() as string[];
  if (datas.length) {
    const fim = new Date(`${datas[datas.length - 1]}T00:00:00Z`); fim.setUTCDate(fim.getUTCDate() + 2);
    const { data } = await supabase.from("folha_comprovantes").select("favorecido,valor,pago_em").gte("pago_em", `${datas[0]}T00:00:00-03:00`).lt("pago_em", fim.toISOString().slice(0, 10)).limit(10000);
    for (const d of data ?? []) { const k = chaveComprovante({ favorecido: d.favorecido ?? "", valor: Number(d.valor), pagoEm: d.pago_em ? new Date(new Date(d.pago_em).getTime() - 3 * 3600e3).toISOString() : null }); if (k) chaves.add(k); }
  }
  const repetido = (c: Comprovante) => (c.autenticacao && auts.has(c.autenticacao)) ? "mesma autenticação" : (chaves.has(chaveComprovante(c) ?? "-") ? "mesmo favorecido, valor e data" : null);
  return comps.map((c) => ({ c, motivo: repetido(c) })).filter((x) => x.motivo) as { c: Comprovante; motivo: string }[];
}

/** Grava os comprovantes (sem repetir autenticação) e casa com os colaboradores da folha do mês. */
export async function gravarComprovantes(file: File, empresa: Empresa, mes: string, lidos?: Comprovante[]) {
  const comps = lidos ?? await lerArquivoComprovantes(file);
  if (!comps.length) throw new Error("Nenhum comprovante Itaú encontrado no arquivo.");
  const comp = await garantirCompetencia(empresa, mes);
  const hash = await sha256(file);
  const path = `${empresa}/${mes}/comprovantes-${hash.slice(0, 16)}.pdf`;
  // (mesmo arquivo com duas empresas pagadoras é gravado uma vez por empresa, cada uma na sua competência)
  const up = await supabase.storage.from("folha-documentos").upload(path, file, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(`Arquivo não guardado: ${up.error.message}`);
  const total = comps.reduce((s, c) => s + c.valor, 0);
  const imp = await supabase.from("folha_importacoes").insert({ competencia_id: comp.id, tipo: "comprovantes", arquivo_nome: file.name, arquivo_path: path, sha256: hash, total_lido: Math.round(total * 100) / 100, registros: comps.length }).select("id").single();
  if (imp.error) throw new Error(imp.error.code === "23505" ? "Este arquivo já foi importado nesta competência." : imp.error.message);
  const jaTem = new Set((await comprovantesJaImportados(comps)).map((x) => x.c));
  const vistos = new Set<string>();
  const novos = comps.filter((c) => { if (jaTem.has(c)) return false; const k = c.autenticacao ?? chaveComprovante(c); if (k && vistos.has(k)) return false; if (k) vistos.add(k); return true; });
  const outraEmpresa = novos.filter((c) => c.empresaPagadora && !normNomeFolha(c.empresaPagadora).includes(empresa === "LOG" ? "LOGISTICA" : "RENT A CAR")).length;
  for (const parte of chunk(novos)) {
    const r = await supabase.from("folha_comprovantes").insert(parte.map((c) => ({ competencia_id: comp.id, importacao_id: imp.data.id, pagina: c.pagina, arquivo_path: path, empresa_pagadora: c.empresaPagadora, favorecido: c.favorecido, agencia: c.agencia, conta: c.conta, valor: c.valor, pago_em: c.pagoEm, ctrl: c.ctrl, autenticacao: c.autenticacao, status: "recebido" as const })));
    if (r.error) throw new Error(r.error.message);
  }
  const casados = await conciliarCompetencia(comp.id);
  return { lidos: comps.length, novos: novos.length, repetidos: comps.length - novos.length, casados, outraEmpresa };
}

/** Casa comprovantes ainda sem colaborador com os colaboradores ainda sem pagamento. */
export async function conciliarCompetencia(competenciaId: string) {
  const [{ data: fs }, { data: cs }] = await Promise.all([
    supabase.from("folha_funcionarios").select("id,nome,liquido").eq("competencia_id", competenciaId),
    supabase.from("folha_comprovantes").select("id,favorecido,valor,funcionario_id,funcionarios_extra").eq("competencia_id", competenciaId),
  ]);
  const pagos = new Set((cs ?? []).flatMap((c) => funcsDoComprovante(c)));
  const pares = conciliar((fs ?? []).filter((f) => !pagos.has(f.id)).map((f) => ({ ...f, liquido: Number(f.liquido) })), (cs ?? []).filter((c) => !c.funcionario_id).map((c) => ({ ...c, valor: Number(c.valor) })));
  // um comprovante pode pagar várias linhas da mesma pessoa (soma dos líquidos = valor pago)
  const porComp = new Map<string, typeof pares>();
  for (const p of pares) porComp.set(p.compId, [...(porComp.get(p.compId) ?? []), p]);
  for (const [compId, ps] of porComp) {
    const { error } = await supabase.from("folha_comprovantes")
      .update({ funcionario_id: ps[0].funcId, funcionarios_extra: ps.slice(1).map((x) => x.funcId), status: ps[0].status }).eq("id", compId);
    if (error) throw new Error(error.message);
  }
  return pares.length;
}

/** Grava as pendências da validação: novas abertas, as que sumiram viram resolvidas; justificativas são mantidas. */
export async function sincronizarPendencias(competenciaId: string, pend: Pendencia[]) {
  const { data: atuais } = await supabase.from("folha_ocorrencias").select("id,chave,status").eq("competencia_id", competenciaId);
  const chaves = new Set(pend.map((p) => p.chave));
  const novas = pend.filter((p) => !(atuais ?? []).some((a) => a.chave === p.chave));
  if (novas.length) await supabase.from("folha_ocorrencias").insert(novas.map((p) => ({ competencia_id: competenciaId, chave: p.chave, tipo: p.tipo, gravidade: p.gravidade, descricao: p.descricao, valor_esperado: p.esperado ?? null, valor_apurado: p.apurado ?? null })));
  const resolver = (atuais ?? []).filter((a) => !chaves.has(a.chave) && a.status !== "resolvida").map((a) => a.id);
  if (resolver.length) await supabase.from("folha_ocorrencias").update({ status: "resolvida" }).in("id", resolver);
  const reabrir = (atuais ?? []).filter((a) => chaves.has(a.chave) && a.status === "resolvida").map((a) => a.id);
  if (reabrir.length) await supabase.from("folha_ocorrencias").update({ status: "aberta" }).in("id", reabrir);
}

export async function urlArquivo(path: string, pagina?: number) {
  const { data, error } = await supabase.storage.from("folha-documentos").createSignedUrl(path, 3600);
  if (error) throw new Error(error.message);
  return pagina ? `${data.signedUrl}#page=${pagina}` : data.signedUrl;
}
